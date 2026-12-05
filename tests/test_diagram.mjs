import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const element = () => ({
  setAttribute() {}, addEventListener(name, callback) { this['on' + name] = callback; },
  remove() { this.removed = true; },
});
const document = {createElement: element, documentElement: {}, body: element(), addEventListener() {}};
const window = {document, addEventListener() {}};
const tools = new Map(), messages = [];
let form;
window.EditorPanes = {
  form: spec => ({dialog: {tagName: 'DIALOG'}, spec}),
  open: (dialog, pane) => {
    assert.equal(dialog?.tagName, 'DIALOG');
    assert.equal(dialog, pane.dialog);
    form = pane.spec;
  },
};
const context = vm.createContext({
  window, document, URL, navigator: {userAgent: '', platform: ''}, setTimeout, clearTimeout,
  localStorage: {getItem: () => null, setItem() {}},
});

for (const file of ['vendor/codemirror/codemirror.min.js', 'toolbar.js', 'editors/source/save-queue.js', 'text-editor.js']) {
  vm.runInContext(readFileSync(new URL('../static/' + file, import.meta.url), 'utf8'), context);
}

// Capture the feature contributions while retaining the real TextSession and CodeMirror history.
window.EditorTools = {icons: {register() {}}, registry: {contribute: (area, tool) => tools.set(tool.id, tool)}};
vm.runInContext(readFileSync(new URL('../static/features/diagrams/diagram.js', import.meta.url), 'utf8'), context);

const catalog = JSON.parse(readFileSync(new URL('../extensions/filetypes.json', import.meta.url), 'utf8'));
const provider = catalog.types.find(type => type.id === 'mermaid');
const mode = context.CodeMirror.getMode({}, provider.mode);
for (const [line, expected] of [
  ['%% Diagram explanation', 'comment'],
  ['    %% workbench-background: paper', 'comment'],
  ['%%{init: {"theme":"base"}}%%', null],
  ['    start["Literal %%"] --> finish', null],
]) {
  const stream = new context.CodeMirror.StringStream(line);
  assert.equal(mode.token(stream), expected);
  assert.equal(stream.eol(), true);
}

const initial = 'flowchart LR\r\n    start["Start"] --> finish["Finish"]\r\n%% workbench-background: paper\r\n';
const authoringEnabled = code => tools.get('diagram.node').enabled({session: {getText: () => code}});
assert.equal(authoringEnabled('graph\n  start --> finish'), true);
assert.equal(authoringEnabled('---\r\ntitle: Sample\r\n---\r\n%% Example\r\nflowchart LR;\r\n  A --> B'), true);
assert.equal(authoringEnabled('sequenceDiagram\n  Note right of A: Example\n  flowchart LR'), false);
let saved;
const session = new window.TextSession({file: 'workflow.mmd', text: initial, sha: 'initial'}, async update => {
  saved = update;
  return {sha: 'saved'};
});
tools.get('diagram.node').execute({session});
form.onSubmit({id: 'review', label: 'Review "notes"'});
assert.equal(session.getText(), initial + '    review["Review #34;notes#34;"]\r\n');

tools.get('diagram.arrow').execute({session});
form.onSubmit({from: 'finish', to: 'review', label: 'Next | step'});
assert.match(session.getText(), /finish -->\|Next #124; step\| review\r\n$/);
assert.throws(() => form.onSubmit({from: 'end', to: 'review', label: ''}), /Mermaid keyword/);

tools.get('diagram.link').execute({session});
assert.throws(() => form.onSubmit({id: 'review', url: 'mailto:test@example.com'}), /HTTP or HTTPS/);
form.onSubmit({id: 'review', url: 'https://example.com/notes'});
assert.match(session.getText(), /click review href "https:\/\/example\.com\/notes"\r\n$/);
const light = session.getText();

tools.get('diagram.background').execute({session});
assert.equal(form.fields[0].value, 'paper');
form.onSubmit({background: 'black'});
assert.equal(session.getText(), light.replace('background: paper', 'background: black'));
session.undo();
assert.equal(session.getText(), light);
session.redo();
await session.save();
assert.equal(saved.text, session.getText());
assert.equal(session.unsaved, false);

const preview = window.TextPreviews.get('mermaid')();
preview.element.contentWindow = {postMessage: (payload, target) => messages.push({payload, target})};
preview.update(light);
preview.update(saved.text);
preview.element.onload();
assert.equal(messages.length, 1);
assert.equal(messages[0].payload.source, saved.text);
assert.equal(messages[0].payload.background, 'black');
preview.dispose();
assert.equal(preview.element.removed, true);

console.log('PASS: diagram tools, CRLF, undo, save, per-file background and preview lifecycle');
