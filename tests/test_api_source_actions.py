"""Real HTTP toolbar transactions using shared production JavaScript algorithms."""
import json
import re
from pathlib import Path
import shutil
import subprocess
import unittest
from unittest.mock import patch

import http_fixture
import test_markup
from research_workbench.infrastructure.processes.toolbar import run_toolbar


@unittest.skipUnless(shutil.which('node'), 'Shared source toolbar actions require Node.js 18+')
class SourceActionTests(unittest.TestCase):
    setUp = http_fixture.setup
    tearDown = http_fixture.teardown
    request = http_fixture.request
    paper = test_markup.MarkupTests.paper

    def call(self, method, route, data=None, expected=200, **kwargs):
        """@param method,route,data,expected,kwargs: Request/expectation.
        @pre Fixture ready. @post HTTP result checked. @return dict.
        @throws AssertionError: Contract mismatch. Related: real Handler fixture.
        """
        code, body = self.request(method, route, data, **kwargs)
        self.assertEqual(code, expected, body)
        return json.loads(body)

    def edit(self, path, text, actions, **options):
        """@param path,text,actions,options: Fixture source and batch.
        @pre Isolated project. @post Source created then action submitted.
        @return dict: HTTP response. @throws AssertionError,OSError: Failure.
        """
        (self.folder / path).write_bytes(text.encode())
        p = '/api/projects/' + self.key
        current = self.call('GET', p + '/text-file?path=' + path)
        return self.call('POST', p + '/source-file/actions',
                         {'path': path, 'sha': current['sha'], 'actions': actions, **options})

    def test_every_discovered_action_executes_for_its_filetype(self):
        """@param None. @pre Shared action registry. @post All contributions exercised.
        @return None. @throws AssertionError: Missing/incompatible action or doc drift.
        """
        catalog = self.call('GET', '/api/source-tools')
        self.assertTrue(catalog['available'])
        self.assertGreater(len(catalog['actions']), 30)
        for item in catalog['actions']:
            with self.subTest(action=item['id']):
                ext = item['extensions'][0]
                text = '{"large":9007199254740993,"large":2}' if ext == '.json' else '@book{z,title={Z}}\n\n@book{a,title={A}}\n' if ext == '.bib' else 'Alpha\r\nBeta\r\n'
                command = {'action': item['id']}
                if item['id'].startswith('text.'):
                    command['options'] = {'text': text}
                if item['requires_selection']:
                    command['selection'] = {'quote': 'Alpha'}
                self.edit('test' + ext, text, [command])
        capabilities = self.call('GET', '/api/capabilities')
        self.assertEqual(capabilities['source_tools']['actions'], catalog['actions'])
        self.assertFalse(capabilities['browser_state']['supported'])
        self.assertIn('notes.pdfSource', [item['id'] for item in capabilities['note_tools']['actions']])
        root = Path(__file__).resolve().parents[1]
        for name in ('API.md', 'llms.txt'):
            self.assertIn('/api/capabilities', (root / name).read_text())
            self.assertIn('source-file/actions', (root / name).read_text())

    def test_unicode_crlf_batch_dry_run_undo_and_stale_requests(self):
        """@param None. @pre Unicode source. @post Atomicity/revisions/newlines retained.
        @return None. @throws AssertionError: Transaction regression.
        """
        text = '😀 Alpha\r\nBeta\r\n'
        command = {'action': 'markdown.bold', 'selection': {'start': 2, 'end': 7}}
        preview = self.edit('README.md', text, [command], dry_run=True)
        self.assertEqual(preview['text'], '😀 **Alpha**\r\nBeta\r\n')
        self.assertEqual((self.folder / 'README.md').read_bytes(), text.encode())
        result = self.edit('README.md', text, [command, {'action': 'markdown.italic', 'selection': {'quote': '**Alpha**'}}])
        self.assertIn('***Alpha***', result['text'])
        endpoint = '/api/projects/' + self.key + '/source-file/actions'
        payload = {'path': 'README.md', 'sha': result['sha'], 'actions': [result['undo']]}
        undone = self.call('POST', endpoint, payload)
        self.assertEqual(undone['text'], text)
        self.call('POST', endpoint, payload, 409)
        self.call('POST', endpoint, {**payload, 'sha': undone['sha']}, 403, token=False)
        self.call('POST', endpoint, {**payload, 'sha': undone['sha']}, 403, headers={'Origin': 'https://foreign.invalid'})

    def test_errors_conflicts_and_concurrent_edits_preserve_disk(self):
        """@param None. @pre Repeated quote. @post Invalid/partial/concurrent edits never overwrite.
        @return None. @throws AssertionError: Preservation or confinement regression.
        """
        original = 'Alpha Alpha'
        result = self.edit('README.md', original, [{'action': 'markdown.bold', 'selection': {'quote': 'Alpha', 'occurrence': 1}}], dry_run=True)
        endpoint = '/api/projects/' + self.key + '/source-file/actions'
        base = {'path': 'README.md', 'sha': result['base_sha']}
        for actions, status in [
            ([{'action': 'markdown.bold', 'selection': {'quote': 'Alpha'}}], 409),
            ([{'action': 'source.bold', 'selection': {'quote': 'Alpha', 'occurrence': 1}}], 400),
            ([{'action': 'markdown.bold', 'selection': {'quote': 'Alpha', 'occurrence': 1}}, {'action': 'unknown'}], 400),
            ([{'action': 'markdown.bold', 'selection': {'start': True, 'end': 3}}], 400),
            ([{'action': 'markdown.bold', 'selection': {'start': 0, 'end': 3}, 'options': {'unknown': 1}}], 400),
        ]:
            self.call('POST', endpoint, {**base, 'actions': actions}, status)
        self.call('POST', endpoint, {**base, 'path': '../outside.md', 'actions': [{'action': 'text.save', 'options': {'text': 'bad'}}]}, 400)
        self.assertEqual((self.folder / 'README.md').read_text(), original)
        def concurrent(data):
            """@param data: Worker input. @pre Fixture ready. @post Simulate external save.
            @return dict: Real worker output. @throws IO/runtime errors.
            """
            result = run_toolbar(data)
            if data.get('kind') != 'catalog':
                (self.folder / 'README.md').write_text('External edit')
            return result
        with patch('research_workbench.application.source_actions.run_toolbar', side_effect=concurrent):
            self.call('POST', endpoint, {**base, 'actions': [{'action': 'markdown.bold', 'selection': {'start': 0, 'end': 5}}]}, 409)
        self.assertEqual((self.folder / 'README.md').read_text(), 'External edit')

    def test_tables_bibtex_validation_and_real_markdown_heading_parser(self):
        """@param None. @pre Structured fixtures. @post Literal data and parser semantics retained.
        @return None. @throws AssertionError: Browser algorithm parity regression.
        """
        table = self.edit('main.tex', 'A&B\tC\nD\tE', [{'action': 'source.table', 'selection': {'quote': 'A&B\tC\nD\tE'},
                            'options': {'caption': 'A&B', 'label': 'tab:one'}}])
        self.assertIn('A\\&B & C', table['text'])
        self.assertIn('\\label{tab:one}', table['text'])
        bib = self.edit('refs.bib', '@book{z,abstract={Remove},title={  Z  }}\n\n@book{a,title={A}}',
                        [{'action': 'source.format-file'}, {'action': 'bibliography.sort-entries'}])
        self.assertNotIn('abstract', bib['text'])
        self.assertLess(bib['text'].index('@book{a'), bib['text'].index('@book{z'))
        source = '# A **bold** title\r\n\r\n# A **bold** title\r\n\r\n```md\r\n# Hidden\r\n```\r\n'
        toc = self.edit('README.md', source, [{'action': 'markdown.contents', 'selection': {'start': 0, 'end': 0}}])
        self.assertIn('- [A bold title](#a-bold-title-1)', toc['text'])
        self.assertNotIn('](#hidden)', toc['text'])
        json_text = '{"x":9007199254740993,"x":2}'
        valid = self.edit('data.json', json_text, [{'action': 'json.validate'}])
        self.assertFalse(valid['changed'])
        self.assertEqual((self.folder / 'data.json').read_text(), json_text)
        with patch('research_workbench.infrastructure.processes.toolbar.shutil.which', return_value=None):
            catalog = self.call('GET', '/api/source-tools')
            self.assertFalse(catalog['available'])

    def test_linked_source_uses_attributed_writer(self):
        """@param None. @pre Linked Git source. @post Toolbar saves retain tracked review changes.
        @return None. @throws AssertionError: Attribution regression.
        """
        self.paper(linked=True)
        d = self.base + '/' + self.doc['id'] + '/draft'
        current = self.call('GET', d + '/file?path=main.tex')
        endpoint = '/api/projects/' + self.key + '/source-file/actions'
        target = {'path': 'main.tex', 'source_document': self.doc['id']}
        result = self.call('POST', endpoint,
                           {**target, 'sha': current['sha'],
                            'actions': [{'action': 'source.bold', 'selection': {'quote': 'Unique words.'}}]})
        self.assertIn('\\textbf{Unique words.}', result['text'])
        updated = result['text'].replace('Unique words.', 'Updated wording.')
        saved = self.call('POST', endpoint, {**target, 'sha': result['sha'],
                          'actions': [{'action': 'text.save', 'options': {'text': updated}}]})
        self.assertEqual(self.call('GET', d + '/file?path=main.tex')['sha'], saved['sha'])
        tracked = next(change for change in self.call('GET', d)['changes'] if 'Updated wording.' in change['new'])
        self.assertEqual(tracked['history'][-1]['by'], 'editor')

    def test_one_manifest_entry_installs_a_feature_in_browser_worker_and_tests(self):
        """Load a fixture after the toolbar in the served shell, test VM and HTTP worker.

        @pre Node and an isolated project. @post Fixture source stays unchanged on dry-run or failure.
        @return None. @throws AssertionError: Discovery, dispatch, Unicode or revision regression.
        """
        root = Path(__file__).resolve().parents[1]
        installation = Path(self.temp.name).resolve() / 'installation'
        worker = installation / 'research_workbench/infrastructure/processes/source_tools.mjs'
        worker.parent.mkdir(parents=True)
        shutil.copyfile(root / worker.relative_to(installation), worker)
        loader = worker.with_name('installed_modules.mjs')
        shutil.copyfile(root / loader.relative_to(installation), loader)
        helper = installation / 'tests/support/tool-runtime.mjs'
        helper.parent.mkdir(parents=True)
        shutil.copyfile(root / helper.relative_to(installation), helper)
        static = installation / 'static'
        shutil.copytree(root / 'static', static)
        manifest = static / 'modules.json'
        entries = json.loads(manifest.read_text())
        feature = 'features/fixture.js'
        entries.insert(1, {'path': feature, 'runtimes': ['browser', 'worker', 'test']})
        manifest.write_text(json.dumps(entries))
        (static / feature).write_text(r'''
window.EditorTools.registry.contribute('notes.tools', {
  id: 'notes.fixture.enclose', label: 'Enclose fixture selection', showText: true,
  content: {fileTypes:['text'], notes:true, options:['marker'], requiredOptions:['marker']},
  execute({session, options}) {
    if (typeof options.marker !== 'string' || options.marker.length !== 1) throw new Error('Use one marker character.');
    session.replaceSelection(options.marker + session.getSelection() + options.marker);
  },
});
''')
        with patch('research_workbench.transport.http.server.HERE', installation):
            status, shell = self.request('GET', '/')
            self.assertEqual(status, 200)
            self.assertEqual(self.request('GET', '/static/index.html'), (status, shell))
            scripts = re.findall(r'<script src="([^"?]+)', shell.decode())
            browser_paths = [entry['path'] if entry['path'].startswith('/') else '/static/' + entry['path']
                             for entry in entries if 'browser' in entry['runtimes']]
            self.assertEqual(scripts, ['/static/appearance.js', *browser_paths])
            prefix = scripts[scripts.index('/static/toolbar.js'):scripts.index('/static/' + feature) + 1]
            browser_sources = []
            for path in prefix:
                status, source = self.request('GET', path)
                self.assertEqual(status, 200)
                browser_sources.append(source.decode())
        exercise = r'''
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
const window = {};
const context = vm.createContext({window});
if (process.argv[1] === 'browser') {
  for (const source of JSON.parse(readFileSync(0, 'utf8'))) vm.runInContext(source, context);
} else {
  const {withToolRuntime} = await import(pathToFileURL(process.argv[1]));
  vm.runInContext(withToolRuntime(''), context);
}
let text = '😀 Alpha';
const from = text.indexOf('Alpha'), to = text.length;
window.EditorTools.registry.execute('notes.tools', 'notes.fixture.enclose', {fileType:'text',options:{marker:'~'},session:{
  getSelection:()=>text.slice(from,to),
  replaceSelection:insert=>{text=text.slice(0,from)+insert+text.slice(to);},
}});
process.stdout.write(text);
'''
        expected = '😀 ~Alpha~'
        for runtime in ('browser', str(helper)):
            result = subprocess.check_output(['node', '--input-type=module', '-e', exercise, runtime],
                                             input=json.dumps(browser_sources), text=True)
            self.assertEqual(result, expected)
        original_run = subprocess.run

        def installed_run(argv, **kwargs):
            """Redirect the trusted worker launch to the fixture installation."""
            if str(argv[-1]).endswith('source_tools.mjs'):
                argv = [*argv[:-1], str(worker)]
            return original_run(argv, **kwargs)

        original = '😀 Alpha'
        path = self.folder / 'fixture.txt'
        path.write_text(original)
        base = '/api/projects/' + self.key + '/note-file'
        action = {'action': 'notes.fixture.enclose', 'selection': {'start': 2, 'end': 7}, 'options': {'marker': '~'}}
        with patch('research_workbench.infrastructure.processes.toolbar.subprocess.run', side_effect=installed_run):
            catalog = self.call('GET', '/api/note-tools')
            descriptor = next(item for item in catalog['actions'] if item['id'] == action['action'])
            self.assertEqual(descriptor['options_schema']['required'], ['marker'])
            self.assertTrue(descriptor['requires_selection'])
            snapshot = self.call('GET', base + '?path=fixture.txt')
            request = {'path': 'fixture.txt', 'sha': snapshot['sha'], 'actions': [action]}
            draft = self.call('POST', base + '/actions', {**request, 'dry_run': True})
            self.assertEqual(draft['text'], expected)
            self.assertEqual(path.read_text(), original)
            for options in ({}, {'marker': '~', 'unknown': True}, {'marker': 'invalid'}):
                self.call('POST', base + '/actions', {**request, 'actions': [{**action, 'options': options}]}, 400)
                self.assertEqual(path.read_text(), original)
            saved = self.call('POST', base + '/actions', request)
            self.call('POST', base + '/actions', request, 409)
            self.assertEqual(path.read_text(), expected)
            def external_save(data):
                """Simulate an on-disk update before the transformed text is published."""
                result = run_toolbar(data)
                path.write_text('External edit')
                return result
            with patch('research_workbench.application.note_files.run_toolbar', side_effect=external_save):
                self.call('POST', base + '/actions', {**request, 'sha': saved['sha']}, 409)
            self.assertEqual(path.read_text(), 'External edit')
        with patch('research_workbench.application.source_actions.shutil.which', return_value=None):
            catalog = self.call('GET', '/api/note-tools')
            self.assertNotIn(action['action'], {item['id'] for item in catalog['actions']})
            current = self.call('GET', base + '?path=fixture.txt')
            legacy = self.call('POST', base + '/actions', {**request, 'sha': current['sha'],
                'actions': [{'action': 'notes.bold', 'selection': {'quote': 'External'}}]})
            self.assertEqual(legacy['text'], '**External** edit')

        # A manifest entry cannot follow a symlink into the active project.
        external = self.folder / 'external.js'
        external.write_text("throw new Error('External script executed')")
        (static / feature).unlink()
        (static / feature).symlink_to(external)
        with patch('research_workbench.transport.http.server.HERE', installation):
            self.assertEqual(self.request('GET', '/static/' + feature)[0], 404)
        rejected = subprocess.check_output(['node', str(worker)], input='{"kind":"catalog"}',
                                           cwd=self.folder, text=True)
        self.assertEqual(json.loads(rejected)['error'], 'Script outside installation')


if __name__ == '__main__':
    unittest.main()
