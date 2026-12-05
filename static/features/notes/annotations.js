/* Plain-text note extensions. All values are data; HTML is never interpreted. */
'use strict';
(() => {
  const palette = Object.freeze([
    ['Yellow','#f9e2af'], ['Peach','#fab387'], ['Pink','#f5c2e7'],
    ['Lavender','#cba6f7'], ['Blue','#89b4fa'], ['Sky','#89dceb'],
    ['Mint','#94e2d5'], ['Green','#a6e3a1'],
  ].map(([label,color]) => Object.freeze({label,color})));
  /** Apply or recolor a selection, retaining native line separators.
   * @pre Hex RGB color. @post Returns text with per-line highlight metadata.
   * @throws {TypeError} Invalid color. Related: note style parser and color picker.
   */
  function highlight(text, color) {
    if (!/^#[a-f\d]{6}$/i.test(color)) throw new TypeError('Choose a valid highlight color');
    return text.split(/(\r\n|\n)/).map(line => {
      if (!line || /^\r?\n$/.test(line)) return line;
      const existing = line.match(/^==(?:\{#[a-f\d]{6}\})?(.*?)==$/i);
      return '=={' + color.toLowerCase() + '}' + (existing ? existing[1] : line) + '==';
    }).join('');
  }

  /** Apply, toggle or remove highlighted text in both note authoring surfaces.
   * @param {string} text Exact selection. @param {string} color RGB or palette name.
   * @param {string} mode Apply, remove or toggle. @pre Selection includes any hidden delimiters.
   * @post Source is unchanged. @returns {string} Replacement. @throws {TypeError} Invalid color.
   */
  function formatHighlight(text, color, mode) {
    color = normalizeColor(color);
    const source = text || 'text';
    const highlighted = source.split(/\r?\n/).filter(Boolean).every(line => /^==(?:\{#[a-f\d]{6}\})?.*==$/i.test(line));
    return mode === 'remove' || (mode === 'toggle' && highlighted)
      ? source.replace(/^==(?:\{#[a-f\d]{6}\})?(.*?)==$/gim,'$1') : highlight(source,color);
  }

  /** Resolve a note color. @param {string} color RGB or palette name. @pre None.
   * @post Palette is unchanged. @returns {string} Hex RGB. @throws {TypeError} Invalid color.
   */
  function normalizeColor(color) {
    if (typeof color !== 'string') throw new TypeError('Choose a pastel name or #RRGGBB.');
    color = palette.find(item => item.label.toLowerCase() === color.toLowerCase())?.color || color;
    if (!/^#[a-f\d]{6}$/i.test(color)) throw new TypeError('Choose a pastel name or #RRGGBB.');
    return color.toLowerCase();
  }
  /** Attach a safely encoded comment to selected text.
   * @pre Nonempty selection and comment. @post Annotation survives ordinary text saves.
   * @throws {Error} Empty selection/comment. Related: comments() and note decorations.
   */
  function annotate(text, comment) {
    if (!text.trim()) throw new Error('Select text before adding a comment');
    if (typeof comment !== 'string' || !comment.trim()) throw new Error('Enter a comment');
    return text.split(/(\r\n|\n)/).map(line => !line || /^\r?\n$/.test(line) ? line : '<!--note-comment:' + encodeURIComponent(comment.trim()) + '-->' + line + '<!--/note-comment-->').join('');
  }

  /** Attach a source link inline or in a comment on the selected passage.
   * @param {string} text Selected passage. @param {string} link Authorized source link.
   * @param {string} comment Optional annotation. @pre A source page was resolved.
   * @post Source is untouched. @returns {string} Replacement. @throws {Error} Missing passage, link or invalid comment.
   */
  function attachSource(text, link, comment = '') {
    if (!text.trim() || !link) throw new Error('Select a quote and provide an active PDF document and physical page.');
    if (typeof comment !== 'string') throw new Error('Comment must be text.');
    return comment.trim() ? annotate(text, comment.trim() + '\n' + link) : text + ' ' + link;
  }

  /** Replace a verified note annotation, or remove its metadata.
   * @param {string} text Original passage. @param {string|null} comment New comment or null to remove.
   * @pre Host verified the annotation. @post Source is untouched.
   * @returns {string} Replacement. @throws {Error} Invalid comment.
   */
  function replaceComment(text, comment) { return comment === null ? text : annotate(text, comment); }
  /** Iterate source lines outside fenced blocks, with native offsets.
   * @param {string} text Note source. @pre None. @post Source stays unchanged.
   * @returns {Iterable} Line and UTF-16 offset pairs. @throws {void} None.
   */
  function* visibleLines(text) {
    let offset = 0, fence = null;
    for (const line of text.split(/(?<=\n)/)) {
      const boundary = line.match(/^ {0,3}(`{3,}|~{3,})(.*?)(?:\r?\n)?$/);
      if (boundary && !fence) fence = boundary[1];
      else if (fence) { if (boundary && boundary[1][0] === fence[0] && boundary[1].length >= fence.length && !boundary[2].trim()) fence = null; }
      else yield [line, offset];
      offset += line.length;
    }
  }

  /** Read comment ranges without evaluating markup; ignore fenced/inline code.
   * @pre Plain document text. @post Returns UTF-16 ranges for verified session edits.
   * @throws {void} None; malformed metadata stays literal. Related: TextSession.replaceTextRange.
   */
  function comments(text) {
    const result = [];
    for (const [line, offset] of visibleLines(text)) {
      const code = [...line.matchAll(/(`+)([^`]*?)\1/g)];
      for (const match of line.matchAll(/<!--note-comment:([^>]*?)-->(.*?)<!--\/note-comment-->/g)) {
        if (code.some(span => match.index >= span.index && match.index < span.index + span[0].length)) continue;
        try { result.push({start:offset + match.index,end:offset + match.index + match[0].length,raw:match[0],text:match[2],comment:decodeURIComponent(match[1])}); } catch { /* Keep malformed comments literal. */ }
      }
    }
    return result;
  }
  window.NoteAnnotations = Object.freeze({palette,highlight,formatHighlight,normalizeColor,annotate,attachSource,replaceComment,visibleLines,comments});
})();
