/* Mermaid authoring uses the same text buffer, history and save path as other project files. */
'use strict';
(() => {
  CodeMirror.defineMode('workbench-mermaid', () => ({
    lineComment: '%%',
    /** Style a Mermaid comment line, leaving diagram statements and directives as source text.
     * @param {StringStream} stream Current source line. @pre The stream starts at the first column.
     * @post The stream advances to the end of the line without changing the document.
     * @returns {string|null} CodeMirror comment style or the default style. @throws {void} None.
     */
    token(stream) {
      const comment = stream.match(/^\s*%%(?!\{)/);
      stream.skipToEnd();
      return comment ? 'comment' : null;
    },
  }));

  const backgrounds = [
    {value: 'paper', label: 'Paper'},
    {value: 'white', label: 'White'},
    {value: 'black', label: 'Black'},
  ];
  const backgroundLine = /^%% workbench-background: (paper|white|black)[ \t]*(?=\r?$)/m;
  const openingLines = /^(?:---[ \t]*\r?\n[\s\S]*?^---[ \t]*(?:\r?\n|$))?(?:[ \t\r\n]|%%[^\r\n]*)*/m;
  const flowchart = /^(?:flowchart|graph)(?:[ \t]+(?:TB|TD|BT|RL|LR)(?=[ \t;\r\n]|$))?[ \t]*(?=[;\r\n]|$)/;
  const idHint = 'Use letters, digits, and underscores. Start with a letter.';
  const fields = {
    node: [
      {name: 'id', label: 'Node ID', hint: idHint, required: true, maxLength: 60},
      {name: 'label', label: 'Node label', required: true, maxLength: 140},
    ],
    arrow: [
      {name: 'from', label: 'From node ID', hint: 'For the starter diagram, use start or finish.', required: true, maxLength: 60},
      {name: 'to', label: 'To node ID', required: true, maxLength: 60},
      {name: 'label', label: 'Arrow label (optional)', maxLength: 140},
    ],
    link: [
      {name: 'id', label: 'Node ID', hint: 'Enter the ID of an existing node.', required: true, maxLength: 60},
      {name: 'url', label: 'Web address', type: 'url', required: true, maxLength: 2048},
    ],
  };

  /** Validate an identifier for the flowchart toolbar.
   * @param {string} value User input. @pre Form submitted.
   * @post No edit occurs. @return {string} Valid ID. @throws {Error} Invalid or reserved ID.
   */
  function nodeId(value) {
    const id = value.trim();
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(id) || /^(?:end|subgraph|flowchart|graph|click|class|classDef|style|linkStyle|direction|default|TB|TD|BT|RL|LR)$/i.test(id)) {
      throw new Error('Enter a node ID that starts with a letter and contains only letters, digits, or underscores. Use an ID other than a Mermaid keyword.');
    }
    return id;
  }

  /** Escape punctuation that may otherwise terminate or format a Mermaid label.
   * @param {string} value Form field. @pre Single-line input.
   * @post Source is untouched. @return {string} Mermaid entity-escaped label. @throws {void} None.
   */
  function labelText(value) {
    return value.trim().replace(/["#&<>\x60|]/g, character => '#' + character.charCodeAt(0) + ';');
  }

  /** Build the statement for the chosen action. Links use standard Mermaid href syntax.
   * @param {string} kind Action. @param {object} values Form data.
   * @pre Known action. @post Source is untouched. @return {string} Statement.
   * @throws {Error} Invalid identifier, label or web address.
   */
  function statement(kind, values) {
    if (kind === 'node') {
      const label = labelText(values.label);
      if (!label) throw new Error('Enter a node label.');
      return nodeId(values.id) + '["' + label + '"]';
    }
    if (kind === 'arrow') {
      const label = labelText(values.label);
      return nodeId(values.from) + ' -->' + (label ? '|' + label + '|' : '') + ' ' + nodeId(values.to);
    }
    const url = new URL(values.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Enter an HTTP or HTTPS address without credentials.');
    }
    return 'click ' + nodeId(values.id) + ' href "' + url.href.replace(/"/g, '%22') + '"';
  }

  /** Append a statement using the source file's newline convention and native undo.
   * @param {object} session Public text session. @param {string} line Complete statement.
   * @pre Editable diagram. @post One dirty edit. @return {void} Nothing. @throws {Error} Session failure.
   */
  function appendLine(session, line) {
    const text = session.getText();
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    const separator = text && !text.endsWith('\n') ? newline : '';
    session.replaceTextRange(text.length, text.length, separator + line + newline, '');
  }

  window.EditorTools.icons.register('diagramNode', 'M4 6h16v12H4z M9 12h6 M12 9v6');
  window.EditorTools.icons.register('diagramArrow', 'M3 12h17 M14 6l6 6-6 6');
  window.EditorTools.icons.register('diagramBackground', 'M3 4h18v16H3z M3 14h18 M3 9h18');
  for (const [kind, label, text, icon] of [
    ['node', 'Add node', 'Node', 'diagramNode'],
    ['arrow', 'Add arrow', 'Arrow', 'diagramArrow'],
    ['link', 'Add web link', 'Link', 'link'],
  ]) {
    window.EditorTools.registry.contribute('diagram.tools', {
      id: 'diagram.' + kind, label, text, icon, showText: true,
      enabled: ({session}) => !!session && flowchart.test(session.getText().replace(openingLines, '')),
      /** Open the authoring dialog for the current flowchart.
       * @param {object} context Public text session. @pre Flowchart active.
       * @post Cancel leaves the source intact. @return {void} Nothing. @throws {Error} Pane failure.
       */
      execute: ({session}) => {
        const pane = window.EditorPanes.form({
          title: label, fields: fields[kind], submitLabel: label,
          onSubmit: values => appendLine(session, '    ' + statement(kind, values)),
        });
        window.EditorPanes.open(pane.dialog, pane);
      },
    });
  }

  window.EditorTools.registry.contribute('diagram.tools', {
    id: 'diagram.background', label: 'Background', icon: 'diagramBackground', showText: true,
    /** Change the Workbench comment that stores the preview surface.
     * @param {object} context Public text session. @pre Diagram active.
     * @post File owns its background and undo history. @return {void} Nothing. @throws {Error} Pane failure.
     */
    execute: ({session}) => {
      const pane = window.EditorPanes.form({
        title: 'Diagram background',
        fields: [{name: 'background', label: 'Background', options: backgrounds, value: session.getText().match(backgroundLine)?.[1] || 'paper'}],
        submitLabel: 'Apply',
        onSubmit: ({background}) => {
          const current = session.getText().match(backgroundLine);
          const line = '%% workbench-background: ' + background;
          if (!current) appendLine(session, line);
          else if (current[1] !== background) session.replaceTextRange(current.index, current.index + current[0].length, line, current[0]);
        },
      });
      window.EditorPanes.open(pane.dialog, pane);
    },
  });

  window.TextPreviews.register('mermaid', () => {
    const frame = document.createElement('iframe');
    frame.className = 'diagram-preview';
    frame.title = 'Mermaid preview';
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    frame.src = '/static/features/diagrams/renderer.html';
    let loaded = false, latest, timeout;
    /** Send the newest source to the isolated renderer.
     * @pre Frame is mounted. @post No app data other than diagram text is sent.
     * @return {void} Nothing. @throws {void} None.
     */
    function send() {
      if (!loaded || latest === undefined) return;
      clearTimeout(timeout);
      const background = latest.match(backgroundLine)?.[1] || 'paper';
      frame.contentWindow?.postMessage({type: 'render-diagram', source: latest, background}, '*');
    }
    frame.addEventListener('load', () => { loaded = true; send(); });
    return {
      element: frame,
      label: 'Diagram preview',
      /** Coalesce rapid edits. @param {string} source Latest text.
       * @pre Preview is live. @post Latest source replaces pending work. @throws {void} None.
       */
      update(source) {
        if (source === latest) return;
        latest = source;
        clearTimeout(timeout);
        timeout = setTimeout(send, 160);
      },
      /** Cancel pending updates and remove the renderer. @pre Preview may be mounted.
       * @post The isolated frame is detached. @return {void} Nothing. @throws {void} None.
       */
      dispose() { clearTimeout(timeout); frame.remove(); },
    };
  });
})();
