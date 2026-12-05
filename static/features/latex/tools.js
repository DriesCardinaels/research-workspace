/* Concrete feature contributions use only the public Tool interface. */
'use strict';
(() => {
  const { Tool, ToolInfo, icons, registry, sourceCommands } = window.EditorTools;
  const BASELINE_HINT = 'Available after compilation links a source review baseline.';
  const IS_MAC = /Mac|iPhone|iPad/.test(typeof navigator === 'undefined' ? '' : navigator.platform || '');
  const keyHint = key => IS_MAC ? '⌘' + key.replace('Alt-', '⌥') : 'Ctrl+' + key.replace('Alt-', 'Alt+');
  let compileMenuId = 0;

  /** Create a control used within the LaTeX toolbar contributions.
   * @param {string} tag HTML element name. @param {object} attrs Attributes or handlers.
   * @param {...Node} children Detached child nodes. @pre The document is available.
   * @post A detached element owns its children and any declared Tool binding.
   * @returns {HTMLElement} Created element. @throws {Error} DOM or binding failure.
   */
  function h(tag, attrs, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (name === 'class') element.className = value;
      else if (name === 'text') element.textContent = value;
      else if (name === 'hidden') element.hidden = value;
      else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
      else if (name !== 'tool') element.setAttribute(name, value);
    }
    element.append(...children.flat());
    if (attrs?.tool) Tool.bind(element, attrs.tool);
    if (attrs?.popovertarget) Tool.popover(element, attrs.popovertarget, attrs['aria-label']);
    return element;
  }

  class CompileTool extends Tool {
    static id = 'workspace.compile';
    static label = 'Recompile';
    #update;
    #cleanup;
    /** Build the compile action's native overflow menu.
     * @param {object} context Workspace owner.
     * @pre The workspace provides build actions and the current file target.
     * @post One joined control and its keyboard-accessible top-layer menu are created.
     * @return {HTMLElement} Compile controls retained across PDF reloads.
     * @throws {Error} DOM initialization failure; workspace mounting handles it.
     */
    create({ owner }) {
      const id = `ws-compile-options-${++compileMenuId}`;
      const icon = h('span', { class: 'ws-recompile-icon', 'aria-hidden': 'true' });
      icon.innerHTML = icons.markup('refresh');
      const label = h('span', { text: 'Recompile' });
      const primary = h('button', { type: 'button', class: 'ws-recompile',
        title: 'Save all files and recompile (⌘/Ctrl+Enter)' }, icon, label);
      Tool.bind(primary, this, { owner });
      const active = h('button', { type: 'button', text: 'Compile file preview',
        tool: { id: 'workspace.compile-active', label: 'Compile file preview', showText: true,
          execute: () => registry.execute('workspace.files', 'latex.compile-tab', {
            owner, target: owner.getTabTarget(owner.file),
            dismiss: () => menu.hidePopover(), run: command => owner.runWorkspaceAction(command),
          }) }});
      // A native popover enters the top layer, escaping the horizontally scrolling header.
      // Its native invoker handles keyboard activation, Escape, outside clicks and focus return.
      const menu = h('div', { id, class: 'ws-compile-options', popover: 'auto' }, active);
      const chevron = h('span', { class: 'ws-compile-chevron', 'aria-hidden': 'true' });
      chevron.innerHTML = icons.markup('chevronDown');
      const arrow = h('button', { type: 'button', class: 'ws-recompile ws-compile-arrow',
        title: 'More compile options', 'aria-label': 'More compile options', 'aria-expanded': 'false',
        'aria-controls': id, popovertarget: id }, chevron);
      const position = () => {
        if (!menu.matches(':popover-open')) return;
        const anchor = controls.getBoundingClientRect();
        menu.style.width = `${Math.min(anchor.width, window.innerWidth - 16)}px`;
        const bounds = menu.getBoundingClientRect();
        menu.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - bounds.width - 8))}px`;
        menu.style.top = `${Math.max(8, Math.min(anchor.bottom - 1, window.innerHeight - bounds.height - 8))}px`;
      };
      const stopPositioning = () => {
        window.removeEventListener('resize', position);
        document.removeEventListener('scroll', position, true);
      };
      menu.addEventListener('beforetoggle', (e) => {
        arrow.setAttribute('aria-expanded', String(e.newState === 'open'));
        controls.setAttribute('data-open', String(e.newState === 'open'));
        if (e.newState === 'closed') stopPositioning();
      });
      menu.addEventListener('toggle', () => {
        if (!menu.matches(':popover-open')) return;
        position();
        window.addEventListener('resize', position);
        document.addEventListener('scroll', position, true);
        if (arrow.matches(':focus-visible')) active.focus();
      });
      const controls = h('div', { class: 'ws-compile-controls' }, primary, arrow, menu);
      this.#update = ({ owner, view }) => {
        const busy = !this.enabled({ owner });
        const sourceOnly = !owner.reviewAvailable();
        primary.disabled = busy;
        primary.setAttribute('aria-busy', String(busy));
        primary.classList.toggle('running', busy);
        label.textContent = busy ? 'Recompiling…' : 'Recompile';
        arrow.disabled = busy || sourceOnly;
        active.disabled = arrow.disabled || owner.entire || !owner.getTabTarget(owner.file)?.capabilities.compile;
        active.title = owner.file ? `Build ${owner.file} as a standalone document` : 'Open a .tex file first';
        if ((view === 'source' || arrow.disabled) && menu.matches(':popover-open')) menu.hidePopover();
      };
      this.#cleanup = () => {
        if (menu.matches(':popover-open')) menu.hidePopover();
        stopPositioning();
        for (const control of [primary, arrow, active]) Tool.unbind(control);
      };
      return controls;
    }

    /** Check build admission for the primary button and keyboard command.
     * @param {object} context Workspace owner. @pre Owner exposes its build state.
     * @post State is unchanged. @returns {boolean} Whether a build can begin. @throws {void} None.
     */
    enabled({ owner }) { return !owner.buildTarget; }

    /** Invoke the workspace's existing build workflow.
     * @param {object} context Workspace owner. @pre The build action is enabled.
     * @post The workspace saves and builds. @returns {Promise<void>} Build completion. @throws {Error} Build failure.
     */
    execute({ owner }) { return owner.compile(); }

    /** Refresh the mounted split button. @param {HTMLElement} _control The split button.
     * @param {object} context Workspace owner. @pre create() has run.
     * @post Disabled and running state match the active build. @returns {void} Nothing. @throws {Error} DOM failure.
     */
    update(_control, context) { this.#update(context); }

    /** Close the popup and release positioning listeners and child bindings.
     * @pre The control was created. @post No popup listeners remain on the window or document.
     * @returns {void} Nothing. @throws {Error} DOM failure.
     */
    dispose() { this.#cleanup(); }
  }

  class CompileTabTool extends Tool {
    static id = 'latex.compile-tab';
    static label = 'Compile LaTeX';

    /** Create a menu item bound to this command. @param {object} context Tab action context.
     * @pre Context comes from the tab host. @post The item dispatches through the host.
     * @returns {HTMLButtonElement} Menu item. @throws {Error} DOM creation failure.
     */
    create(context) {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('role', 'menuitem');
      Tool.bind(button, this, context);
      return button;
    }

    /** Check whether the tab and its host support the build.
     * @param {object} context Tab action context. @pre Context is initialized.
     * @post Workspace state is unchanged. @returns {boolean} Whether the command applies.
     * @throws {void} None.
     */
    available({ owner, target }) {
      return !!target?.capabilities.compile && typeof owner.compileTab === 'function';
    }

    /** Check whether a tab build can start now. @param {object} context Tab action context.
     * @pre Context is initialized. @post Workspace state is unchanged.
     * @returns {boolean} Whether the host is ready to build. @throws {void} None.
     */
    enabled(context) { return this.available(context) && !context.owner.buildTarget; }

    /** Label the output and reflect build availability. @param {HTMLButtonElement} button Menu item.
     * @param {object} context Tab action context. @pre Item comes from create().
     * @post Visible and accessible labels describe the same build.
     * @returns {void} Nothing. @throws {Error} DOM update failure.
     */
    update(button, context) {
      const label = context.target?.scope === 'standalone' ? 'Compile document' : 'Compile file preview';
      button.textContent = label;
      button.disabled = !this.enabled(context);
      ToolInfo.apply(button, { label });
    }

    /** Dispatch the selected tab build. @param {object} context Tab action context.
     * @pre The host confirmed the target is current and the command is enabled.
     * @post The menu closes and the workspace handles save and build results.
     * @returns {Promise<void>} Build completion. @throws {Error} Dispatch failure.
     */
    execute({ owner, target, dismiss }) { dismiss(); return owner.compileTab(target); }
  }
  class ReviewTool extends Tool {
    /** Create a toggle using the current review owner.
     * @param {object} context Workspace owner. @pre Review operations are available.
     * @post One detached toggle is bound. @returns {HTMLButtonElement} Toggle. @throws {Error} DOM failure.
     */
    create({ owner }) {
      const button = h('button', { type: 'button', class: 'ws-toggle', text: this.constructor.label });
      Tool.bind(button, this, { owner });
      return button;
    }

    /** Require a linked review baseline.
     * @param {object} context Workspace owner. @pre Review availability is exposed.
     * @post State is unchanged. @returns {boolean} Whether review is enabled. @throws {void} None.
     */
    enabled({ owner }) { return owner.reviewAvailable(); }

    /** Apply the current pressed and disabled state to the toggle.
     * @param {HTMLButtonElement} button Mounted toggle. @param {object} context Workspace owner.
     * @pre Owner reports review state. @post Presentation agrees with available operations.
     * @returns {void} Nothing. @throws {Error} DOM failure.
     */
    update(button, { owner }) {
      const pressed = owner[this.constructor.state];
      button.disabled = !this.enabled({ owner });
      button.classList.toggle('on', pressed);
      button.setAttribute('aria-pressed', String(pressed));
      button.setAttribute('title', button.disabled ? BASELINE_HINT : this.constructor.info);
    }
  }

  class CommentsTool extends ReviewTool {
    static id = 'workspace.toggle-comments';
    static label = 'Comments';
    static state = 'reviewOpen';
    static info = 'Show or hide comments and changes';
    /** Reflect comment and citation counts alongside the review toggle.
     * @param {HTMLButtonElement} button Mounted toggle. @param {object} context Workspace owner.
     * @pre Workspace status is loaded. @post Label and hint reflect active review and citation state.
     * @returns {void} Nothing. @throws {Error} DOM or status failure.
     */
    update(button, context) {
      super.update(button, context);
      const { owner } = context;
      button.textContent = `Comments · ${owner.visibleNotes(false).length}`;
      const count = owner.citeProblems().length;
      if (count) {
        button.append(h('span', { class: 'ws-review-warn', text: ` ⚠ ${count}` }));
        if (!button.disabled) button.setAttribute('title', `${CommentsTool.info}. ${count} citation problem(s): empty \\cite{} or keys not in ${owner.bibName()}.`);
      }
    }
    /** Toggle the workspace review panel. @param {object} context Workspace owner.
     * @pre Review is enabled. @post Layout and persisted visibility are updated.
     * @returns {void} Nothing. @throws {Error} Layout failure.
     */
    execute({ owner }) { owner.toggleReviewPanel(); }
  }

  class ChangesTool extends ReviewTool {
    static id = 'workspace.toggle-changes';
    static label = 'Changes';
    static state = 'showChanges';
    static info = 'Show or hide the change marks in the source and on the PDF (the Changes list stays)';
    /** Toggle change marks. @param {object} context Workspace owner.
     * @pre Review is enabled. @post Source and PDF marks reflect the persisted preference.
     * @returns {*} Mark refresh. @throws {Error} Rendering failure.
     */
    execute({ owner }) { return owner.toggleChangeMarks(); }
  }

  class FormatTool extends Tool {
    static label = 'Source formatting';
    #refresh;
    #cleanup;
    /** Limit formatting to LaTeX source. @param {object} context Workspace owner.
     * @pre Owner reports its active file type. @post State is unchanged.
     * @returns {boolean} Whether formatting applies. @throws {void} None.
     */
    available({ owner }) { return owner.isLatexSource(); }
    /** Render registered source commands with responsive overflow.
     * @param {object} context Source command host.
     * @pre Source command registry is populated before mounting.
     * @post Buttons, overflow menu and resize observer are mounted; commands use runToolbarCommand.
     * @return {HTMLElement} Formatting toolbar wrapper.
     * @throws {Error} Registry or DOM initialization failure; workspace mounting handles it.
     */
    create({ owner }) {
      const button = (kind, label, hint, tool = null) => {
        const b = h('button', { type: 'button', class: 'ws-fmt', title: hint ? `${label} (${hint})` : label, 'aria-label': label,
          onpointerdown: (e) => e.preventDefault(), tool });
        b.innerHTML = kind;
        return b;
      };
      const tools = [], items = [];
      let group = null;
      const add = (icon, name, label, hint, id, grp) => {
        if (group && grp !== group) items.push(h('span', { class: 'ws-fmt-sep', 'aria-hidden': 'true' }));
        group = grp;
        const el = button(icon, label, hint);
        sourceCommands.bind(id, el, owner);
        tools.push({ icon, name, hint, id, el });
        items.push(el);
      };
      for (const command of sourceCommands.list()) {
        add(command.icon, command.name, command.label, command.key && keyHint(command.key),
          command.id, command.group);
      }
      const bar = h('div', { class: 'ws-format', role: 'toolbar', 'aria-label': 'Format the selected text' }, items);
      // Buttons that do not fit move into the "more" menu, with their names and shortcuts.
      const menu = h('div', { class: 'ws-fmt-menu', role: 'menu', hidden: true });
      const more = button(icons.markup('more'), 'More formatting', '', { id: 'workspace.more-formatting', label: 'More formatting', showText: true, execute: () => {
        menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden));
      } });
      more.classList.add('ws-fmt-more'); more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false');
      const closeMenu = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
      const onOutside = (e) => { if (!wrap.contains(e.target)) closeMenu(); };
      document.addEventListener?.('pointerdown', onOutside);
      menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeMenu(); owner.focusSource(); } });
      const box = h('div', { class: 'ws-format-box' }, bar, more, menu);
      const wrap = h('div', { class: 'ws-format-wrap' }, box);
      // The wrap takes the bar's leftover width; show as many buttons as fit in it.
      const width = (el) => { const cs = getComputedStyle(el); return el.offsetWidth + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight); };
      let fitted = -1;
      const fit = () => {
        const available = wrap.parentElement?.parentElement?.clientWidth || wrap.clientWidth;
        if (!wrap.isConnected || !available || available === fitted) return;
        fitted = available;
        for (const el of items) el.hidden = false;
        more.hidden = false;
        const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
        const cs = getComputedStyle(box);
        const avail = wrap.clientWidth - (box.offsetWidth - box.clientWidth) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const sizes = items.map((el) => width(el) + gap);
        const total = sizes.reduce((x, y) => x + y, 0) - gap;
        const hidden = [];
        if (total <= avail) more.hidden = true;
        else {
          let used = total + width(more);
          for (let i = items.length - 1; i >= 0 && used > avail; i--) {
            items[i].hidden = true; used -= sizes[i];
            const t = tools.find((x) => x.el === items[i]);
            if (t) hidden.unshift(t);
          }
          for (let i = items.length - 1; i >= 0 && (items[i].hidden || items[i].classList.contains('ws-fmt-sep')); i--) items[i].hidden = true;
        }
        if (more.hidden) closeMenu();
        for (const item of menu.children) Tool.unbind(item);
        menu.replaceChildren(...hidden.map((t) => {
          const b = h('button', { type: 'button', role: 'menuitem', class: 'ws-fmt-item', onpointerdown: (e) => e.preventDefault() });
          sourceCommands.bind(t.id, b, owner, closeMenu);
          b.innerHTML = t.icon;
          b.append(h('span', { text: t.name }), h('kbd', { text: t.hint || '' }));
          return b;
        }));
      };
      const observer = new ResizeObserver(fit);
      observer.observe(wrap);
      let observedToolbar;
      this.#refresh = () => {
        const toolbar = wrap.parentElement?.parentElement;
        if (toolbar && toolbar !== observedToolbar) {
          observedToolbar = toolbar;
          observer.observe(toolbar);
        }
        if (wrap.parentElement?.hidden) { fitted = -1; closeMenu(); }
        else fit();
      };
      this.#cleanup = () => {
        observer.disconnect();
        document.removeEventListener?.('pointerdown', onOutside);
        for (const item of [...tools.map(tool => tool.el), more, ...menu.children]) Tool.unbind(item);
      };
      return wrap;
    }

    /** Keep overflow fitted to the mounted toolbar and dismiss it when hidden.
     * @pre create() has run. @post Current layout owns overflow visibility.
     * @returns {void} Nothing. @throws {Error} DOM measurement failure.
     */
    update() { this.#refresh(); }

    /** Release the observer and formatting bindings when the toolbar unmounts.
     * @pre create() has run. @post No formatting observer or outside listener remains.
     * @returns {void} Nothing. @throws {void} None.
     */
    dispose() { this.#cleanup(); }
  }

  class SourceCommentTool extends Tool {
    static id = 'workspace.comment-selection';
    static label = 'Comment on selected text';
    static info = `Comment on the selected text (${keyHint('Alt-M')})`;

    /** Create the source comment button. @param {object} context Workspace owner.
     * @pre Source workspace is available. @post A detached button is bound.
     * @returns {HTMLButtonElement} Comment action. @throws {Error} DOM failure.
     */
    create({ owner }) {
      const button = h('button', { type: 'button', class: 'ws-tool ws-comment-btn' });
      button.innerHTML = icons.markup('comment');
      button.append(h('span', { class: 'ws-comment-label', text: 'Comment' }));
      Tool.bind(button, this, { owner });
      return button;
    }
    /** Require a review baseline for source comments. @param {object} context Workspace owner.
     * @pre Workspace is initialized. @post State is unchanged.
     * @returns {boolean} Whether commenting is enabled. @throws {void} None.
     */
    enabled({ owner }) { return owner.reviewAvailable(); }
    /** Keep presentation in sync with shortcut admission. @param {HTMLButtonElement} button Mounted action.
     * @param {object} context Workspace owner. @pre create() has run.
     * @post Control reflects current availability. @returns {void} Nothing. @throws {Error} DOM failure.
     */
    update(button, context) {
      button.disabled = !this.enabled(context);
      button.setAttribute('title', button.disabled ? BASELINE_HINT : SourceCommentTool.info);
    }
    /** Open a comment on the selection. @param {object} context Workspace owner.
     * @pre Review is enabled. @post The workspace handles the current editor selection.
     * @returns {*} Comment operation. @throws {Error} Workspace action failure.
     */
    execute({ owner }) { return owner.runWorkspaceAction(() => owner.commentFromSource()); }
  }

  class ReferencesTool extends Tool {
    static id = 'workspace.references';
    static label = 'Reference check';
    static info = 'Check a linked bibliography entry against OpenAlex';

    /** Create the active bibliography action. @param {object} context Workspace owner.
     * @pre A workspace is mounted. @post A detached button is bound.
     * @returns {HTMLButtonElement} Reference action. @throws {Error} DOM failure.
     */
    create({ owner }) {
      const button = h('button', { type: 'button', class: 'ws-tool ws-references' });
      button.innerHTML = icons.markup('citation');
      button.append(h('span', { class: 'ws-references-label', text: ReferencesTool.label }));
      Tool.bind(button, this, { owner });
      return button;
    }
    /** Scope checks to bibliography editing. @param {object} context Workspace owner.
     * @pre Owner reports its active file type. @post State is unchanged.
     * @returns {boolean} Whether checks apply. @throws {void} None.
     */
    available({ owner }) { return owner.isBibliographySource(); }
    /** Open reference checks for the active bibliography. @param {object} context Workspace owner.
     * @pre A bibliography is active. @post Workspace opens the reference checker.
     * @returns {*} Reference action. @throws {Error} Workspace action failure.
     */
    execute({ owner }) { return owner.checkReferences(); }
  }
  registry.register('workspace.actions', CommentsTool).register('workspace.actions', ChangesTool)
    .register('workspace.files', CompileTabTool)
    .register('workspace.build', CompileTool, { views:['both','pdf'] })
    .register('workspace.source', FormatTool, { views:['source','both'] })
    .register('workspace.source', SourceCommentTool, { views:['source','both'] })
    .register('workspace.source', ReferencesTool, { views:['source','both'] });
})();
