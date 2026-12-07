/* Independent UTF-8 editing; this module never compiles or creates paper versions. */
'use strict';
(function () {
  class TextSession {
    #doc; #saved; #sha; #persist; #saveQueue = new window.SourceSaveQueue(); #file;
    /** Own one buffer and its optimistic save revision.
     * @param {object} snapshot Exact file/text/SHA response.
     * @param {Function} persist Save operation returning the accepted SHA.
     * @param {string|null} mode CodeMirror mode.
     * @pre Snapshot is read successfully. @post Independent undo history is created.
     * @return {TextSession} Session. @throws {Error} Editor initialization failure.
     */
    constructor(snapshot, persist, mode = null) {
      this.#file = snapshot.file; this.#saved = snapshot.text; this.#sha = snapshot.sha; this.#persist = persist;
      this.#doc = CodeMirror.Doc(snapshot.text, mode, 0, /\r\n/.test(snapshot.text) ? '\r\n' : null);
    }
    /** Read stable identity. @param {void} none. @pre Initialized.
     * @post No changes. @return {string} Relative path. @throws {void} None.
     */
    get file() { return this.#file; }
    /** Read dirty state. @param {void} none. @pre Initialized.
     * @post No changes. @return {boolean} Unsaved changes. @throws {void} None.
     */
    get unsaved() { return this.#doc.getValue() !== this.#saved; }
    /** Read the latest queued save so closing can wait for its result.
     * @pre Session exists. @post Save state is unchanged.
     * @return {Promise|null} Pending save. @throws {void} None.
     */
    get pendingSave() { return this.#saveQueue.pending; }
    /** Attach the buffer through the editor adapter, preserving history and selections.
     * @param {CodeMirror} editor Host-owned editor. @pre Same CodeMirror runtime.
     * @post Editor displays this buffer. @return {void} Nothing. @throws {Error} Editor failure.
     */
    attach(editor) { if (editor.getDoc() !== this.#doc) editor.swapDoc(this.#doc); }
    /** Read immutable history availability. @param {void} none. @pre Initialized.
     * @post No changes. @return {object} History counts. @throws {void} None.
     */
    history() { return Object.freeze({ ...this.#doc.historySize() }); }
    /** Undo one editor change. @param {void} none. @pre Editable session.
     * @post Native history and selections update. @return {void} Nothing. @throws {Error} Editor failure.
     */
    undo() { this.#doc.undo(); }
    /** Redo one editor change. @param {void} none. @pre Editable session.
     * @post Native history and selections update. @return {void} Nothing. @throws {Error} Editor failure.
     */
    redo() { this.#doc.redo(); }
    /** Read text through the public session interface. @param {void} none. @pre Initialized.
     * @post No changes. @return {string} Exact content. @throws {void} None.
     */
    getText() { return this.#doc.getValue(); }
    /** Read selected text without exposing editor storage. @param {void} none.
     * @pre Initialized. @post No changes. @return {string} Selection. @throws {void} None.
     */
    getSelection() { return this.#doc.getSelection(); }
    /** Check whether the selection includes the start of its first source line.
     * @pre Initialized session. @post No changes. @throws {void} None.
     * Related: inline note formatting.
     */
    selectionStartsLine() { return this.#doc.getCursor('from').ch === 0; }
    /** Replace selected text as one native history operation.
     * @param {string} text Literal replacement. @pre Editable session.
     * @post Selection is replaced; dirty state follows the buffer.
     * @return {void} Nothing. @throws {TypeError|Error} Invalid text or editor failure.
     */
    replaceSelection(text) { if (typeof text !== 'string') throw new TypeError('Selection replacement must be text'); this.#doc.replaceSelection(text, 'around', 'format-selection'); }
    /** Replace a verified UTF-16 range for a note annotation action.
     * @pre Offsets identify the expected text in this session.
     * @post One undoable edit; stale annotations leave the buffer unchanged.
     * @throws {Error|TypeError} Stale range or invalid arguments. Related: notes comments.
     */
    replaceTextRange(start, end, text, expected) {
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > this.getText().length || typeof text !== 'string') throw new TypeError('Invalid text range');
      if (this.getText().slice(start, end) !== expected) throw new Error('This comment changed. Reopen comments before editing.');
      this.#doc.replaceRange(text, this.#doc.posFromIndex(start), this.#doc.posFromIndex(end), 'note-annotation');
    }
    /** Transform complete selected lines, or the cursor line, as one native edit.
     * @param {Function} transform Receives each complete line and returns replacement text.
     * @pre Editable session; callback returns a string for every line.
     * @post Native newlines and undo history are preserved; replaced lines remain selected.
     * @return {void} Nothing. @throws {TypeError|Error} Invalid callback/result or editor failure.
     * Used by block formatting without exposing the native document to Tools.
     */
    transformLines(transform) {
      const from = this.#doc.indexFromPos(this.#doc.getCursor('from'));
      const to = this.#doc.indexFromPos(this.#doc.getCursor('to'));
      const edit = window.EditorTools.lineEdit(this.getText(), from, to, transform);
      const start = this.#doc.posFromIndex(edit.from);
      this.#doc.replaceRange(edit.insert, start, this.#doc.posFromIndex(edit.to), 'format-lines');
      this.#doc.setSelection(start, this.#doc.posFromIndex(edit.from + edit.insert.length));
    }
    /** Save a snapshot, retaining edits made while the request was pending.
     * @param {void} none. @pre Persist operation enforces SHA conflicts.
     * @post Accepted snapshot becomes saved; rejected saves retain buffer and revision.
     * @return {Promise<void>} Completion. @throws {Error} Save/conflict failure; host reports it.
     */
    async save() {
      await this.#saveQueue.save(
        () => ({ text: this.#doc.getValue(), saved: this.#saved, sha: this.#sha }),
        value => this.#persist(value),
        (text, response) => { this.#saved = text; this.#sha = response.sha; });
    }
    /** Release queued writes while retaining already running IO until settlement.
     * @param {void} none. @pre Session may be active. @post No unstarted save can publish.
     * @return {void} Nothing. @throws {void} None.
     */
    dispose() { this.#saveQueue.dispose(); }
    /** Accept an external revision only when local work is saved.
     * @param {object} snapshot Exact text and SHA for this file.
     * @pre No pending save or unsaved edit. @post Revision updates; changed text resets obsolete history.
     * @return {void} Nothing. @throws {Error} Dirty session or identity mismatch.
     */
    reload(snapshot) {
      if (this.unsaved || this.#saveQueue.pending || snapshot.file !== this.file) throw new Error('Save local text changes before reloading');
      if (snapshot.text !== this.#saved) { this.#doc.setValue(snapshot.text); this.#doc.clearHistory(); }
      this.#saved = snapshot.text; this.#sha = snapshot.sha;
    }
  }
  class TextWorkspace {
    #api; #base; #message; #onFile; #sessions = new Map(); #active; #editor; #tabs; #status; #tools; #mounts = []; #abort = new AbortController(); #destroyed = false; #openRun = 0; #capabilities; #content; #preview;
    #opening = new Map(); #activatedRun = 0;
    #fileTabs = new window.WorkspaceFileTabs(this, command => this.#run(command));
    #sourcePane; #previewPane; #previewTitle; #headerTools; #viewSwitch; #divider; #dragging = false; #ratio = .5; #writingView;
    #spelling; #pdfPicker; #pdfSelect; #pdfSources = []; #pdfCatalogRun = 0; #pdfAuto = true; #projectPdfTarget = null;
    /** Create a generic editor host with filetype-owned toolbar contributions.
     * @param {object} options Authenticated api, project base and message callback.
     * @pre FileTypes and EditorTools are loaded. @post Empty host owns its editor lifecycle.
     * @return {TextWorkspace} Host. @throws {Error} DOM/editor failures.
     */
    constructor({ api, base, message, onFile = () => {}, capabilities = () => ({}) }) {
      this.#api = api; this.#base = base; this.#message = message; this.#onFile = onFile; this.#capabilities = capabilities;
      this.root = document.createElement('section'); this.root.className = 'text-workspace ws';
      this.#headerTools = document.createElement('div'); this.#headerTools.className = 'ws-header-tools text-header-tools'; this.#headerTools.hidden = true;
      this.#viewSwitch = document.createElement('div'); this.#viewSwitch.className = 'ws-view';
      this.#viewSwitch.setAttribute('role', 'group'); this.#viewSwitch.setAttribute('aria-label', 'Layout');
      for (const [mode, label, info] of [['edit', 'Source', 'Show raw source'], ['split', 'Both', 'Show source and preview side by side'], ['preview', 'Preview', 'Show rendered document']]) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.view = mode;
        window.EditorTools.Tool.bind(button, { id: 'text.view.' + mode, label, info, showText: true, execute: () => this.setPreviewMode(mode) }, { run: command => this.#run(command) });
        this.#viewSwitch.append(button);
      }
      this.#headerTools.append(this.#viewSwitch);
      this.#tabs = document.createElement('div'); this.#tabs.className = 'text-tabs ws-tabs ws-file-strip';
      this.#tabs.setAttribute('role', 'tablist'); this.#tabs.setAttribute('aria-label', 'Open files');
      this.#tools = document.createElement('div'); this.#tools.className = 'text-tools ws-left-top';
      const editor = document.createElement('div'); editor.className = 'text-editor';
      this.#status = document.createElement('footer'); this.#status.className = 'text-status ws-statusbar'; this.#status.setAttribute('role', 'status');
      this.#content = document.createElement('div'); this.#content.className = 'text-content ws-main';
      this.#sourcePane = document.createElement('section'); this.#sourcePane.className = 'text-source-pane ws-source-column'; this.#sourcePane.setAttribute('aria-label', 'Source editor');
      this.#pdfPicker = document.createElement('label'); this.#pdfPicker.className = 'text-workspace-pdfs'; this.#pdfPicker.hidden = true;
      const pdfLabel = document.createElement('span'); pdfLabel.textContent = 'Workspace PDF';
      this.#pdfSelect = document.createElement('select'); this.#pdfSelect.setAttribute('aria-label','Workspace PDF');
      this.#pdfSelect.addEventListener('change',()=>this.#run(async()=>{
        if (!this.canPreviewProjectPdf) return;
        ++this.#pdfCatalogRun;
        this.#pdfAuto = false;
        const source = this.#pdfSources[Number(this.#pdfSelect.value)];
        if (this.#pdfSelect.value === '') {
          if (this.#preview?.unsaved) await this.#preview.flush();
          this.#projectPdfTarget = null;
          if (this.#preview?.id === 'note-pdf') { this.#preview.dispose(); this.#preview = null; await this.openFile(this.file,this.sourceDocument); }
          return;
        }
        if (source) await this.#openWorkspacePdf(source);
      }));
      this.#pdfPicker.append(pdfLabel,this.#pdfSelect);
      this.#sourcePane.append(this.#pdfPicker, this.#tools, editor);
      this.#previewPane = document.createElement('section'); this.#previewPane.className = 'text-preview-pane ws-right'; this.#previewPane.setAttribute('aria-label', 'Rendered preview');
      this.#previewTitle = document.createElement('div'); this.#previewTitle.className = 'ws-preview-header'; this.#previewTitle.textContent = 'Document preview';
      this.#previewPane.append(this.#previewTitle);
      this.#divider = document.createElement('div'); this.#divider.className = 'text-divider ws-split'; this.#divider.tabIndex = 0;
      for (const [name, value] of Object.entries({ role: 'separator', 'aria-label': 'Resize source and preview', 'aria-orientation': 'vertical', 'aria-valuemin': '25', 'aria-valuemax': '75', 'aria-valuenow': '50' })) this.#divider.setAttribute(name, value);
      this.#divider.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
        event.preventDefault(); this.setSplitRatio(event.key === 'Home' ? .5 : this.#ratio + (event.key === 'ArrowLeft' ? -.05 : .05));
      }, { signal: this.#abort.signal });
      this.#divider.addEventListener('pointerdown', event => { if (event.button !== 0) return; event.preventDefault(); this.#dragging = true; this.#divider.setPointerCapture(event.pointerId); }, { signal: this.#abort.signal });
      this.#divider.addEventListener('pointermove', event => { if (!this.#dragging) return; const rect = this.#content.getBoundingClientRect(); if (rect.width) this.setSplitRatio((event.clientX - rect.left) / rect.width); }, { signal: this.#abort.signal });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) this.#divider.addEventListener(name, () => { this.#dragging = false; }, { signal: this.#abort.signal });
      this.#content.append(this.#sourcePane, this.#divider, this.#previewPane);
      this.root.append(this.#headerTools, this.#tabs, this.#content, this.#status);
      this.#editor = CodeMirror(editor, { value: '', lineNumbers: true, lineWrapping: true, mode: null, spellcheck: false, readOnly: true });
      this.#spelling = window.Spelling?.attach(this.#editor, {file:() => this.file});
      this.#editor.on('change', () => this.#refresh(true));
      this.#editor.on('cursorActivity', () => this.#refresh(false));
    }
    /** Measure the generic editor after navigation attaches its root.
     * @param {object} options Optional headerSlot for shared document-level layout controls.
     * @pre Root is attached to the visible viewer. @post CodeMirror paints at the visible size.
     * Buffers and histories are retained. @return {Promise<void>} First visible frame.
     * @throws {Error} Measurement failures reach the navigation boundary.
     */
    async mount(options = {}) {
      if (this.#destroyed) return;
      if (options.headerSlot) options.headerSlot.replaceChildren(this.#headerTools);
      await new Promise((resolve, reject) => {
        let finished = false;
        const measure = () => {
          if (finished) return; finished = true; clearTimeout(fallback);
          try { if (!this.#destroyed) this.#editor.refresh(); resolve(); }
          catch (error) { reject(error); }
        };
        // Native webviews can suspend animation frames while their window is inactive.
        const fallback = setTimeout(measure,100); requestAnimationFrame(measure);
      });
      if (!this.#destroyed) await this.#writingView?.mount?.();
      if (!this.#destroyed) await this.#refreshProjectPdfs();
    }

    /** Read all-buffer dirty state. @param {void} none. @pre Host exists.
     * @post No changes. @return {boolean} Any unsaved file. @throws {void} None.
     */
    get unsaved() { return !!this.#preview?.unsaved || [...this.#sessions.values()].some(entry => entry.session.unsaved); }
    /** Read active path. @param {void} none. @pre Host exists.
     * @post No changes. @return {string|undefined} Path. @throws {void} None.
     */
    get file() { return this.#active?.session.file; }
    /** Read the authorized source root identity. @param {void} none.
     * @pre Host exists. @post No changes. @return {string|null} Paper id or project root.
     * @throws {void} None.
     */
    get sourceDocument() { return this.#active?.sourceDocument || null; }
    /** Activate a cached buffer or load one without replacing the active file on read failure.
     * @param {string} file Relative path. @param {string|null} sourceDocument Authorized source root.
     * @pre Provider supports independent editing. @post Per-file histories and dirty buffers survive switches.
     * @return {Promise<void>} Activation. @throws {Error} Unsupported type or read failure.
     */
    async openFile(file, sourceDocument = null) {
      const run = ++this.#openRun;
      const provider = window.FileTypes.registry.resolve(file);
      if (!provider?.capabilities.text) throw new Error('This file type has no text editor');
      const key = JSON.stringify([sourceDocument, file]);
      let entry = this.#sessions.get(key);
      if (!entry) {
        let opening = this.#opening.get(key);
        if (!opening) {
          const query = new URLSearchParams({ path: file });
          if (sourceDocument) query.set('source_document', sourceDocument);
          opening = this.#api(this.#base + '/text-file?' + query).then(snapshot => {
            if (this.#destroyed) return;
            const persist = update => this.#api(this.#base + '/text-file', {
              method: 'PUT', body: JSON.stringify({ ...update, path: file, source_document: sourceDocument }),
            });
            const loaded = { key, provider, sourceDocument, order: run, session: new TextSession(snapshot, persist, provider.mode || null) };
            this.#sessions.set(key, loaded);
            return loaded;
          }).finally(() => this.#opening.delete(key));
          this.#opening.set(key, opening);
        }
        entry = await opening;
      }
      if (this.#destroyed) return;
      if (this.#preview?.unsaved && !provider.capabilities.projectPdfPairing) await this.#preview.flush();
      if (this.#destroyed) return;
      if (run < this.#activatedRun && this.#active) { this.#refresh(); return; }
      this.#activatedRun = Math.max(run, this.#activatedRun);
      if (this.#active) this.#active.writingMode = this.#writingView?.mode;
      this.#writingView?.dispose(); this.#writingView = null;
      ++this.#pdfCatalogRun;
      this.#active = entry;
      const canPairPdf = this.canPreviewProjectPdf;
      if (!canPairPdf) this.#pdfPicker.hidden = true;
      const pairedPdf = canPairPdf && this.#preview?.id === 'note-pdf' && this.#preview.rebind ? this.#preview : null;
      if (!pairedPdf) this.#preview?.dispose(); this.#preview = null;
      entry.session.attach(this.#editor); this.#editor.setOption('readOnly', false);
      const resources = {
        file, linkedNote: !!sourceDocument,
        uploadNoteImage: async image => {
          const read = this.#capabilities().readClipboardImage;
          if (!read) throw new Error('Clipboard image reading is unavailable.');
          const data = await read(image);
          if (this.#destroyed || this.#active !== entry) throw new Error('The note closed before the image was saved.');
          const result = await this.#api(this.#base + '/note-file/images', {method:'POST',body:JSON.stringify({path:file,source_document:sourceDocument,name:image.name,data})});
          // Refresh failure must not hide a published asset from the note insertion.
          try { await this.#capabilities().refreshProjectFiles?.(); }
          catch (error) { this.#message('Image saved as ' + result.path + '. File list refresh failed: ' + error.message,true); }
          return result;
        },
        projectImageURL: path => this.#base + '/image-file?' + new URLSearchParams({path}),
        openFile: path => this.#run(() => this.openFile(path, sourceDocument)), imageURL: path => {
          const query = new URLSearchParams({ path }); if (sourceDocument) query.set('source_document', sourceDocument);
          return this.#base + '/image-file?' + query;
        },
      };
      this.#writingView = window.TextEditorViews?.get(provider.id)?.(this.#editor, entry.writingMode, {...this.#context(),...resources});
      this.#preview = pairedPdf || window.TextPreviews.get(provider.id)?.(resources);
      pairedPdf?.rebind(this.#context());
      if (this.#preview) this.#previewPane.append(this.#preview.element);
      this.#previewTitle.textContent = this.#preview?.label || 'Document preview';
      this.#content.dataset.view = this.#preview ? (entry.view || 'split') : 'edit';
      for (const mount of this.#mounts) mount.dispose();
      this.#tools.replaceChildren();
      this.#mounts = (provider.standaloneToolbarAreas || provider.toolbarAreas).map(area => window.EditorTools.registry.mount(area, this.#context(), provider.label + ' tools'));
      for (const mount of this.#mounts) this.#tools.append(mount.element);
      this.#refresh(); this.#editor.refresh(); this.#editor.focus(); this.#onFile();
      if (this.root.isConnected) await this.#writingView?.mount?.();
      if (this.root.isConnected) await this.#refreshProjectPdfs();
    }
    /** Read tab keys in opening order, including files with identical relative paths in different roots.
     * @pre Host exists. @post No mutation. @return {string[]} Tab snapshot. @throws {void} None.
     */
    getOpenTabs() {
      return [...this.#sessions.values()].sort((left, right) => left.order - right.order).map(entry => entry.key);
    }

    /** Resolve the identity and supported operations of a text tab.
     * @param {string} key Tab key scoped to the source root and path.
     * @pre Workspace is initialized. @post Selection, buffers and opening order are unchanged.
     * @returns {object|null} Immutable target for this opening, or null for a closed tab.
     * @throws {void} None.
     */
    getTabTarget(key) {
      const entry = this.#sessions.get(key);
      if (!entry || this.#destroyed) return null;
      return entry.target ??= window.EditorTools.fileActionTarget({
        key, file: entry.session.file, sourceDocument: entry.sourceDocument,
        scope: entry.sourceDocument ? 'linked' : 'project', base: () => this.#base,
      }, entry.provider, { close: true, pin: true });
    }

    /** Check whether closing a tab would discard edits.
     * @pre Key comes from the strip. @post No mutation. @return {boolean} Whether the tab is saved.
     * @throws {void} None.
     */
    isTabSaved(key) { return !this.#sessions.get(key)?.session.unsaved; }

    /** Read the matching tab's close protection.
     * @pre Host exists. @post No mutation. @return {boolean} Whether the tab is pinned. @throws {void} None.
     */
    isTabPinned(key) { return !!this.#sessions.get(key)?.pinned; }

    /** Change close protection while preserving the current tab and opening order.
     * @pre Key identifies an open tab. @post Updated controls. @throws {Error} Closed tab or rendering failure.
     */
    setTabPinned(key, pinned) {
      const entry = this.#sessions.get(key);
      if (!entry) throw new Error('Cannot pin a closed tab.');
      entry.pinned = pinned;
      this.#refreshTabs();
    }

    /** Close the selected tabs in one batch after saving in flight finishes and discards are confirmed.
     * @pre Keys come from this host. @post Active close selects a neighbor or clears the editor.
     * @return {Promise<boolean>} Whether tabs closed. @throws {Error} Save or activation failure.
     */
    async closeTabs(keys, { includePinned = false } = {}) {
      const selected = keys.map(key => this.#sessions.get(key)).filter(Boolean);
      const canClose = entry => this.#sessions.get(entry.key) === entry && (includePinned || !entry.pinned);
      let closing = selected.filter(canClose);
      let pending = closing.map(entry => entry.session.pendingSave).filter(Boolean);
      while (pending.length) {
        await Promise.all(pending);
        closing = closing.filter(canClose);
        pending = closing.map(entry => entry.session.pendingSave).filter(Boolean);
      }
      if (!closing.length) return false;
      if (closing.includes(this.#active) && this.#preview?.unsaved) await this.#preview.flush();
      const dirty = closing.filter(entry => entry.session.unsaved);
      if (dirty.length && !confirm(`Close without saving edits to:\n${dirty.map(entry => entry.session.file).join('\n')}?`)) return false;

      const tabs = this.getOpenTabs(), index = tabs.indexOf(this.#active?.key);
      const activeClosing = closing.includes(this.#active);
      for (const entry of closing) {
        this.#sessions.delete(entry.key);
        entry.session.dispose();
      }
      if (!activeClosing) { this.#refreshTabs(); return true; }

      const next = tabs.slice(index + 1).find(key => this.#sessions.has(key))
        || tabs.slice(0, index).reverse().find(key => this.#sessions.has(key));
      if (next) {
        const entry = this.#sessions.get(next);
        await this.openFile(entry.session.file, entry.sourceDocument);
      } else {
        this.#active = null;
        this.#writingView?.dispose(); this.#writingView = null;
        this.#preview?.dispose(); this.#preview = null;
        this.#pdfPicker.hidden = true;
        this.#pdfSelect.value = ''; this.#projectPdfTarget = null; this.#pdfAuto = true;
        for (const mount of this.#mounts) mount.dispose();
        this.#mounts = [];
        this.#tools.replaceChildren();
        this.#editor.setOption('readOnly', true);
        this.#editor.swapDoc(CodeMirror.Doc(''));
        this.#refresh();
        this.#onFile();
      }
      return true;
    }
    /** Save every dirty buffer. @param {void} none. @pre Host is active.
     * @post Successful buffers are saved; failures preserve all remaining edits.
     * @return {Promise<void>} Completion. @throws {Error} First save failure.
     */
    async saveAll() { if (this.#preview?.unsaved) await this.#preview.flush(); for (const { session } of this.#sessions.values()) await session.save(); this.#refresh(); }
    /** Reconnect the same buffers after a server session refresh.
     * @param {string} base Current authenticated project route.
     * @pre Same project root. @post Future reads/saves use the renewed route.
     * @return {void} Nothing. @throws {TypeError} Invalid route.
     */
    reconnect(base) { if (typeof base !== 'string' || !base.startsWith('/api/projects/')) throw new TypeError('Choose a project route'); this.#base = base; }
    /** Reload saved buffers without replacing local edits on failure.
     * @param {void} none. @pre Caller has saved local work.
     * @post External revisions are reflected; all controls are restored on failure.
     * @return {Promise<void>} Completion. @throws {Error} Read failure or unsaved changes.
     */
    async refreshFromDisk() {
      if (this.unsaved) throw new Error('Save text changes before reloading');
      this.root.inert = true;
      try {
        const snapshots = await Promise.all([...this.#sessions.values()].map(async entry => {
          const query = new URLSearchParams({ path: entry.session.file }); if (entry.sourceDocument) query.set('source_document', entry.sourceDocument);
          return [entry.session, await this.#api(this.#base + '/text-file?' + query)];
        }));
        for (const [session, snapshot] of snapshots) session.reload(snapshot);
        this.#refresh();
        await this.#refreshProjectPdfs();
      } finally { this.root.inert = false; }
    }
    /** Supply narrow capabilities to Tools. @param {string} pdfLayout Optional layout for a PDF open. @pre Active file.
     * @post No mutation. @return {object} Current session and recovery interface. @throws {void} None.
     */
    #context(pdfLayout, unsaved = this.unsaved) {
      const capabilities = this.#capabilities();
      return { ...capabilities, workspaceControlsPdf: this.canPreviewProjectPdf && !!capabilities.listProjectSources, session: this.#active?.session, file: this.file, sourceDocument: this.sourceDocument, writingView: this.#writingView, message: (text, error = false) => this.#message(text, error), unsaved, saveAll: () => this.saveAll(), fileType: this.#active?.provider.id, keyTarget: this.root, view: 'source', previewMode: this.#content.dataset.view, setPreviewMode: mode => this.setPreviewMode(mode), openSidePreview:(id,factory,target) => this.openSidePreview(id,factory,target,pdfLayout), run: command => this.#run(command) };
    }
    /** Report whether the current buffer can host a project PDF beside it.
     * @pre Text workspace exists. @post No editor changes.
     * @returns {boolean} The active provider opts in and the PDF feature is available.
     * @throws {void} None.
     */
    get canPreviewProjectPdf() { return !!(this.#active?.provider.capabilities.projectPdfPairing && window.NoteSources && window.NotePdfPreview); }
    /** Show a workspace PDF using the existing note preview.
     * @param {string} href PDF location. @param {string} name Optional PDF label.
     * @param {object} reference Optional source reference. @param {string} layout Layout to restore; explicit opens default to split.
     * @pre Active note and validated project PDF URL. @post Text and history stay intact.
     * @returns {Promise<void>} Preview completion.
     * @throws {Error} Unsupported preview or PDF load failure. Related: openSidePreview.
     */
    previewProjectPdf(href, name, reference, layout) {
      if (!this.canPreviewProjectPdf) throw new Error('The active file cannot preview a PDF.');
      return window.NoteSources.preview(href,this.#context(layout),reference,name);
    }
    /** Open a catalog PDF without inserting a link or saving source text.
     * @param {object} source Authorized catalog entry. @param {string} layout Optional saved layout.
     * @pre Authorized tree source; host owns the active buffer.
     * @post Stale resolution cannot replace another file's preview.
     * @returns {Promise<void>} Preview completion. @throws {Error} PDF resolution failure.
     */
    async #openWorkspacePdf(source, layout) {
      const entry = this.#active, run = this.#pdfCatalogRun, base = await source.resolvePdf();
      if (this.#destroyed || entry !== this.#active || run !== this.#pdfCatalogRun) return;
      source.resolvedBase = base;
      await this.previewProjectPdf(base+'/original#page=1&kind=context',source.entry.name,undefined,layout);
    }
    /** Populate the shared project's PDFs automatically, without editing any note.
     * @pre Attached text workspace. @post One available PDF opens automatically; several require selection.
     * @throws {Error} Catalog/preview failure leaves buffers and existing PDF intact.
     */
    async #refreshProjectPdfs() {
      const list = this.#capabilities().listProjectSources;
      if (!list || !this.canPreviewProjectPdf) return;
      const run = ++this.#pdfCatalogRun, entry = this.#active, selected = this.#pdfSelect.value !== '' ? this.#pdfSources[Number(this.#pdfSelect.value)] : null;
      const sources = (await list()).filter(source=>source.pdf);
      if (this.#destroyed || run !== this.#pdfCatalogRun || entry !== this.#active) return;
      this.#pdfSources = sources; this.#pdfPicker.hidden = !sources.length;
      this.#pdfSelect.replaceChildren();
      const none = document.createElement('option'); none.value = ''; none.textContent = 'No PDF'; this.#pdfSelect.append(none);
      sources.forEach((source,index)=>{const option=document.createElement('option');option.value=String(index);option.textContent=source.label;this.#pdfSelect.append(option);});
      const activeBase = window.NoteSources.parse(this.#projectPdfTarget?.href)?.base;
      const retained = sources.findIndex(source=>(selected && JSON.stringify(source.target)===JSON.stringify(selected.target)) ||
        (activeBase && (source.resolvedBase===activeBase || activeBase.endsWith('/'+(source.target?.document || source.entry.review_document || 'NO_DOCUMENT')))));
      this.#pdfSelect.value = retained >= 0 ? String(retained) : '';
      if (this.#preview) return;
      if (this.#projectPdfTarget) {
        const { href, name } = this.#projectPdfTarget;
        await this.previewProjectPdf(href,name,undefined,entry.view); return;
      }
      if (!this.#pdfAuto) return;
      const reference = window.NoteSources.references(entry.session.getText())[0];
      if (reference) { await this.previewProjectPdf(reference.href,undefined,reference,entry.view); return; }
      if (sources.length === 1) { this.#pdfSelect.value = '0'; await this.#openWorkspacePdf(sources[0],entry.view); }
    }
    /** Mount a filetype-owned side preview in the shared resizable workspace.
     * @param {string} id Preview type. @param {Function} factory Preview controller constructor.
     * @param {object} target Location passed to the preview controller.
     * @param {string} layout Source/preview layout to use; defaults to split.
     * @pre Factory supplies element/update/show/dispose; active file owns the request.
     * @post Existing buffer/history remain; repeated opens reuse the same preview.
     * @returns {Promise<void>} Preview completion.
     * @throws {Error} Preview or rendering failure leaves the source editor intact.
     */
    async openSidePreview(id, factory, target, layout = 'split') {
      if (this.#destroyed) return;
      if (id === 'note-pdf') {
        if (!this.canPreviewProjectPdf) throw new Error('The active file cannot preview a PDF.');
        this.#projectPdfTarget = { href: target.href, name: target.name };
        const base = window.NoteSources.parse(target.href)?.base;
        const index = this.#pdfSources.findIndex(source=>source.resolvedBase===base || base?.endsWith('/'+(source.target?.document || source.entry.review_document || 'NO_DOCUMENT')));
        if (index >= 0) this.#pdfSelect.value = String(index);
      }
      const entry = this.#active;
      if (this.#preview?.id !== id) {
        if (this.#preview?.unsaved) await this.#preview.flush();
        if (this.#destroyed || entry !== this.#active) return;
        const candidate = factory();
        if (!candidate?.element || !['update','show','dispose'].every(method=>typeof candidate[method]==='function')) throw new TypeError('Side previews need element, update, show and dispose');
        this.#preview?.dispose(); this.#preview = candidate; this.#previewPane.append(candidate.element);
      }
      const preview = this.#preview;
      this.#previewTitle.textContent = preview.label || 'Document preview';
      this.#content.dataset.view = entry.view = layout; this.#refresh(); this.#editor.refresh();
      await new Promise(resolve=>{ const fallback = setTimeout(resolve,100); requestAnimationFrame(()=>{clearTimeout(fallback);resolve();}); });
      if (this.#destroyed || entry !== this.#active || preview !== this.#preview) return;
      await preview.show(target);
    }
    /** Switch a contributed preview without replacing its native buffer.
     * @param {string} mode edit, split or preview. @pre Active preview provider.
     * @post Per-file mode is retained; editor history and dirty state are preserved.
     * @return {void} Nothing. @throws {Error} Unsupported mode or missing preview.
     */
    setPreviewMode(mode) {
      if (!this.#preview || !['edit', 'split', 'preview'].includes(mode)) throw new Error('Choose an available preview mode');
      this.#active.view = mode; this.#content.dataset.view = mode; this.#refresh(); this.#editor.refresh();
      if (mode !== 'preview') this.#editor.focus();
    }
    /** Resize the shared source/preview columns. @param {number} ratio Source fraction.
     * @pre Finite ratio. @post Ratio is confined to 25–75%; native buffers survive.
     * @return {void} Nothing. @throws {TypeError} Nonfinite ratio.
     */
    setSplitRatio(ratio) {
      if (!Number.isFinite(ratio)) throw new TypeError('Split ratio must be finite');
      this.#ratio = Math.min(.75, Math.max(.25, ratio));
      this.#content.style.setProperty('--text-source-ratio', this.#ratio + 'fr');
      this.#content.style.setProperty('--text-preview-ratio', (1 - this.#ratio) + 'fr');
      this.#divider.setAttribute('aria-valuenow', String(Math.round(this.#ratio * 100))); this.#editor.refresh();
    }
    /** Refresh contributed Tool state after an external capability changes.
     * @param {void} none No arguments. @pre Host exists.
     * @post Controls retain identity and reflect current capabilities.
     * @return {void} Nothing. @throws {Error} Contribution refresh failure.
     */
    refreshTools() { this.#refresh(); }
    /** Report failures at the interaction seam. @param {Function} command User action.
     * @pre Host exists. @post Errors are visible and buffers retained.
     * @return {Promise<*>} Result. @throws {void} None when reporting is available.
     */
    async #run(command) { try { const result = await command(); this.#refresh(); return result; } catch (error) { this.#message(error.message, true); this.#refresh(); } }
    /** Refresh toolbar state and file tabs without recreating toolbar controls.
     * @param {void} none. @pre Editor exists. @post Dirty indicators and Tool states reflect buffers.
     * @return {void} Nothing. @throws {Error} Tool refresh failure.
     */
    #refresh(textChanged = true) {
      if (this.#destroyed) return;
      const mode = this.#content.dataset.view;
      this.#sourcePane.hidden = !!this.#preview && mode === 'preview';
      this.#previewPane.hidden = !this.#preview || mode === 'edit';
      this.#divider.hidden = !this.#preview || mode !== 'split';
      this.#headerTools.hidden = !this.#preview;
      this.root.classList.toggle('text-has-preview', !!this.#preview);
      for (const button of this.#viewSwitch.children) { button.textContent = this.#preview?.viewLabels?.[button.dataset.view] || {edit:'Source',split:'Both',preview:'Preview'}[button.dataset.view]; button.setAttribute('aria-label',button.textContent); button.classList.toggle('on', button.dataset.view === mode); button.setAttribute('aria-pressed', String(button.dataset.view === mode)); }
      if (textChanged && this.#preview && this.#content.dataset.view !== 'edit') this.#preview.update(this.#active.session.getText());
      const unsaved = this.unsaved;
      const context = this.#context(undefined, unsaved);
      for (const mount of this.#mounts) mount.refresh(context);
      this.#refreshTabs();
      this.#status.textContent = unsaved ? 'Unsaved changes · Ctrl/Cmd+S to save' : this.#active ? 'All changes saved' : 'Open a file from the sidebar';
    }
    /** Publish current tab metadata to the shared strip and menu.
     * @pre Host exists. @post Tabs reflect saved state and selection. @throws {Error} DOM failure.
     */
    #refreshTabs() {
      const rows = this.getOpenTabs().map(key => {
        const entry = this.#sessions.get(key);
        return { key, file: entry.session.file, selected: entry === this.#active };
      });
      this.#fileTabs.render(this.#tabs, rows, {
        activate: key => this.#run(() => {
          const entry = this.#sessions.get(key);
          return this.openFile(entry.session.file, entry.sourceDocument);
        }),
        menu: (key, x, y) => this.#fileTabs.show(key, x, y),
      });
    }
    /** Release toolbar contributions and editor references after the caller saves.
     * @param {void} none. @pre Caller has preserved unsaved work.
     * @post Host listeners and DOM are removed. @return {void} Nothing. @throws {void} None.
     */
    async destroy() { if (this.#preview?.unsaved) await this.#preview.flush(); this.#spelling?.dispose(); this.#destroyed = true; this.#abort.abort(); this.#fileTabs.dismiss(); this.#writingView?.dispose(); this.#preview?.dispose(); this.#preview = null; for (const mount of this.#mounts) mount.dispose(); this.#mounts = []; for (const button of this.#viewSwitch.children) window.EditorTools.Tool.unbind(button); this.#headerTools.remove(); for (const entry of this.#sessions.values()) entry.session.dispose(); this.#sessions.clear(); this.#active = null; this.#editor.getWrapperElement().remove(); this.root.remove(); }
  }
  const registry = window.EditorTools.registry;
  registry.contribute('text.actions', { id: 'text.save', label: 'Save files', info: 'Save all open text files', icon: 'save', shortcut: 'Ctrl/Cmd+S', enabled: ({ unsaved }) => !!unsaved, execute: ({ saveAll }) => saveAll() });
  registry.contribute('text.actions', { id: 'text.undo', label: 'Undo', icon: 'undo', enabled: ({ session }) => !!session?.history().undo, execute: ({ session }) => session.undo() });
  registry.contribute('text.actions', { id: 'text.redo', label: 'Redo', icon: 'redo', enabled: ({ session }) => !!session?.history().redo, execute: ({ session }) => session.redo() });
  window.TextSession = TextSession; window.TextWorkspace = TextWorkspace;
  const views = new Map();
  window.TextEditorViews = Object.freeze({
    /** Register an editable presentation factory for a filetype.
     * @pre Unique id and callable factory. @post Future hosts can attach the view.
     * @throws {TypeError} Invalid registration. Related: TextWorkspace.openFile.
     */
    register(id, factory) { if (!id || typeof factory !== 'function' || views.has(id)) throw new TypeError('Editor view requires a unique filetype and factory'); views.set(id, factory); },
    /** Resolve a presentation. @pre Registry exists. @post No mutation.
     * @returns {Function|undefined} Factory. @throws {void} None.
     */
    get(id) { return views.get(id); },
  });
  const previews = new Map();
  window.TextPreviews = Object.freeze({
    /** Register a trusted filetype preview factory. @param {string} id Catalog ID.
     * @param {Function} factory Returns element/update(text)/dispose(). @pre Unique ID.
     * @post Future hosts can compose this preview. @return {void} Nothing. @throws {TypeError} Invalid registration.
     */
    register(id, factory) { if (!id || typeof factory !== 'function' || previews.has(id)) throw new TypeError('Preview requires a unique filetype and factory'); previews.set(id, factory); },
    /** Resolve a preview factory. @param {string} id Filetype ID. @pre Registry loaded.
     * @post No changes. @return {Function|undefined} Factory. @throws {void} None.
     */
    get(id) { return previews.get(id); },
  });
})();
