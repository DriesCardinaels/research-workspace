/* Editable note typography over the original CodeMirror document. No HTML serialization. */
'use strict';
(() => {
  const headingPrefix = /^ {0,3}(#{1,6})[ \t]+/;
  // Use the bundled Markdown lexer for nested emphasis; keep note extensions local.
  const inlineParser = new window.marked.Marked();
  inlineParser.use({extensions:[{
    name:'noteHighlight', level:'inline',
    /** Locate a possible highlight. @pre Plain inline source. @post No mutation.
     * @returns {number} Candidate offset. @throws {void} None.
     */
    start(source) { return source.indexOf('=='); },
    /** Tokenize a highlight and recursively parse its formatted contents.
     * @pre Lexer calls at a candidate delimiter. @post Global Markdown parser unchanged.
     * @returns {object|undefined} Local extension token. @throws {Error} Lexer failure.
     */
    tokenizer(source) {
      const match = source.match(/^==(\{(#[a-fA-F0-9]{6})\})?(?=\S)(.+?)(?<!\\)==/);
      if (match) return {type:'noteHighlight',raw:match[0],color:match[2],opening:2 + (match[1]?.length || 0),tokens:this.lexer.inlineTokens(match[3])};
    },
  }]});
  /** Map nested lexer tokens to native styles, image/link widgets and hidden delimiters.
   * @param {object[]} tokens Marked inline tokens. @param {number} offset UTF-16 source offset.
   * @param {object[]} ranges Owned output decorations. @param {number[][]} markers Hidden ranges.
   * @pre Tokens retain raw source and offsets; code/comments are masked by describeLine.
   * @post Every recognized nested delimiter is recorded without changing the buffer.
   * @return {void} Nothing.
   * @throws {void} None. Related: NoteView decorations.
   */
  function describeTokens(tokens, offset, ranges, markers) {
    for (const token of tokens) {
      const end = offset + token.raw.length;
      const style = {strong:'bold',em:'italic',del:'strike',noteHighlight:'highlight'}[token.type];
      const source = token.type === 'link' && (window.NoteSources?.parse(token.href) || window.NoteSources?.parseProjectFile(token.href));
      if (token.type === 'image') ranges.push({from:offset,to:end,className:'note-image',image:token.href,label:token.text,title:token.title});
      else if (source) ranges.push({from:offset,to:end,className:'note-source',href:token.href,label:token.text});
      else if (style) {
        const opening = token.type === 'noteHighlight' ? token.opening : token.type === 'em' ? 1 : 2;
        const closing = token.type === 'em' ? 1 : 2;
        ranges.push({from:offset,to:end,contentFrom:offset + opening,contentTo:end - closing,className:'note-' + style,color:token.color});
        markers.push([offset,offset + opening],[end - closing,end]);
        describeTokens(token.tokens || [],offset + opening,ranges,markers);
      }
      offset = end;
    }
  }
  /** Toggle one emphasis layer while preserving any other enclosing styles.
   * @pre Plain selected Markdown and a supported delimiter.
   * @post Returns source for one native edit; bold markers never count as italic.
   * @throws {Error} Lexer failure. Related: inline note Tools.
   */
  function toggleInlineLayer(text, delimiter, wrap = true, mode = 'toggle') {
    const target = {'**':'strong','*':'em','~~':'del','`':'codespan'}[delimiter];
    if (target) {
      let tokens = window.marked.Lexer.lexInline(text,inlineParser.defaults), offset = 0;
      while (tokens.length === 1) {
        const token = tokens[0];
        if (token.type === target) {
          if (mode === 'apply') return text;
          const width = target === 'codespan' ? token.raw.match(/^`+/)[0].length : delimiter.length;
          const end = offset + token.raw.length;
          return text.slice(0,offset) + text.slice(offset + width,end - width) + text.slice(end);
        }
        if (!['em','strong','del','noteHighlight'].includes(token.type)) break;
        offset += token.type === 'em' ? 1 : token.type === 'noteHighlight' ? token.opening : 2;
        tokens = token.tokens || [];
      }
    }
    const end = delimiter === '“' ? '”' : delimiter;
    if (delimiter === '“' && text.startsWith(delimiter) && text.endsWith(end) && text.length >= 2)
      return mode === 'apply' ? text : text.slice(1,-1);
    return wrap && mode !== 'remove' ? delimiter + (text || 'text') + end : text;
  }
  /** Format selected text while preserving ATX headings and line endings.
   * @pre The caller indicates whether the first selected character starts its source line.
   * @post Heading markers stay outside the inline formatting.
   * @throws {Error} Lexer failure. Related: API note inline actions.
   */
  function toggleFormat(text, delimiter, startsLine = true, mode = 'toggle') {
    const emphasis = ['**','*','~~'].includes(delimiter);
    const lines = text.split(/(\r\n|\n)/);
    const prefixes = lines.map((line,index) => (index || startsLine) ? line.match(headingPrefix)?.[0] || '' : '');
    const hasHeading = prefixes.some(Boolean);
    if (!text || (!emphasis && !hasHeading)) return toggleInlineLayer(text,delimiter,true,mode);
    if (lines.length > 1 && !hasHeading) {
      const content = text.trim(), start = text.length - text.trimStart().length;
      // Older notes can have one layer around the entire selection.
      const unwrapped = toggleInlineLayer(content,delimiter,false);
      if (unwrapped !== content) return mode === 'apply' ? text : text.slice(0,start) + unwrapped + text.slice(start + content.length);
    }
    return lines.map((line,index) => {
      const prefix = prefixes[index], body = line.slice(prefix.length), content = body.trim();
      if (!content) return line;
      const start = line.length - body.trimStart().length;
      return line.slice(0,start) + toggleInlineLayer(content,delimiter,true,mode) + line.slice(start + content.length);
    }).join('');
  }
  /** Describe supported Markdown without changing the source.
   * @pre Text is one document line; fenced code is handled by the caller.
   * @post Returns style ranges only. @returns {object} Block class and inline ranges.
   * @throws {void} None. Used by NoteView and regression tests.
   */
  function describeLine(text) {
    const ranges = [], markers = [];
    const heading = text.match(headingPrefix);
    const block = heading || text.match(/^\s*(>+)\s?/) || text.match(/^\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/);
    let className = '';
    if (block) {
      className = heading ? 'note-h' + heading[1].length : /^\s*>/.test(block[0]) ? 'note-quote' : 'note-list';
      // Keep bullet and task markers visible and directly editable.
      if (className !== 'note-list') markers.push([0, block[0].length]);
    }
    // Mask metadata and code before parsing emphasis, keeping original UTF-16 offsets.
    let visible = text;
    const hasBacktick = text.includes('`');
    if (text.includes('<!--note-comment:')) {
      const literalCode = hasBacktick ? [...text.matchAll(/(`+)([^`]*?)\1/g)] : [];
      for (const match of text.matchAll(/<!--note-comment:([^>]*?)-->(.*?)<!--\/note-comment-->/g)) {
        if (literalCode.some(code => match.index >= code.index && match.index < code.index + code[0].length)) continue;
        let comment; try { comment = decodeURIComponent(match[1]); } catch { continue; }
        const from = match.index, content = from + match[0].indexOf('-->') + 3, to = content + match[2].length;
        markers.push([from, content], [to, from + match[0].length]);
        ranges.push({from:content,to,className:'note-comment',title:comment});
        visible = visible.slice(0, from) + '\uE000'.repeat(content - from) + visible.slice(content, to) + '\uE000'.repeat(from + match[0].length - to) + visible.slice(from + match[0].length);
      }
    }
    if (hasBacktick) {
      for (const match of visible.matchAll(/(`+)([^`]*?)\1/g)) {
        const start = match.index, end = start + match[0].length;
        ranges.push({from:start,to:end,contentFrom:start + match[1].length,contentTo:end - match[1].length,className:'note-code'});
        markers.push([start,start + match[1].length],[end - match[1].length,end]);
        visible = visible.slice(0,start) + '\uE000'.repeat(end-start) + visible.slice(end);
      }
    }
    if (/[*_~=\[]/.test(visible)) {
      describeTokens(window.marked.Lexer.lexInline(visible,inlineParser.defaults),0,ranges,markers);
    }
    const sources = window.NoteSources?.references(text) || [];
    for (const source of sources) {
      if (source.to > source.from) ranges.push({from:source.from,to:source.to,className:'note-source-quote',underlineColor:source.color});
    }
    return { className, ranges, markers, sources };
  }
  class NoteView {
    highlightColor = '#f9e2af';
    disposed = false;
    #context;
    #mounted = false;
    #paste; #pasteQueue = Promise.resolve(); #pasteMarks = new Set();
    #editor; #marks = []; #images = new Map(); #lines = []; #lineState = new Map(); #indentWidths = new Map(); #inlineRanges = new Map(); #rendering = false; #mode; #render; #renderLine; #enter; #oldKeys; #dialogs = new Set();
    /** Attach a reversible presentation to the host-owned editor.
     * @pre Editor displays the selected TextSession. @post Text/history remain intact.
     * @throws {Error} Native editor failure. Related: TextEditorViews registry.
     */
    constructor(editor, mode = 'note', context = {}) {
      this.#context = {...context,writingView:this};
      this.#editor = editor; this.#mode = mode;
      this.#oldKeys = editor.getOption('extraKeys');
      this.#render = () => this.#paint();
      this.#renderLine = (_editor, line, element) => this.#indentList(line, element);
      this.#enter = cm => {
        if (this.#mode !== 'note' || cm.somethingSelected() || cm.listSelections().length !== 1) return CodeMirror.Pass;
        const cursor = cm.getCursor(), line = cm.getLine(cursor.line);
        const match = line.match(/^(\s*)(?:(>\s?)|([-+*])\s+(\[[ xX]\]\s+)?|(\d+)([.)])\s+)(.*)$/);
        if (!match || cursor.ch !== line.length) return CodeMirror.Pass;
        if (!match[7].trim()) { cm.replaceRange('', {line:cursor.line,ch:0}, cursor, '+input'); return; }
        const prefix = match[2] || (match[3] ? match[3] + ' ' + (match[4] ? '[ ] ' : '') : (Number(match[5]) + 1) + match[6] + ' ');
        cm.replaceSelection((cm.getDoc().lineSeparator() || '\n') + match[1] + prefix, 'end', '+input');
      };
      editor.setOption('extraKeys', { ...this.#oldKeys, Enter: this.#enter });
      this.#paste = (_editor, event) => this.#pasteImage(event);
      editor.on('paste', this.#paste);
      editor.on('change', this.#render);
      editor.on('renderLine', this.#renderLine);
      this.setMode(mode);
    }
    /** Read current presentation. @pre Attached. @post No mutation.
     * @returns {string} note or source. @throws {void} None.
     */
    get mode() { return this.#mode; }
    /** Restore the first linked PDF after the note is attached and measurable.
     * @pre Host has mounted the editor. @post Linked notes default to the shared split view.
     * @throws {void} Source failures are reported through the host without losing the note.
     */
    async mount() {
      if (this.#mounted || this.disposed || this.#context.workspaceControlsPdf || !this.#context.pdfSourceColors) return;
      this.#mounted = true;
      const source = window.NoteSources.references(this.#editor.getDoc().getValue())[0];
      if (source) await this.#context.run(()=>window.NoteSources.preview(source.href,this.#context,source));
    }
    /** Read the source reference on the cursor line for recoloring.
     * @pre Attached note. @post No selection or text changes.
     * @throws {void} None; returns undefined without a linked quote.
     */
    sourceAtCursor() {
      const doc = this.#editor.getDoc(), line = doc.getCursor().line;
      const handle = doc.getLineHandle?.(line), cached = handle && this.#lineState.get(handle);
      if (cached) return cached.sources[0] ? { ...cached.sources[0], line } : undefined;
      const text = doc.getLine(line) || '';
      if (!text.includes('/api/projects/') && !text.includes('<!--note-comment:')) return undefined;
      return window.NoteSources.references(doc.getValue()).find(ref=>ref.line===line);
    }
    /** Capture where the file picker will insert links.
     * @pre Attached note. @post Returns a command tied to this buffer and selection.
     * @throws {Error} The command rejects a changed or inactive note. Related: notes.fileSource.
     */
    captureFileLinkInsertion() {
      const doc = this.#editor.getDoc(), at = doc.getCursor('to'), snapshot = doc.getValue();
      return link => {
        const current = doc.getCursor('to');
        if (this.disposed || doc.getValue() !== snapshot || at.line !== current.line || at.ch !== current.ch) {
          throw new Error('The note changed. Reopen the picker.');
        }
        const edit = window.NoteSources.insertLinkEdit(snapshot, doc.indexFromPos(at), link);
        doc.replaceRange(edit.insert,at,at,'note-file-link');
        doc.setCursor(doc.posFromIndex(edit.from + edit.insert.length));
      };
    }
    /** Capture clipboard images at the native paste boundary in either note mode.
     * @param {ClipboardEvent} event Native paste, before CodeMirror replaces selected text.
     * @pre Attached view and host upload capability. @post Text paste remains native;
     * image uploads queue in event order with tracked insertion points and one undo step each.
     * @return {void} Nothing. @throws {void} Upload/editor failures are reported by the host.
     * Disposal clears bookmarks; late uploads retain their files and report the path.
     */
    #pasteImage(event) {
      if (!this.#context.uploadNoteImage || event.defaultPrevented) return;
      const items = [...(event.clipboardData?.items || [])]
        .filter(item => item.kind === 'file' && /^image\//i.test(item.type))
        .map(item => item.getAsFile()).filter(Boolean);
      const files = items.length ? items : [...(event.clipboardData?.files || [])].filter(file=>/^image\//i.test(file.type));
      if (!files.length) return;
      event.preventDefault();
      const doc = this.#editor.getDoc(), bookmark = doc.setBookmark(doc.getCursor('to'),{insertLeft:true});
      this.#pasteMarks.add(bookmark);
      const command = async () => {
        let saved;
        try {
          for (const image of files) {
            if (this.disposed || this.#editor.getDoc() !== doc) throw new Error('The note closed before the image was saved.');
            const registry = window.FileTypes.registry;
            const named = registry.resolve(image.name);
            const provider = named?.capabilities.image && named.mime === image.type ? named
              : registry.list().find(type=>type.capabilities.image && type.mime === image.type);
            if (!provider) throw new Error('Paste a supported project image (PNG or JPEG).');
            const upload = named === provider ? image : new File([image],'clipboard' + provider.extensions[0],{type:provider.mime});
            if (image.size > 50 * 1024 * 1024) throw new Error('Pasted images must be at most 50 MB.');
            saved = await this.#context.uploadNoteImage(upload);
            const at = bookmark.find();
            if (this.disposed || this.#editor.getDoc() !== doc || !at) throw new Error('The note closed before the image could be inserted.');
            const line = doc.getLine(at.line), before = at.ch && !/\s/.test(line[at.ch - 1]) ? ' ' : '';
            const after = at.ch < line.length && !/\s/.test(line[at.ch]) ? ' ' : '';
            doc.replaceRange(before + saved.markdown + after,at,at,'note-paste-image');
            saved = null;
          }
        } catch (error) {
          throw new Error(error.message + (saved ? ' Image retained at ' + saved.path + '; insert it with Insert image or Raw Markdown.' : ''));
        } finally { bookmark.clear(); this.#pasteMarks.delete(bookmark); }
      };
      // Each host run catches and reports once, so a failed paste cannot poison later pastes.
      this.#pasteQueue = this.#pasteQueue.then(() => this.#context.run(command));
    }
    /** Align wrapped list text after the complete visible marker and indentation.
     * @pre CodeMirror has built a measured text line with its note-list class.
     * @post Only native line styles change; source, selection and history are preserved.
     * @throws {Error} DOM measurement failure. Related: renderLine and text-line measurement.
     */
    #indentList(line, element) {
      // renderLine fires before CodeMirror copies textClass onto the new element.
      const textClass = this.#editor.lineInfo?.(line)?.textClass || '';
      if (this.#mode !== 'note' || !(element.classList.contains('note-list') || textClass.split(/\s+/).includes('note-list'))) return;
      const prefix = line.text.match(/^\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/)?.[0];
      if (!prefix) return;
      const tabSize = this.#editor.getOption('tabSize') || 4; let column = 0;
      const expanded = [...prefix].map(character => {
        const width = character === '\t' ? tabSize - column % tabSize : 1;
        column += width; return character === '\t' ? ' '.repeat(width) : character;
      }).join('');
      const cacheKey = expanded + '\0' + (this.#editor.defaultCharWidth?.() || '');
      let width = this.#indentWidths.get(cacheKey);
      if (width === undefined) {
        const measure = document.createElement('span'); measure.className = 'note-list-measure'; measure.setAttribute('aria-hidden','true');
        measure.textContent = expanded;
        this.#editor.getWrapperElement().append(measure);
        try { width = measure.getBoundingClientRect().width; } finally { measure.remove(); }
        if (this.#indentWidths.size > 256) this.#indentWidths.clear();
        this.#indentWidths.set(cacheKey, width);
      }
      // A first-line negative indent leaves the marker at 4px; all text starts after it.
      element.style.paddingLeft = (4 + width) + 'px';
      element.style.textIndent = -width + 'px';
    }
    /** Own a note dialog until dismissal or file navigation.
     * @pre Open dialog. @post File disposal closes outstanding annotation UI.
     * @throws {Error} DOM failure. Related: notes/tools.js.
     */
    trackDialog(dialog) { this.#dialogs.add(dialog); dialog.addEventListener('close', () => this.#dialogs.delete(dialog), {once:true}); }
    /** Include hidden delimiters around a complete visible inline selection.
     * @pre Attached note. @post Complete nested layers are selected, respecting the original selection direction.
     * @throws {Error} Native selection failure. Related: inline formatting Tools.
     */
    selectInlineFormat() {
      const doc = this.#editor.getDoc();
      if (!doc.somethingSelected() || doc.listSelections().length !== 1) return;
      const from = doc.getCursor('from'), to = doc.getCursor('to');
      /** Expand selected content through adjacent delimiters.
       * @pre The offsets describe a range on this line. @post The heading prefix stays selected only if it was already included.
       * @throws {void} None. Related: the inline decoration ranges generated by #paint.
       */
      const expand = (line, first, last) => {
        const ranges = this.#inlineRanges.get(line);
        if (!ranges) return [first,last];
        const headingEnd = doc.getLine(line).match(headingPrefix)?.[0].length || 0;
        let start = Math.max(first,headingEnd), end = last;
        for (const range of ranges) {
          if (start >= range.from && start <= range.contentFrom && end >= range.contentTo && end <= range.to) {
            start = range.from; end = range.to;
          }
        }
        return [Math.min(first,start),end];
      };
      const [start,end] = from.line === to.line ? expand(from.line,from.ch,to.ch) : [
        expand(from.line,from.ch,doc.getLine(from.line).length)[0], expand(to.line,0,to.ch)[1],
      ];
      if (start === from.ch && end === to.ch) return;
      const first = {line:from.line,ch:start}, last = {line:to.line,ch:end}, anchor = doc.getCursor('anchor');
      if (anchor.line === from.line && anchor.ch === from.ch) doc.setSelection(first,last);
      else doc.setSelection(last,first);
    }
    /** Include existing highlight metadata when recoloring selected highlighted text.
     * @pre Attached note; single selection. @post Complete enclosing highlight selected.
     * @throws {Error} Native selection failure. Related: highlight/color Tools.
     */
    selectHighlight() {
      const doc = this.#editor.getDoc();
      if (!doc.somethingSelected() || doc.listSelections().length !== 1) return;
      const from = doc.getCursor('from'), to = doc.getCursor('to');
      if (from.line !== to.line) return;
      for (const match of doc.getLine(from.line).matchAll(/==(?:\{#[a-f\d]{6}\})?.*?==/gi)) {
        if (from.ch >= match.index && to.ch <= match.index + match[0].length) {
          doc.setSelection({line:from.line,ch:match.index},{line:from.line,ch:match.index + match[0].length}); return;
        }
      }
    }
    /** Toggle formatted writing and literal source without replacing the document.
     * @pre Valid mode. @post Selection, history and dirty state survive.
     * @throws {TypeError} Invalid mode. Related: notes.source Tool.
     */
    setMode(mode) {
      if (!['note', 'source'].includes(mode)) throw new TypeError('Choose note or source');
      this.#mode = mode;
      this.#editor.getWrapperElement().classList.toggle('notes-editor', mode === 'note');
      this.#paint(); this.#editor.refresh();
    }
    /** Replace a local image token with a measured native editor widget.
     * @param {number} line Source line. @param {object} range Marked image offsets and metadata.
     * @pre The host owns imageURL and file; the shared resolver stays within that source root.
     * @post Text/history remain unchanged; load/error remeasure only the live owned mark.
     * @return {void} Nothing; unsupported or unsafe URLs stay literal.
     * @throws {Error} DOM/editor failures reach the host. Cleanup runs before mode/file changes.
     */
    #decorateImage(line, range) {
      if (!this.#context.imageURL || /^[a-z][a-z\d+.-]*:|^\/\//i.test(range.image)) return null;
      const candidate = this.#context.linkedNote && /^\/images\/[^/]+$/.test(range.image)
        ? window.MarkdownPreview?.relativePath('note.txt',range.image.slice(1)) : null;
      const projectImage = candidate && /^images\/[^/]+$/.test(candidate) ? candidate : null;
      const path = projectImage || window.MarkdownPreview?.relativePath(this.#context.file,range.image);
      if (!path) return null;
      const key = JSON.stringify([line,range.from,range.to,range.image,range.label,range.title]);
      const retained = this.#images.get(key);
      if (retained) {
        retained.mark = this.#editor.markText({line,ch:range.from},{line,ch:range.to},{replacedWith:retained.widget,atomic:true});
        return retained.mark;
      }
      const widget = document.createElement('span'), image = document.createElement('img'), fallback = document.createElement('span');
      widget.className = 'note-image-widget';
      image.alt = range.label; image.referrerPolicy = 'no-referrer';
      if (range.title) image.title = range.title;
      fallback.className = 'note-image-unavailable'; fallback.hidden = true;
      fallback.textContent = 'Image unavailable: ' + (range.label ? range.label + ' (' + range.image + ')' : range.image);
      widget.append(image,fallback);
      const mark = this.#editor.markText({line,ch:range.from},{line,ch:range.to},{replacedWith:widget,atomic:true});
      const record = {widget,mark};
      /** Remeasure after image success or failure without repainting or changing source.
       * @param {Event} event Native image event. @pre Owned listener is active.
       * @post Missing images expose text; current editor geometry is invalidated.
       * @return {void} Nothing. @throws {Error} Native mark measurement failure.
       */
      const settled = event => {
        if (this.disposed || this.#mode !== 'note' || !record.mark.find()) return;
        image.hidden = event.type === 'error'; fallback.hidden = !image.hidden;
        record.mark.changed();
      };
      image.addEventListener('load',settled); image.addEventListener('error',settled);
      record.cleanup = () => { image.removeEventListener('load',settled); image.removeEventListener('error',settled); };
      this.#images.set(key,record);
      image.src = projectImage ? this.#context.projectImageURL(path) : this.#context.imageURL(path);
      return mark;
    }
    #clearLine(entry) {
      for (const mark of entry.marks) mark.clear();
      if (entry.className) this.#editor.removeLineClass(entry.classHandle, 'text', entry.className);
    }
    /** Remove only owned decorations.
     * @param {boolean} retainImages Reuse unchanged nodes during a formatted repaint.
     * @pre Attached. @post Native text is unchanged. @return {void} Nothing.
     * @throws {Error} Native editor failure. Used before repaint and disposal.
     */
    #clear(retainImages = false) {
      if (!retainImages) { for (const record of this.#images.values()) record.cleanup(); this.#images.clear(); }
      for (const entry of this.#lineState.values()) this.#clearLine(entry);
      this.#lineState.clear();
      for (const mark of this.#marks) mark.clear(); this.#marks = [];
      for (const [handle, name] of this.#lines) this.#editor.removeLineClass(handle, 'text', name);
      this.#lines = [];
      this.#inlineRanges.clear();
    }
    /** Style Markdown while keeping formatting syntax hidden on every line.
     * @param {void} none No arguments.
     * @pre Attached. @post Decorations reflect current text; no source edits.
     * @return {void} Nothing; live images survive repaint and removed images lose listeners.
     * @throws {Error} Native editor failure. Fences keep code literal.
     */
    #paint() {
      if (this.#rendering) return;
      this.#rendering = true;
      try { this.#editor.operation(() => {
        if (this.#mode !== 'note') { this.#clear(false); return; }
        const cm = this.#editor, doc = cm.getDoc(), seen = new Set();
        const canTrackHandles = typeof doc.getLineHandle === 'function';
        if (!canTrackHandles) this.#clear(true);
        else this.#inlineRanges.clear();
        let fence = null;
        for (let line = 0; line < cm.lineCount(); line++) {
          const text = cm.getLine(line), handle = canTrackHandles ? doc.getLineHandle(line) : null;
          const boundary = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
          let fenced = false;
          if (boundary && !fence) { fence = boundary[1]; fenced = true; }
          else if (fence) { fenced = true; if (boundary && boundary[1][0] === fence[0] && boundary[1].length >= fence.length && !boundary[2].trim()) fence = null; }
          if (handle) seen.add(handle);
          const previous = handle ? this.#lineState.get(handle) : null;
          if (previous && previous.text === text && previous.fenced === fenced) {
            if (previous.inlineRanges) this.#inlineRanges.set(line, previous.inlineRanges);
            continue;
          }
          if (previous) this.#clearLine(previous);
          if (fenced) {
            if (handle) this.#lineState.set(handle, { text, fenced: true, classHandle: null, className: '', marks: [], inlineRanges: null, sources: [] });
            continue;
          }
          const description = describeLine(text);
          const lineMarks = [];
          let classHandle = null;
          if (description.className) {
            classHandle = cm.addLineClass(line, 'text', description.className);
            if (!handle) this.#lines.push([classHandle, description.className]);
          }
          const inline = description.ranges.filter(range => range.contentFrom !== undefined);
          const inlineRanges = inline.length ? inline.sort((a,b) => (a.to - a.from) - (b.to - b.from)) : null;
          if (inlineRanges) this.#inlineRanges.set(line, inlineRanges);
          const sources = description.sources;
          for (const range of description.ranges) {
            if (range.className === 'note-image') {
              const mark = this.#decorateImage(line, range);
              if (mark) lineMarks.push(mark);
              continue;
            }
            let css;
            if (range.underlineColor) css = 'text-decoration-color:' + range.underlineColor;
            if (range.className === 'note-highlight') {
              css = '--note-highlight-color:' + (range.color || window.NoteAnnotations.palette[0].color);
            }
            lineMarks.push(cm.markText({line,ch:range.from}, {line,ch:range.to}, {
              replacedWith:range.href ? window.NoteSources.anchor(range.href,range.label,this.#context,sources.find(ref=>ref.href===range.href)) : undefined,
              className:range.className, title:range.title, css,
            }));
          }
          for (const [from, to] of description.markers) {
            lineMarks.push(cm.markText({line,ch:from}, {line,ch:to}, {className:'note-marker', collapsed:true, atomic:true, inclusiveLeft:false, inclusiveRight:false}));
          }
          if (handle) this.#lineState.set(handle, { text, fenced: false, classHandle, className: description.className, marks: lineMarks, inlineRanges, sources });
          else this.#marks.push(...lineMarks);
        }
        if (canTrackHandles) {
          for (const [handle, entry] of this.#lineState) {
            if (!seen.has(handle)) { this.#clearLine(entry); this.#lineState.delete(handle); }
          }
        }
      }); } finally {
        for (const [key,record] of this.#images) {
          if (!record.mark.find()) { record.cleanup(); this.#images.delete(key); }
        }
        this.#rendering = false;
      }
    }
    /** Detach before the host swaps documents. @pre Attached once.
     * @post No marks, event handlers or editor options leak to another file.
     * @throws {Error} Native editor failure. Related: TextWorkspace.destroy/openFile.
     */
    dispose() {
      this.disposed = true;
      this.#editor.off('paste', this.#paste);
      for (const mark of this.#pasteMarks) mark.clear(); this.#pasteMarks.clear();
      for (const dialog of this.#dialogs) { dialog.close(); dialog.remove(); } this.#dialogs.clear();
      this.#editor.off('change', this.#render); this.#editor.off('cursorActivity', this.#render);
      this.#editor.off('renderLine', this.#renderLine);
      this.#clear(); this.#editor.setOption('extraKeys', this.#oldKeys);
      this.#editor.getWrapperElement().classList.remove('notes-editor');
    }
  }
  window.NoteEditor = Object.freeze({ describeLine, toggleFormat });
  window.TextEditorViews.register('text', (editor, mode, context) => new NoteView(editor, mode, context));
  const {registry, icons} = window.EditorTools;
  icons.register('noteHighlight', 'M4 20h16 M6 14l8-10 6 5-8 10H6z M6 14l6 5');
  const inlineTools = [
    ['bold','Bold','bold','**','Ctrl/Cmd+B'], ['italic','Italic','italic','*','Ctrl/Cmd+I'],
    ['strike','Strikethrough','strike','~~'],
    ['code','Inline code','code','`'], ['quotation','Quotation marks','quote','“'],
  ];
  for (const [id,label,icon,delimiter,shortcut] of inlineTools) registry.contribute('notes.tools', {
    id:'notes.'+id,label,icon,shortcut,info:label+' — format selected text',
    content: { fileTypes: ['text'], notes: true, options: ['mode'] },
    /** Wrap or unwrap selected plain text as one native undo step.
     * @pre Active text session. @post Markdown is stored literally; CRLF survives.
     * @throws {Error} Session failure reaches host dispatcher.
     */
    execute:({session,writingView,options}) => {
      writingView?.selectInlineFormat();
      const selected = session.getSelection(), replacement = toggleFormat(selected,delimiter,session.selectionStartsLine(),options?.mode);
      if (replacement !== selected) session.replaceSelection(replacement);
    },
  });
  registry.contributeGroup('notes.tools', {id:'notes.headings',label:'Headings',icon:'mdHeading'});
  registry.contributeGroup('notes.tools', {id:'notes.lists',label:'Lists',icon:'mdBulletList'});
  /** Format complete note lines in a single edit, retaining their native delimiters.
   * @param {object} session Text capabilities. @param {string} prefix Requested block marker.
   * @param {boolean} numbered Whether to generate consecutive markers. @param {string} mode Operation.
   * @pre Editable note and valid mode. @post Exactly one line transformation is requested.
   * @returns {void} Nothing. @throws {Error} Session failure.
   */
  function formatBlock(session, prefix, numbered, mode) {
    let index = 0;
    session.transformLines(line => {
      const current = numbered ? (++index) + '. ' : prefix;
      const content = line.replace(/^\s*(?:#{1,6}\s+|>\s?|[-+*]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '');
      if (!current) return content;
      if (mode === 'remove' || (mode !== 'apply' && line.startsWith(current)))
        return line.startsWith(current) ? line.slice(current.length) : line;
      return current + content;
    });
  }
  window.EditorTools.registerContentAction({id:'notes.paragraph',label:'Paragraph',fileTypes:['text'],notes:true,options:['mode'],
    execute:({session,options})=>formatBlock(session,'',false,options?.mode),
  });
  for (const [id,label,icon,prefix,group] of [
    ['title','Title','mdHeading1','# ','notes.headings'], ['heading','Heading','mdHeading2','## ','notes.headings'],
    ['subheading','Subheading','mdHeading3','### ','notes.headings'], ['bullet','Bulleted list','mdBulletList','- ','notes.lists'],
    ['number','Numbered list','mdNumberedList','1. ','notes.lists'], ['task','Checklist','mdTaskList','- [ ] ','notes.lists'],
    ['quote','Block quote','blockQuote','> ',null],
  ]) registry.contribute('notes.tools', {
    id:'notes.'+id,label,icon,showText:!!group,
    content: { fileTypes: ['text'], notes: true, options: ['mode'] },
    /** Toggle block syntax on whole selected lines in a single native edit.
     * @pre Active text session. @post Newline style and undo history survive.
     * @throws {Error} Session failure reaches host dispatcher.
     */
    execute:({session,options}) => formatBlock(session,prefix,id === 'number',options?.mode),
  }, {group});
  registry.contribute('notes.tools', {
    id:'notes.source',label:'Raw Markdown',info:'Toggle raw Markdown source',icon:'code',
    state:({writingView}) => ({pressed:writingView?.mode === 'source'}),
    /** Toggle the editable presentation. @pre View attached by host.
     * @post Source and history unchanged. @throws {Error} View failure reaches host.
     */
    execute:({writingView}) => writingView.setMode(writingView.mode === 'source' ? 'note' : 'source'),
  });
})();
