import {withToolRuntime} from './support/tool-runtime.mjs';
import {productionModule} from './support/browser-runtime.mjs';
// The compile menu must enter the top layer: the real header scrolls horizontally,
// which clips a conventional absolutely positioned dropdown below its bounds.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ids = new Map();
class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.classList = { toggle() {} }; this.events = {}; this.style = {}; this.open = false; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') ids.set(String(v), this); }
  append(...xs) { this.children.push(...xs); }
  addEventListener(k, fn) { (this.events[k] ||= []).push(fn); }
  dispatch(k, e = {}) { for (const fn of this.events[k] || []) fn(e); }
  click() { let prevented=false;this.dispatch('click',{preventDefault(){prevented=true;}}); if(prevented)return; const popover = ids.get(this.attrs.popovertarget); if (popover) { if (popover.open) popover.hidePopover(); else popover.showPopover(); } }
  matches(selector) { if (selector === ':focus-visible') return !!this.keyboardFocus; assert.equal(selector, ':popover-open'); return this.open; }
  showPopover() { this.open = true; this.dispatch('beforetoggle', { newState: 'open' }); this.dispatch('toggle'); }
  hidePopover() { this.open = false; this.dispatch('beforetoggle', { newState: 'closed' }); this.dispatch('toggle'); }
  getBoundingClientRect() { return this.className === 'ws-compile-controls' ? { left: 640, right: 790, width: 150, bottom: 40 } : { width: parseFloat(this.style.width) || 180, height: 35 }; }
  focus() { this.focused = true; }
}
const listeners = new Map();
const eventTarget = { addEventListener(k, fn) { listeners.set(k, fn); }, removeEventListener(k) { listeners.delete(k); } };
const window = { DraftMatch: {}, innerWidth: 800, innerHeight: 600, ...eventTarget };
vm.runInNewContext(productionModule('file-types')+'\n'+withToolRuntime(productionModule('workspace')), {
  window, document: { createElement: (tag) => new El(tag), getElementById:id=>ids.get(id), ...eventTarget },
});
const ws = new window.Workspace({ action: (fn) => fn() });
ws.tabs.push('main.tex');ws.file='main.tex';
let compiled = 0;
ws.compileActiveFile = ({file}) => { assert.equal(file,'main.tex'); compiled++; };
ws.status = { linked: true };
const mount = window.EditorTools.registry.mount('workspace.build', { owner: ws, view: 'both' }, 'Build PDF');
const controls = mount.element.children[0].children[0];
const [primary, arrow, menu] = controls.children;
const [active] = menu.children;
assert.equal(primary.attrs['data-tool-id'], 'workspace.compile');
assert.equal(menu.attrs.popover, 'auto', 'menu must escape the scrolling header in the top layer');
arrow.click();
assert.equal(menu.open, true);
assert.equal(arrow.attrs['aria-expanded'], 'true');
assert.equal(menu.style.top, '39px', 'dropdown overlaps the split button edge to avoid a seam');
assert.equal(menu.style.left, '640px');
assert.equal(menu.style.width, '150px', 'dropdown matches the full split button width');
assert.equal(active.focused, undefined, 'pointer opening does not force a menu focus ring');
assert.equal(controls.attrs['data-open'], 'true');
assert.equal(arrow.children[0].className, 'ws-compile-chevron');
assert.ok(listeners.has('scroll') && listeners.has('resize'));
window.innerWidth = 500;
listeners.get('resize')();
assert.equal(menu.style.left, '342px', 'resize keeps menu inside viewport');
active.click();
assert.equal(compiled, 1);
assert.equal(menu.open, false);
assert.equal(arrow.attrs['aria-expanded'], 'false');
assert.equal(listeners.size, 0, 'closed menu removes positioning listeners');
arrow.click();
arrow.click();
assert.equal(menu.open, false, 'clicking the arrow again closes it');
// Keyboard opening moves focus to the option; native dismissal also updates joined corners.
arrow.keyboardFocus = true;
arrow.click();
assert.equal(active.focused, true);
menu.hidePopover();
assert.equal(arrow.attrs['aria-expanded'], 'false');
assert.equal(controls.attrs['data-open'], 'false');
arrow.click();
mount.refresh({ owner: ws, view: 'source' });
assert.equal(mount.element.hidden, true, 'source-only layout hides the PDF build toolbar');
assert.equal(menu.open, false, 'switching away from the PDF closes its top-layer menu');
assert.equal(listeners.size, 0);
mount.refresh({ owner: ws, view: 'pdf' });
assert.equal(mount.element.hidden, false);
arrow.click();
mount.dispose();
assert.equal(menu.open, false);
assert.equal(listeners.size, 0, 'disposing an open menu removes positioning listeners');
const css = readFileSync(new URL('../static/workspace.css', import.meta.url), 'utf8');
assert.match(css, /\.ws-compile-options\{[^}]*position:fixed/);
assert.match(css, /\.ws-compile-options\{[^}]*margin:0/);
console.log('PASS: compile dropdown uses the top layer, hugs the full split button and opens, closes and compiles');
