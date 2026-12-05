"""SHA-checked note toolbar transactions, backed by the existing confined text-file owner."""
import base64
import binascii
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import unicodedata
import uuid
from urllib.parse import urlencode

from research_workbench.application.source_actions import registered_note_actions
from research_workbench.domain.errors import ConflictError
from research_workbench.domain.note_tools import action_input, annotations, apply_action, catalog, image_link, selection, source_location
from research_workbench.extensions.filetypes import handlers, image_bytes
from research_workbench.infrastructure.processes.toolbar import run_toolbar


class NoteFiles:
    """Own note API content operations without accessing browser buffers/history."""

    def __init__(self, project, project_id):
        """Bind an authorized project. Pre: project resolved by transport.
        Post: no IO. Raises no exceptions. Related: ProjectRoutes.
        """
        self.project, self.project_id = project, project_id

    def read(self, path, source_document=None):
        """Read note source and annotation records. Pre: application lock held.
        Post: no mutations. Returns a text snapshot with source code-point ranges.
        Raises ValueError/OSError for unsupported/confined/missing files.
        """
        if not isinstance(path, str) or Path(path).suffix.lower() != '.txt':
            raise ValueError('Note toolbar actions require an existing .txt file.')
        if source_document is not None and (not isinstance(source_document, str) or not source_document):
            raise ValueError('Choose a nonempty linked source document ID or omit source_document.')
        snapshot = self.project.text_file(path, source_document)
        return {**snapshot, **annotations(snapshot['text']), 'offset_encoding': 'unicode-code-points',
                'format': 'workbench-note-markdown'}

    def paste_image(self, data):
        """Publish a clipboard asset in the project's single images directory.
        @param data: Exact note address, image name and base64 data; optional linked owner.
        @pre Authenticated request and application lock held.
        @post One complete image is added without overwrites; note/history remain unchanged.
        @return dict: Project-relative path and Markdown for the addressed note.
        @throws ValueError,FileNotFoundError,OSError: Invalid note/image, unsafe directory or failed IO.
        Related: Project.import_file owns atomic no-replace publication.
        """
        if (not isinstance(data, dict) or set(data) - {'path', 'source_document', 'name', 'data'}
                or not {'path', 'name', 'data'} <= set(data)
                or not isinstance(data['name'], str) or not isinstance(data['data'], str)
                or len(data['data']) > ((50 * 1024 * 1024 + 2) // 3) * 4):
            raise ValueError('Send a note path, image name and base64 image data, at most 50 MB.')
        self.read(data['path'], data.get('source_document'))
        try:
            raw = base64.b64decode(data['data'], validate=True)
        except (ValueError, binascii.Error) as error:
            raise ValueError('Image data must be valid base64.') from error
        image_bytes(data['name'], raw)
        name = 'pasted-' + uuid.uuid4().hex + Path(data['name']).suffix.lower()
        # Validate all returned markup before publication, including unusual note paths.
        markdown = image_link('note.txt' if data.get('source_document') else data['path'], 'images/' + name, 'Pasted image')
        if data.get('source_document'):
            markdown = markdown.replace('](images/', '](/images/', 1)
        directory = self.project.root / 'images'
        if directory.is_symlink():
            raise ValueError('The project images directory cannot be a symbolic link.')
        if directory.exists() and not directory.is_dir():
            raise ValueError('The project images path must be a directory. Rename the existing file first.')
        directory.mkdir(exist_ok=True)
        imported = self.project.import_file(name, raw, parent='images')
        return {**imported, 'markdown': markdown}

    def actions(self, data, app):
        """Validate and publish an entire action batch once. Pre: project session authorized.
        Post: one atomic save or no file change on any failure/dry-run; no review/version
        side effects. Returns proposed/persisted SHA plus reversible snapshots.
        Raises ValueError/ConflictError/OSError for invalid, stale or failed edits.
        """
        if (not isinstance(data, dict) or set(data) - {'path', 'source_document', 'sha', 'actions', 'dry_run'}
                or not {'path', 'sha', 'actions'} <= set(data) or not isinstance(data['sha'], str)
                or type(data.get('dry_run', False)) is not bool or not isinstance(data['actions'], list)
                or not 1 <= len(data['actions']) <= 100):
            raise ValueError('Send path, sha, 1–100 actions, optional source_document and boolean dry_run.')
        path, owner = data['path'], data.get('source_document')
        with app.lock:
            if app.projects.get(self.project_id) is not self.project:
                raise ConflictError('Project session changed during the operation.', [])
            before = self.read(path, owner)
            if before['sha'] != data['sha']:
                raise ConflictError('This note changed. Read its current text and SHA before retrying.', [])
            links = self._action_links(data['actions'], path, owner)
        shared = {action['id']: action for action in registered_note_actions()}
        contracts = {item['id']: item for item in catalog(shared.values())['actions']}
        text = before['text']
        for command, link in zip(data['actions'], links):
            action, options, _ = action_input(command, contracts)
            if action in shared:
                start, end = selection(text, command.get('selection')) if shared[action]['requires_selection'] else (0, 0)
                resolved = {'link': link}
                if action in ('notes.comment.edit', 'notes.comment.remove'):
                    entry = next((entry for entry in annotations(text)['comments'] if entry['id'] == options['comment_id']), None)
                    if entry is None:
                        raise ConflictError('Comment not found. Read current comments before editing.', [])
                    start, end = entry['start'], entry['end']
                    resolved['commentText'] = entry['text']
                text = run_toolbar({'text': text, 'start': start, 'end': end,
                                    'command': {'action': action, 'options': options}, 'resolved': resolved})['text']
            else:
                text = apply_action(text, command, link)
            if '\0' in text or len(text.encode('utf-8')) > 10 * 1024 * 1024:
                raise ValueError('Notes must be UTF-8 text without binary data, at most 10 MB.')
        digest = hashlib.sha256(text.encode('utf-8')).hexdigest()
        dry_run = data.get('dry_run', False)
        with app.lock:
            if app.projects.get(self.project_id) is not self.project:
                raise ConflictError('Project session changed during the operation.', [])
            current = self.project.text_file(path, owner)
            if current['sha'] != before['sha']:
                raise ConflictError('This note changed during the operation; no actions were saved.', [])
            if any(links) and self._action_links(data['actions'], path, owner) != links:
                raise ConflictError('A linked target changed during the operation; no actions were saved.', [])
            if not dry_run and text != before['text']:
                self.project.text_file(path, owner, {'text': text, 'sha': before['sha']})
        return {'file': before['file'], 'text': text, 'sha': digest, 'base_sha': before['sha'],
                'persisted': not dry_run, 'changed': text != before['text'], 'offset_encoding': 'unicode-code-points',
                **annotations(text), 'undo': {'action': 'text.undo', 'options': {'text': before['text']}},
                'redo': {'action': 'text.redo', 'options': {'text': text}}}

    def _action_links(self, commands, path, owner):
        """Resolve authorized links before running any text transformations.

        @param commands,path,owner: Batch and note address.
        @pre Application lock held. @post Notes and links on disk are unchanged.
        @return list: One link or None for each command. @throws ValueError,FileNotFoundError: Invalid target.
        """
        tree, links = None, []
        for command in commands:
            action = command.get('action') if isinstance(command, dict) else None
            options = command.get('options', {}) if isinstance(command, dict) else {}
            link = None
            if action == 'notes.pdfSource':
                if not isinstance(options, dict):
                    raise ValueError('PDF source options must be an object.')
                document = self.pdf_document(options.get('document'))
                page = options.get('page')
                if type(page) is not int or page < 1 or page > 9007199254740991:
                    raise ValueError('Provide a positive physical PDF page number. Use note-sources/locate to find an unknown page.')
                href = source_location(self._pdf_url(document) + '#page=' + str(page), options.get('color', 'blue'), options.get('match'), options.get('kind'))
                link = '[' + ('Context' if options.get('kind') == 'context' else 'Source') + ' p. ' + str(page) + '](' + href + ')'
            if action in ('notes.fileSource', 'notes.insertImage'):
                if tree is None:
                    tree = self.project.tree()['children']
                link = self._file_link(tree, options) if action == 'notes.fileSource' else self._image_link(tree, options, path, owner)
            links.append(link)
        return links

    def _image_link(self, tree, options, note_path, note_owner):
        """Resolve a visible image in the note's own authorized source root.
        @param tree: Current project leaves. @param options: Image path and optional source_document.
        @param note_path,note_owner: Current note address.
        @pre Application lock held. @post No files or library records change.
        @return str: Relative image Markdown. @throws ValueError,FileNotFoundError:
        Invalid target, different root or unsupported image. Image byte checks stay with image-file.
        """
        if (not isinstance(options, dict) or set(options) not in ({'path'}, {'path', 'source_document'})
                or not all(isinstance(value, str) and value for value in options.values())
                or options.get('source_document') != note_owner):
            raise ValueError('Choose an image in the same source root as this note.')
        entry = self._find_tree_file(tree, options)
        handler = handlers.resolve(options['path'])
        if not handler or not handler.preview_mime:
            raise ValueError('Choose a supported project image.')
        return image_link(note_path, options['path'], entry['name'])

    def _file_link(self, tree, options):
        """Resolve and serialize exactly one visible project tree file.
        @param tree,options: Authorized tree snapshot and exact target.
        @pre Application lock held. @post Emits Markdown without importing any PDF.
        @return str: File link. @throws ValueError,FileNotFoundError: Malformed or missing target.
        Related: browser NoteSources.projectFileLink and _find_tree_file.
        """
        entry = self._find_tree_file(tree, options)
        label = entry['name'].replace('\r', ' ').replace('\n', ' ').replace('\\', '\\\\').replace('[', '\\[').replace(']', '\\]')
        address = {key: options[key] for key in ('document', 'path', 'source_document') if key in options}
        query = urlencode(address, safe='*').replace('~', '%7E')
        return f'[{label}](#project-file?{query})'

    def _find_tree_file(self, tree, options):
        """Find one exact visible leaf while retaining linked-source ownership.
        @param tree,options: Authorized tree snapshot and path/source_document or document target.
        @pre Application lock held. @post No mutations or IO. @return dict: Matching leaf.
        @throws ValueError,FileNotFoundError: Malformed or missing target.
        Related: image and project-file insertion.
        """
        if (not isinstance(options, dict) or set(options) not in ({'document'}, {'path'}, {'path', 'source_document'})
                or not all(isinstance(value, str) and value for value in options.values())):
            raise ValueError('Choose a project path with optional source_document, or a managed PDF document ID.')
        pending = [(entry, None) for entry in reversed(tree)]
        while pending:
            entry, owner = pending.pop()
            if 'children' in entry:
                child_owner = entry.get('source_document') or entry.get('document') or owner
                pending.extend((child, child_owner) for child in reversed(entry['children']))
                continue
            if 'document' in options:
                matches = entry['kind'] == 'pdf' and entry.get('document') == options['document']
            else:
                matches = (entry['kind'] == 'file' and entry.get('path') == options['path']
                           and owner == options.get('source_document'))
            if matches:
                return entry
        raise FileNotFoundError('Project file not found in the current tree.')

    def _pdf_url(self, document):
        """Build a current-project PDF route. Pre: authorized document snapshot.
        Post: no IO. Returns local URL. Raises no exceptions. Related: PDF source links.
        """
        return '/api/projects/' + self.project_id + '/documents/' + document['id'] + '/original'

    def pdf_document(self, document_id):
        """Resolve an active PDF in this project. Pre: app lock held.
        Post: no mutation. Raises ValueError/FileNotFoundError/ConflictError for bad IDs.
        Related: explicit source links and quote lookup preparation.
        """
        if not isinstance(document_id, str):
            raise ValueError('Choose an active PDF document ID from note-sources.')
        document = self.project.doc(document_id)
        self.project.require_active(document)
        return document

    def sources(self):
        """List active PDF sources and optional quote lookup availability.
        Pre: app lock held. Post: no imports or mutations. Returns detached records.
        Raises filesystem errors from the project owner. Related: open-file for raw PDFs.
        """
        return {'sources': [{'document': doc['id'], 'label': doc['name'], 'url': self._pdf_url(doc)}
                            for doc in self.project.documents() if doc['active']],
                'quote_lookup_available': shutil.which('pdftotext') is not None,
                'quote_lookup_dependency': 'Poppler pdftotext (optional)'}

    def prepare_lookup(self, data):
        """Snapshot an immutable PDF location for unlocked extraction.
        Pre: app lock held; authenticated request. Post: no writes/imports.
        Returns (path, plain quote, base URL). Raises ValueError/ConflictError on invalid data.
        """
        if (not isinstance(data, dict) or set(data) != {'document', 'quote'}
                or not isinstance(data['quote'], str) or len(data['quote']) > 100000):
            raise ValueError('Quote lookup requires only an active document ID and quote text (at most 100,000 characters).')
        if len(normalize_quote(data['quote'])) < 12:
            raise ValueError('Provide a longer quote (at least 12 letters/numbers), or choose an explicit page.')
        document = self.pdf_document(data['document'])
        return self.project.path(document, 'original'), data['quote'], self._pdf_url(document)


def normalize_quote(text):
    """Normalize searchable quote typography. Pre: text string.
    Post: no mutations; Unicode letters/numbers retained, punctuation/marks ignored.
    Raises no exceptions. Related: browser NoteSources.normalize.
    """
    return ''.join(char for char in unicodedata.normalize('NFKD', text).lower()
                   if unicodedata.category(char)[0] in ('L', 'N'))


def locate_quote(path, quote, url):
    """Find every physical PDF page matching a quote, without the app lock.
    Pre: authorized immutable original path. Post: PDF/note unchanged, temp output closed.
    Returns all pages/URLs; ambiguity is explicit. Requires optional Poppler pdftotext.
    Raises ValueError/OSError on unavailable, invalid, oversized or timed-out extraction.
    """
    executable = shutil.which('pdftotext')
    if executable is None:
        raise ValueError('Automatic PDF quote lookup requires Poppler pdftotext. Explicit source page links remain available.')
    with tempfile.TemporaryFile() as output:
        try:
            result = subprocess.run([executable, '-layout', '-enc', 'UTF-8', str(path), '-'],
                                    stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.DEVNULL, timeout=30, check=False)
        except subprocess.TimeoutExpired as error:
            raise ValueError('PDF quote lookup timed out. Use an explicit page number.') from error
        if result.returncode:
            raise ValueError('Could not extract searchable text from this PDF. Use an explicit page number.')
        if output.tell() > 32 * 1024 * 1024:
            raise ValueError('PDF text exceeds the 32 MB search limit. Use an explicit page number.')
        output.seek(0)
        text = output.read().decode('utf-8', errors='replace')
    needle = normalize_quote(quote)
    pages = [index for index, page in enumerate(text.split('\f'), 1) if needle in normalize_quote(page)]
    return {'pages': pages, 'ambiguous': len(pages) > 1, 'matches': [{'page': page, 'url': url + '#page=' + str(page)} for page in pages]}
