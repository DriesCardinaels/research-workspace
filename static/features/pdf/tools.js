/* Concrete feature contributions use only the public Tool interface. */
'use strict';
(() => {
  const { Tool, ToolInfo, ControlTool, icons, registry } = window.EditorTools;
  class PdfNavigationTool extends ControlTool { static label = 'PDF page and zoom'; static control = 'navigation'; }

  /** Recognize a printable PDF key across layouts that use Shift to type it.
   * @param {string} key Portable key name. @pre Key has no modifiers.
   * @post No global keyboard state changes. @returns {string[]} Binding alternatives. @throws {void} None.
   */
  function printableShortcut(key) { return [key, 'Shift+' + key]; }

  class PdfMarkTool extends Tool {
    static shortcutRepeat = true;
    /** Build one annotation command.
     * @param {object} context Annotator public interface.
     * @pre Owner implements getToolbarState, runToolbarCommand and setTool.
     * @post A labeled control is created; activation is handled at the owner event boundary.
     * @return {HTMLButtonElement} Annotation command.
     * @throws {Error} State access or control creation failure.
     */
    create({ owner }) {
      const { id, label, shortcut, hint } = this.constructor;
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'pdfa-btn' + (owner.getToolbarState().tool === id ? ' on' : '');
      button.textContent = label; button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(owner.getToolbarState().tool === id)); button.title = `${hint} (${shortcut[0]})`;
      Tool.bind(button, this, { owner }); return button;
    }
    /** Select this annotation mode. @param {object} context Public annotator.
     * @pre Editable PDF. @post Active mode updates. @return {*} Selection result.
     * @throws {Error} Owner operation failure.
     */
    execute({ owner }) { return owner.setTool(this.constructor.id); }
    /** Respect archived previews.
     * @param {object} context Annotator public interface.
     * @pre Owner implements getToolbarState().
     * @post State is unchanged.
     * @return {boolean} Whether annotations are editable.
     * @throws {Error} State access failure.
     */
    available({ owner }) { return !owner.getToolbarState().readOnly; }
  }
  class SelectTool extends PdfMarkTool { static id='select'; static label='Select'; static shortcut=printableShortcut('V'); static hint='Select text'; }
  class HighlightTool extends PdfMarkTool { static id='highlight'; static label='Highlight'; static shortcut=printableShortcut('H'); static hint='Highlight selected text'; }
  class StrikeTool extends PdfMarkTool { static id='strikethrough'; static label='Remove text'; static shortcut=printableShortcut('R'); static hint='Mark selected text for removal'; }
  class ReplaceTool extends PdfMarkTool { static id='replace'; static label='Replace text'; static shortcut=printableShortcut('T'); static hint='Suggest replacement text'; }
  class PenTool extends PdfMarkTool { static id='pen'; static label='Pen'; static shortcut=printableShortcut('P'); static hint='Free-form drawing'; }
  class EraseTool extends PdfMarkTool { static id='eraser'; static label='Eraser'; static shortcut=printableShortcut('E'); static hint='Remove a mark'; }
  class PdfActionTool extends Tool {
    /** Create an independent PDF action using public owner methods.
     * @param {object} context Annotator owner and current view.
     * @pre Owner implements getToolbarState and runToolbarCommand.
     * @post One accessible button is created; no document edits occur until activation.
     * @return {HTMLButtonElement} Action control.
     * @throws {Error} Invalid owner or control creation failure.
     */
    create({ owner }) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'pdfa-btn';
      button.textContent = this.constructor.label;
      const {title, label, shortcut} = this.constructor;
      if (title || shortcut) button.title = title || `${label} (${[].concat(shortcut).slice(0,2).join(' or ')})`;
      if (this.constructor.className) button.className += ' ' + this.constructor.className;
      Tool.bind(button, this, { owner });
      return button;
    }
    /** Invoke the configured public operation.
     * @param {PdfAnnotator} owner Target annotator.
     * @param {HTMLButtonElement} button Triggering control.
     * @pre The subclass implements an action.
     * @post The action's documented effects occur.
     * @return {*} Operation result.
     * @throws {Error} Action failure, propagated to the event handler.
     */
    execute({ owner, control }) { return this.constructor.execute(owner, control); }
    /** Refresh an action's label, availability for history, and toggle state.
     * @param {HTMLElement} button Mounted action control.
     * @param {object} context Annotator owner.
     * @pre The owner exposes a toolbar state snapshot.
     * @post History buttons and the notes toggle reflect current state.
     * @return {void} No return value.
     * @throws {Error} Owner state access failure.
     */
    update(button, { owner }) {
      if (this.constructor.history) button.disabled = !this.enabled({ owner });
      if (this.constructor.notes) {
        const state = owner.getToolbarState();
        button.textContent = `Notes (${state.noteCount})`;
        button.setAttribute('aria-pressed', String(state.showNotes));
      }
    }
    /** Determine action visibility for preview and archive modes.
     * @param {object} context Annotator owner.
     * @pre Owner provides toolbar state.
     * @post State is unchanged.
     * @return {boolean} Whether the action applies.
     * @throws {Error} Owner state access failure.
     */
    available({ owner }) {
      const state = owner.getToolbarState();
      return this.constructor.readOnly ? !state.bareBar : !state.readOnly;
    }
    /** Match the history availability shown on the toolbar.
     * @param {object} context Annotator owner. @pre Owner provides toolbar state.
     * @post No state changes. @returns {boolean} Whether execution is enabled. @throws {Error} State access failure.
     */
    enabled({ owner }) { return !this.constructor.history || !!owner.getToolbarState()[this.constructor.history]; }
  }
  class UndoTool extends PdfActionTool {
    static id='pdf.undo'; static label='Undo'; static shortcut='Ctrl/Cmd+Z'; static shortcutRepeat=true;
    static history='canUndo'; static execute=owner=>owner.undo();
  }
  class RedoTool extends PdfActionTool {
    static id='pdf.redo'; static label='Redo'; static shortcut=['Ctrl/Cmd+Shift+Z','Ctrl/Cmd+Y','Ctrl/Cmd+Shift+Y'];
    static shortcutRepeat=true; static history='canRedo'; static execute=owner=>owner.redo();
  }
  class NotesTool extends PdfActionTool { static label = 'Notes'; static notes = true; static readOnly = true; static execute = owner => owner.toggleNotes(); }
  class CopyTool extends PdfActionTool {
    static label = 'Copy all'; static readOnly = true;
    static execute = (owner, button) => owner.copyToolbarComments(button);
    /** Include copy in previews only when an owner callback is configured.
     * @param {object} context Annotator owner.
     * @pre Owner provides toolbar state.
     * @post State is unchanged.
     * @return {boolean} Copy capability.
     * @throws {Error} Owner state access failure.
     */
    available({ owner }) { const state = owner.getToolbarState(); return !state.bareBar || (!state.readOnly && state.canCopyAll); }
  }
  class ExportTool extends PdfActionTool {
    static id = 'pdf.export'; static label = 'Save PDF'; static className = 'pdfa-save'; static title = 'Save an annotated copy in the project folder'; static execute = owner => owner.exportPdf();
    /** Limit export to editable review mode.
     * @param {object} context Annotator owner.
     * @pre Owner provides toolbar state.
     * @post State is unchanged.
     * @return {boolean} Export capability.
     * @throws {Error} Owner state access failure.
     */
    available({ owner }) { const state = owner.getToolbarState(); return !state.readOnly && !state.bareBar; }
  }

  class PdfZoomTool extends Tool {
    static shortcutRepeat = true;
    /** Render a PDF zoom control from its action definition.
     * @param {object} context PDF toolbar owner. @pre The owner exposes its current scale.
     * @post One detached zoom control is bound. @returns {HTMLButtonElement} Control. @throws {Error} DOM failure.
     */
    create({ owner }) {
      const {icon, showScale} = this.constructor;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'pdfa-btn';
      const {scale} = owner.getToolbarState();
      if (showScale) button.classList.add('pdfa-zoom');
      if (showScale && Number.isFinite(scale)) button.textContent = Math.round(scale * 100) + '%';
      else { button.classList.add('pdfa-icon'); button.append(icons.create(icon)); }
      Tool.bind(button, this, { owner });
      return button;
    }
    /** Refresh help from the same key used for activation.
     * @param {HTMLButtonElement} button Mounted zoom control. @param {object} context Toolbar owner.
     * @pre Control was created by this action. @post Tooltip reflects the shortcut and PDF page count.
     * @returns {void} Nothing. @throws {Error} State access or DOM failure.
     */
    update(button, { owner }) {
      const { label, shortcut, showScale } = this.constructor;
      const pages = showScale ? owner.getToolbarState().pageCount : 0;
      const title = `${label} (${shortcut[0] === 'Plus' ? '+' : shortcut[0]})`;
      ToolInfo.apply(button, { label, info: pages ? `${title} · ${pages} ${pages === 1 ? 'page' : 'pages'}` : title });
    }
    /** Change the scale through the PDF owner's view operation.
     * @param {object} context Toolbar owner. @pre Viewer is initialized.
     * @post The view scale changes. @returns {*} Owner operation result. @throws {Error} Render failure.
     */
    execute({ owner }) { return this.constructor.execute(owner); }
  }
  class ZoomOutTool extends PdfZoomTool {
    static id='annotator.zoom-out'; static label='Zoom out'; static icon='minus'; static shortcut=printableShortcut('-');
    static execute=owner=>owner.zoom(1 / 1.15);
  }
  class FitTool extends PdfZoomTool {
    static id='annotator.fit'; static label='Fit to width'; static icon='fit'; static shortcut=printableShortcut('0');
    static showScale=true; static execute=owner=>owner.setScale(null);
  }
  class ZoomInTool extends PdfZoomTool {
    static id='annotator.zoom-in'; static label='Zoom in'; static icon='plus'; static shortcut=[...printableShortcut('Plus'),...printableShortcut('=')];
    static execute=owner=>owner.zoom(1.15);
  }
  registry.register('pdf.navigation', PdfNavigationTool, { views:['pdf','review'] });
  for (const Type of [ZoomOutTool, FitTool, ZoomInTool]) registry.register('pdf.zoom', Type);
  for (const Type of [SelectTool, HighlightTool, StrikeTool, ReplaceTool, PenTool, EraseTool])
    registry.register('pdf.marks', Type, { views:['pdf','review'] });
  for (const Type of [UndoTool, RedoTool, NotesTool, CopyTool, ExportTool]) registry.register('pdf.actions', Type, { views: ['pdf', 'review'] });
})();
