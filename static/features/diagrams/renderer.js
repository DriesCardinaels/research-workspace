/* Runs in a sandboxed document with an opaque origin and a restrictive CSP. */
'use strict';
(() => {
  const canvas = document.getElementById('diagram');
  const status = document.getElementById('diagram-status');
  const parentOrigin = new URL(window.location.href).origin;
  const engine = window.mermaid;
  if (!engine || !window.DOMPurify) {
    status.textContent = 'The diagram renderer could not load.';
    return;
  }
  engine.initialize({startOnLoad: false});
  let latest, rendering = false, revision = 0;

  /** Normalize SVG links for native activation in a separate tab.
   * @param {SVGElement} svg Sanitized diagram. @pre SVG has not entered the DOM.
   * @post Only HTTP(S) link targets remain. @return {void} Nothing. @throws {void} None.
   */
  function prepareLinks(svg) {
    for (const link of svg.querySelectorAll('a')) {
      const address = link.getAttribute('href') || link.getAttribute('xlink:href') || '';
      link.removeAttribute('href');
      link.removeAttribute('xlink:href');
      let url;
      try { url = new URL(address); } catch { continue; }
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
      link.setAttribute('href', url.href);
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }

  /** Restore numeric entities that Mermaid has escaped twice in SVG text.
   * @param {SVGElement} svg Sanitized diagram. @pre SVG has not entered the DOM.
   * @post Labels contain literal text. @return {void} Nothing. @throws {void} None.
   */
  function restoreLabelText(svg) {
    const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (!text.parentElement?.closest('text')) continue;
      text.data = text.data.replace(/&#([0-9]{1,7});/g, (entity, digits) => {
        const value = Number(digits);
        return value > 0 && value <= 0x10FFFF ? String.fromCodePoint(value) : entity;
      });
    }
  }

  /** Render queued source serially and keep the last valid preview on a parse error.
   * @pre Messages have validated origins and fields. @post Only the current revision may publish.
   * @return {Promise<void>} Completion. @throws {void} Render failures appear as text.
   */
  async function draw() {
    if (rendering) return;
    rendering = true;
    try {
      while (latest) {
        const {source, background} = latest;
        const run = ++revision;
        latest = null;
        const id = 'workbench-diagram-' + run;
        const scratch = document.createElement('div');
        scratch.className = 'diagram-render-measure';
        try {
          const code = source.replace(/^[ \t]*%%[^\S\n][^\r\n]*$/gm, '').trim();
          if (!code) {
            document.body.dataset.background = background;
            canvas.replaceChildren();
            status.textContent = 'Write Mermaid source to preview a diagram.';
            continue;
          }
          if (code.length > 50000) throw new Error('The diagram exceeds the 50,000 character preview limit.');
          engine.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true,
            htmlLabels: false,
            flowchart: {htmlLabels: false},
            theme: background === 'black' ? 'dark' : 'neutral',
            secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'suppressErrorRendering', 'htmlLabels', 'theme'],
          });
          // The bundled release has a known nonterminating Gantt layout for some inputs.
          if (engine.detectType(code) === 'gantt') throw new Error('Gantt preview is unavailable with this Mermaid version.');
          const {svg} = await engine.render(id, code, canvas.appendChild(scratch));
          if (latest) continue;
          const clean = window.DOMPurify.sanitize(svg, {
            USE_PROFILES: {svg: true, svgFilters: true}, ADD_TAGS: ['style'], RETURN_DOM_FRAGMENT: true,
          }).querySelector('svg');
          if (!clean) throw new Error('Mermaid returned no diagram.');
          restoreLabelText(clean);
          prepareLinks(clean);
          document.body.dataset.background = background;
          canvas.replaceChildren(clean);
          status.textContent = '';
        } catch (error) {
          if (!latest) status.textContent = (error.message || String(error)).slice(0, 500);
        } finally {
          scratch.remove();
        }
      }
    } finally {
      rendering = false;
    }
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window.parent || event.origin !== parentOrigin || data?.type !== 'render-diagram') return;
    if (typeof data.source !== 'string' || !['paper', 'white', 'black'].includes(data.background)) return;
    latest = data;
    void draw();
  });
})();
