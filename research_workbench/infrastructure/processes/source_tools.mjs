/* Headless adapter for trusted, bundled content action definitions. */
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

import {installedModules} from './installed_modules.mjs';

const window = {DraftMatch: {}, SourceText: {}, BibliographyCitations: {}, SourceProjection: {},
  TextPreviews: {register() {}}, TextEditorViews: {register() {}}};
const context = vm.createContext({window, AbortController, URLSearchParams, CodeMirror: {defineMode() {}}});

/** Compose installed feature modules using their normal registration methods.
 * @pre Paths are installation-owned. @post No DOM, user modules or project files are loaded.
 * @returns {void} Nothing. @throws {Error} Asset or registration failure.
 */
function load() {
  for (const {path, source} of installedModules('worker')) {
    vm.runInContext(source, context, {filename: path, timeout: 2000});
    if (context.marked) window.marked = context.marked;
  }
}

/** Run one registered content action with snapshot-backed text capabilities.
 * @param {object} request Source, command and optional code-point range.
 * @param {object[]} definitions Trusted registered definitions.
 * @pre Transport validated the request. @post Only the in-memory snapshot changes.
 * @returns {object} Text or HTML fragments to decode before retrying. @throws {Error} Invalid input or transform.
 */
function execute(request, definitions) {
  const {action, options = {}} = request.command;
  const definition = definitions.find(item => item.id === action);
  if (!definition) throw new Error('Unknown toolbar action');
  if (Object.keys(options).some(option => !definition.options.includes(option))
    || definition.requiredOptions.some(option => !Object.hasOwn(options, option))) throw new Error('Invalid options for ' + action);
  let text = request.text;
  const from = [...text].slice(0, request.start).join('').length;
  const to = [...text].slice(0, request.end).join('').length;
  const replace = (start, end, insert) => { text = text.slice(0, start) + insert + text.slice(end); };
  if (definition.edit) {
    const edit = definition.edit(text, from, to, options, request.resolved ?? {});
    replace(edit.from, edit.to, edit.insert);
    return {text};
  }
  const session = {
    getSelection: () => text.slice(from, to), getText: () => text,
    selectionStartsLine: () => from === 0 || text[from - 1] === '\n',
    replaceSelection: insert => replace(from, to, insert),
    /** Apply the same complete-line edit as the native text session.
     * @pre Selection is valid. @post One snapshot edit. @returns {void} Nothing. @throws {Error} Transform failure.
     */
    transformLines(transform) {
      const edit = window.EditorTools.lineEdit(text, from, to, transform);
      replace(edit.from, edit.to, edit.insert);
    },
  };
  const html = [];
  let index = 0;
  const result = definition.execute({session, options, message() {},
    headingText: fragment => request.heading_text ? request.heading_text[index++] : (html.push(fragment), ''),
  });
  if (result?.then) throw new Error('Content actions must complete synchronously');
  return html.length ? {heading_html: html} : {text};
}

try {
  load();
  const request = JSON.parse(readFileSync(0, 'utf8'));
  const definitions = window.EditorTools.contentActions();
  const output = request.kind === 'catalog'
    ? {actions: definitions.map(({id, label, fileTypes, requiresSelection, options, requiredOptions, notes}) => ({
      id, label, file_types: fileTypes, requires_selection: requiresSelection, options, required_options: requiredOptions, notes,
    }))}
    : execute(request, definitions);
  process.stdout.write(JSON.stringify(output));
} catch (error) {
  process.stdout.write(JSON.stringify({error: error.message}));
}
