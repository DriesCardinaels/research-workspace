/* Browser-style Find for the active CodeMirror document, including offscreen lines. */
'use strict';
(() => {
  const panels = new WeakMap();
  const { icons, Tool } = window.EditorTools;
  icons.register('find-query', 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M14.5 14.5 21 21');
  icons.register('find-previous', 'm6 15 6-6 6 6');
  /** Locate the visible source pane for a keyboard or toolbar invocation.
   * @pre The browser shell is mounted. @post No editor state changes.
   * @returns {CodeMirror|undefined} Visible editor, if any. @throws {Error} DOM access failure.
   */
  function visibleEditor() {
    return Array.from(document.querySelectorAll('.CodeMirror')).find(node => node.getClientRects().length)?.CodeMirror;
  }

  /** Open or refocus Find on a single editor document.
   * @param {CodeMirror} cm Visible editor. @pre Its wrapper is mounted.
   * @post Matches track this buffer until dismissal or a document switch.
   * @returns {void} @throws {Error} Editor or DOM failure.
   */
  function open(cm) {
    if (!cm) return;
    if (panels.has(cm)) {
      const input = panels.get(cm);
      input.focus(); input.select(); return;
    }
    const bar = document.createElement('div');
    bar.className = 'source-find'; bar.setAttribute('role', 'search');
    const input = document.createElement('input');
    input.type = 'text'; input.placeholder = 'Find in file'; input.setAttribute('aria-label', 'Find in file');
    const status = document.createElement('span'); status.setAttribute('role', 'status');
    const field = document.createElement('label');
    field.className = 'source-find-field';
    field.append(icons.create('find-query'), input);
    bar.append(field, status);
    const doc = cm.getDoc();
    let matches = [], index = 0, mark = null;

    /** Reveal one match. @pre Matches belong to doc. @post Only the active match is marked.
     * @returns {void} @throws {Error} Invalid document position.
     */
    function reveal() {
      mark?.clear(); mark = null;
      previous.disabled = next.disabled = matches.length === 0;
      status.textContent = matches.length ? (index + 1) + ' of ' + matches.length : input.value ? 'No matches' : '';
      if (!matches.length) return;
      const from = doc.posFromIndex(matches[index]), to = doc.posFromIndex(matches[index] + input.value.length);
      mark = doc.markText(from, to, {className: 'source-find-match'});
      cm.scrollIntoView({from, to}, 48);
    }
    /** Rebuild literal, case-insensitive matches from the complete buffer.
     * @pre The query and document are current. @post The nearest following match is shown.
     * @returns {void} @throws {Error} Editor access failure.
     */
    function search() {
      const start = doc.indexFromPos(doc.getCursor('from'));
      matches = [];
      if (input.value) {
        const literal = input.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp(literal, 'giu');
        for (const match of doc.getValue().matchAll(pattern)) matches.push(match.index);
      }
      index = Math.max(0, matches.findIndex(offset => offset >= start));
      reveal();
    }
    /** Step through matches with wraparound. @pre Direction is 1 or -1.
     * @post The adjacent result is visible. @returns {void} @throws {Error} Editor failure.
     */
    function step(direction) {
      if (!matches.length) return;
      index = (index + direction + matches.length) % matches.length; reveal();
    }
    /** Detach the panel from its document. @pre Panel is open.
     * @post Listeners and highlighting are removed. @returns {void} @throws {Error} Editor failure.
     */
    function close() {
      cm.off('swapDoc', close); cm.off('changes', search);
      mark?.clear(); bar.remove(); panels.delete(cm);
    }
    /** Bind an icon button with an accessible name and shortcut hint.
     * @param {string} id Find action name. @param {string} label Accessible name.
     * @param {string} icon Registered toolbar icon. @param {string} shortcut Keyboard hint.
     * @param {Function} execute Find action. @pre The icon catalog and toolbar are available.
     * @post The button dispatches through Tool.bind. @returns {HTMLButtonElement} Mounted control.
     * @throws {Error} Invalid icon or tool definition.
     */
    function button(id, label, icon, shortcut, execute) {
      const control = document.createElement('button');
      control.type = 'button';
      control.append(icons.create(icon));
      Tool.bind(control, {id: 'find.' + id, label, icon, info: label + ' (' + shortcut + ')', execute});
      bar.append(control);
      return control;
    }
    const previous = button('previous', 'Previous match', 'find-previous', 'Shift+Enter', () => step(-1));
    const next = button('next', 'Next match', 'chevronDown', 'Enter', () => step(1));
    button('close', 'Close Find', 'Esc', () => { close(); cm.focus(); });
    input.addEventListener('input', search);
    bar.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); cm.focus(); }
      if (event.key === 'Enter' && event.target === input) { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
    });
    panels.set(cm, input);
    cm.getWrapperElement().parentElement.append(bar);
    const selected = doc.getSelection();
    if (!/[\r\n]/.test(selected)) input.value = selected;
    cm.on('changes', search); cm.on('swapDoc', close);
    search(); input.focus(); input.select();
  }

  for (const area of ['workspace.source', 'text.actions']) {
    window.EditorTools.registry.contribute(area, {id: 'file.find', label: 'Find', info: 'Find in file (Cmd/Ctrl+F)',
      showText: true, execute: () => open(visibleEditor())}, {views: ['source', 'both']});
  }
  window.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'f'
      || document.querySelector('dialog[open]') || event.target.closest?.('.pdfa')) return;
    const cm = visibleEditor();
    if (cm) { event.preventDefault(); event.stopPropagation(); open(cm); }
  }, true);
})();
