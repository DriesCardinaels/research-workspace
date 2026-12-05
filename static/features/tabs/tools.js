/* Concrete feature contributions use only the public Tool interface. */
'use strict';
(() => {
  const { Tool, ToolInfo, TabCloseTool, icons, registry } = window.EditorTools;
  const focusableAction = 'button:not(:disabled):not([hidden], [hidden] *)';
  class WorkspaceFileTabs {
    #owner; #run; #activeKey; #count; #strip; #state; #tabMenu = null; #tabMenuOutside = null;

    /** Bind shared tab controls to a workspace without owning its buffers.
     * @pre Owner exposes the tab operations used by the registered actions.
     * @post Each workspace has an independent strip and menu. @throws {void} None.
     */
    constructor(owner, run) { this.#owner = owner; this.#run = run; }

    /** Render file tabs with the same controls and compact labels in each editor.
     * @pre Rows carry stable keys and workspace-relative file paths.
     * @post Order is preserved and the active tab is visible after activation.
     * @throws {Error} Invalid controls or DOM failure.
     */
    render(strip, rows, { activate, menu }) {
      const state = rows.map(row => ({ ...row, pinned: this.#owner.isTabPinned(row.key), dirty: !this.#owner.isTabSaved(row.key) }));
      const signature = JSON.stringify(state);
      if (this.#strip === strip && this.#state === signature) return;
      const activeKey = rows.find(row => row.selected)?.key;
      const reveal = activeKey !== this.#activeKey || rows.length !== this.#count;
      const scrollLeft = strip.scrollLeft;
      strip.replaceChildren(...state.map(({ key, file, selected, stale, pinned, dirty }) => {
        const target = this.#owner.getTabTarget(key);
        const group = document.createElement('div');
        group.className = 'ws-tab' + (selected ? ' on' : '') + (pinned ? ' pinned' : '');
        group.setAttribute('role', 'presentation');
        group.addEventListener('contextmenu', event => {
          event.preventDefault();
          this.#runForTarget(target, () => menu(key, event.clientX, event.clientY));
        });
        group.addEventListener('keydown', event => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          const box = group.getBoundingClientRect();
          this.#runForTarget(target, () => menu(key, box.left, box.bottom));
        });
        const tab = document.createElement('button');
        tab.type = 'button'; tab.className = 'ws-tab-name';
        tab.textContent = file.split('/').at(-1) + (stale ? ' ⚠' : dirty ? ' •' : '');
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(selected));
        tab.setAttribute('data-tooltip-delay', '1500');
        Tool.bind(tab, { id: 'workspace.open-tab', label: 'Open ' + file, showText: true,
          info: stale ? 'Changed on disk while you have unsaved edits' : file,
          execute: () => activate(key) });
        const control = document.createElement('button');
        control.type = 'button'; control.className = pinned ? 'ws-tab-pin' : 'ws-tab-close';
        if (pinned) control.setAttribute('aria-pressed', 'true');
        const icon = pinned ? 'pin' : 'close', label = (pinned ? 'Unpin ' : 'Close ') + file;
        control.innerHTML = icons.markup(icon);
        Tool.bind(control, { id: 'workspace.' + icon + '-tab', label, icon,
          execute: () => pinned ? this.#owner.setTabPinned(key, false) : this.#owner.closeTabs([key]) },
        { run: operation => this.#runForTarget(target, operation) });
        group.append(tab, control);
        return group;
      }));
      this.#strip = strip;
      this.#state = signature;
      this.#activeKey = activeKey;
      this.#count = rows.length;
      if (Number.isFinite(scrollLeft)) strip.scrollLeft = scrollLeft;
      if (reveal) {
        const active = strip.children[rows.findIndex(row => row.selected)];
        const bounds = active?.getBoundingClientRect?.();
        const viewport = strip.getBoundingClientRect?.();
        if (bounds && viewport && bounds.right > viewport.right) strip.scrollLeft += bounds.right - viewport.right;
        if (bounds && viewport && bounds.left < viewport.left) strip.scrollLeft -= viewport.left - bounds.left;
      }
    }

    /** Dismiss the current menu and remove its outside-click listener.
     * @pre None. @post The menu is detached. @throws {Error} DOM failure.
     */
    dismiss() {
      const menu = this.#tabMenu; this.#tabMenu = null;
      if (this.#tabMenuOutside) document.removeEventListener('pointerdown', this.#tabMenuOutside, true);
      this.#tabMenuOutside = null;
      if (!menu) return;
      if (menu.matches(':popover-open')) menu.hidePopover();
      menu.remove();
    }

    #runForTarget(target, operation, onClosed) {
      return this.#run(() => {
        if (!target || this.#owner.getTabTarget(target.key) !== target) return onClosed?.();
        return operation();
      });
    }

    /** Open the registered actions for the requested tab without activating it.
     * @param {string} key Tab key. @param {number} x,y Viewport anchor.
     * @pre The tab is open. @post Contributions receive the same target for this tab's lifetime.
     * Focus moves to the first visible, enabled action, or to the menu if there are none.
     * @returns {void}
     * @throws {Error} Target is closed or the browser could not open the menu.
     */
    show(key, x, y) {
      const target = this.#owner.getTabTarget(key);
      if (!target) throw new Error('Cannot open menu for a closed tab.');
      this.dismiss();
      // Own dismissal so a browser's context-menu/light-dismiss sequence cannot
      // remove a menu item between its pointerdown and click events.
      const menu = document.createElement('div');
      menu.className = 'ws-tab-menu';
      menu.setAttribute('popover', 'manual'); menu.setAttribute('role', 'menu');
      menu.setAttribute('tabindex', '-1');
      menu.setAttribute('aria-label', 'Tab actions for ' + target.file);
      const invoker = document.activeElement;
      const dismiss = () => { if (this.#tabMenu === menu) this.dismiss(); };
      const tools = registry.mount(['workspace.files', 'workspace.tabs'], {
        owner: this.#owner, target, dismiss,
        run: operation => this.#runForTarget(target, operation, dismiss),
      }, 'Tab actions', { menu: true });
      menu.append(tools.element);
      menu.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dismiss();
          invoker?.focus({ preventScroll: true });
          return;
        }
        if (e.key === 'Tab') { dismiss(); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const items = [...menu.querySelectorAll(focusableAction)];
        if (!items.length) return;
        const index = items.indexOf(document.activeElement);
        let next;
        if (e.key === 'ArrowDown') next = (index + 1) % items.length;
        else if (e.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1;
        else if (e.key === 'Home') next = 0;
        else next = items.length - 1;
        items[next].focus();
      });
      menu.addEventListener('toggle', () => {
        if (menu.matches(':popover-open')) return;
        if (this.#tabMenu === menu) this.dismiss(); else menu.remove();
      });
      this.#owner.root.append(menu); this.#tabMenu = menu; menu.showPopover();
      this.#tabMenuOutside = e => { if (!menu.contains(e.target)) this.dismiss(); };
      document.addEventListener('pointerdown', this.#tabMenuOutside, true);
      const box = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 8))}px`;
      menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 8))}px`;
      (menu.querySelector(focusableAction) || menu).focus();
    }

  }
  window.WorkspaceFileTabs = WorkspaceFileTabs;

  class CloseOtherTabsTool extends TabCloseTool {
    static label = 'Close Others'; static select = (owner, file) => owner.getOpenTabs().filter(f => f !== file);
  }
  class CloseRightTabsTool extends TabCloseTool {
    static label = 'Close to the Right'; static select = (owner, file) => owner.getOpenTabs().slice(owner.getOpenTabs().indexOf(file) + 1);
  }
  class CloseSavedTabsTool extends TabCloseTool {
    static label = 'Close Saved'; static select = owner => owner.getOpenTabs().filter(f => owner.isTabSaved(f));
  }
  class CloseUnpinnedTabsTool extends TabCloseTool {
    static label = 'Close Non-Pinned'; static select = owner => owner.getOpenTabs().filter(f => !owner.isTabPinned(f));
  }
  class CloseAllTabsTool extends TabCloseTool {
    static label = 'Close All'; static select = owner => owner.getOpenTabs(); static includePinned = true;
  }
  class PinTabTool extends Tool {
    static label = 'Pin tab';
    /** Create a pin toggle for the clicked tab, independent of active selection.
     * @param {object} context Owner, exact tab target and dismiss callback.
     * @pre Tab is open. @post Click dispatches through the owner error boundary.
     * @return {HTMLButtonElement} Menu item. @throws {Error} DOM creation failure.
     */
    create(context) {
      const button = document.createElement('button'); button.setAttribute('role', 'menuitem');
      Tool.bind(button, this, context);
      return button;
    }
    /** Toggle the requested tab pin. @param {object} context Public tab owner.
     * @pre Tab exists. @post Pin state toggles. @return {*} Owner result.
     * @throws {Error} Owner failure.
     */
    execute({ owner, target, dismiss }) {
      dismiss();
      return owner.setTabPinned(target.key, !owner.isTabPinned(target.key));
    }
    /** Reflect the clicked tab's current pin state.
     * @param {HTMLButtonElement} button Menu item. @param {object} context Public owner and target.
     * @pre Tab is open. @post Correct Pin/Unpin label is shown.
     * @return {void} Nothing. @throws {Error} Owner state failure.
     */
    update(button, { owner, target }) {
      button.textContent = owner.isTabPinned(target.key) ? 'Unpin' : 'Pin';
      ToolInfo.apply(button, { label: button.textContent });
    }
  }
  for (const Type of [TabCloseTool, CloseOtherTabsTool, CloseRightTabsTool, CloseSavedTabsTool, CloseUnpinnedTabsTool, CloseAllTabsTool, PinTabTool])
    registry.register('workspace.tabs', Type);
})();
