import {adoptBuffer} from './support/source-buffers.mjs';
import {productionModule} from './support/browser-runtime.mjs';
// Tab activation, close protection and neighbor selection through public workspace methods.
import assert from 'node:assert/strict';
import vm from 'node:vm';
class Element {
  /** @param {string} tag Tag name. @pre Valid tag. @post Empty node.
   * @return {Element} Node. @throws {void} None. */
  constructor(tag) { this.tag=tag; this.children=[]; this.attrs={}; this.events={}; this.style={}; }
  /** @param {string} k Key. @param {*} v Value. @pre Node exists.
   * @post Attribute stored. @return {void} Nothing. @throws {void} None. */
  setAttribute(k,v) { this.attrs[k]=String(v); }
  /** @param {...Element} nodes Children. @pre Node exists. @post Children appended.
   * @return {void} Nothing. @throws {void} None. */
  append(...nodes) { this.children.push(...nodes); for(const node of nodes)node.parent=this; }
  /** @param {...Element} nodes Children. @pre Node exists. @post Children replaced.
   * @return {void} Nothing. @throws {void} None. */
  replaceChildren(...nodes) { this.children=nodes; for(const node of nodes)node.parent=this; }
  /** @param {string} k Event name. @param {Function} fn Handler. @pre Node exists.
   * @post Handler registered. @return {void} Nothing. @throws {void} None. */
  addEventListener(k,fn) { this.events[k]=fn; }
  /** @param {Element} node Target. @pre Tree exists. @post No change.
   * @return {boolean} Containment. @throws {void} None. */
  contains(node) { return node===this || this.children.some(child=>child.contains(node)); }
  /** @param {void} none No args. @pre Node exists. @post Node detached.
   * @return {void} Nothing. @throws {void} None. */
  remove() { if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.removed=true; }
  /** @param {string} selector State selector. @pre Node exists. @post No change.
   * @return {boolean} Popup visibility. @throws {void} None. */
  matches(selector) { assert.equal(selector,':popover-open');return !!this.open; }
  /** @param {void} none No args. @pre Node exists. @post Popup visible.
   * @return {void} Nothing. @throws {void} None. */
  showPopover() { this.open=true; }
  /** @param {void} none No args. @pre Node exists. @post Popup hidden.
   * @return {void} Nothing. @throws {void} None. */
  hidePopover() { this.open=false; }
  /** @param {void} none No args. @pre Node exists. @post Focus moved.
   * @return {void} Nothing. @throws {void} None. */
  focus() { document.activeElement=this; }
  /** @param {void} none No args. @pre Node exists. @post No change.
   * @return {object} Menu rectangle. @throws {void} None. */
  getBoundingClientRect() { return {width:210,height:260}; }
  /** @param {string} selector Enabled-button selector. @pre Tree exists. @post No change.
   * @return {Element[]} Enabled buttons. @throws {void} None. */
  querySelectorAll(selector) {
    const visibleOnly=selector==='button:not(:disabled):not([hidden], [hidden] *)';
    assert(visibleOnly || selector==='button:not(:disabled)');
    return this.children.filter(child=>!visibleOnly || !child.hidden).flatMap(child=>[
      ...(child.tag==='button'&&!child.disabled?[child]:[]),...child.querySelectorAll(selector),
    ]);
  }
  /** @param {string} selector Enabled-button selector. @pre Tree exists. @post No change.
   * @return {Element|undefined} First match. @throws {void} None. */
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }

}
const listeners=new Map();
const document={createElement:tag=>new Element(tag),activeElement:null,
  addEventListener:(name,fn)=>listeners.set(name,fn),
  removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
const window={DraftMatch:{},innerWidth:800,innerHeight:600};
const context=vm.createContext({window,document,clearTimeout});
for (const file of ['toolbar','file-types','workspace']) vm.runInContext(productionModule(file), context);
const ws=new window.Workspace({action:fn=>fn()});
ws.tabs.push('main.tex','introduction.tex','references.bib');
ws.tabBar=new Element('div'); ws.file='main.tex';
ws.renderTabs();
const labels=()=>ws.tabBar.children.map(e=>e.children[0].textContent);
const original=['main.tex','introduction.tex','references.bib'];
assert.deepEqual(labels(),original);
ws.openFile=async file=>{ws.file=file;ws.renderTabs();};
await ws.tabBar.children[1].children[0].events.click();
assert.equal(ws.file,'introduction.tex');
assert.deepEqual(labels(),original,'activation retains order');
assert.equal(ws.tabBar.children[1].children.some(e=>e.className==='ws-tab-pin'),false,'unpinned tab has no pin icon');
ws.setTabPinned('introduction.tex',true);
assert.equal(ws.isTabPinned('introduction.tex'),true);
assert.deepEqual(labels(),original,'pinning retains order');
assert.equal(ws.tabBar.children[1].children.length,2,'pinned tab has unpin and no close');
await ws.closeTab('introduction.tex');
assert.deepEqual(Array.from(ws.tabs),original,'public close protects pinned tabs');
await ws.tabBar.children[1].children[1].events.click();
assert.equal(ws.isTabPinned('introduction.tex'),false);
assert.equal(ws.tabBar.children[1].children.length,2);
assert.equal(ws.tabBar.children[1].children.some(e=>e.className==='ws-tab-pin'),false,'unpin icon click restores close control');
ws.schedulePaper=()=>{}; ws.refreshPaper=()=>{}; ws.run=fn=>fn(); ws.status={main:'main.tex'};
await ws.closeTab('introduction.tex');
assert.equal(ws.file,'references.bib','closing active tab selects the following neighbor');
assert.deepEqual(Array.from(ws.tabs),['main.tex','references.bib']);
assert.deepEqual(labels(),['main.tex','references.bib'],'neighbor activation does not move tabs');
assert.throws(()=>ws.setTabPinned('missing.tex',true),/closed tab/);
assert.equal(ws.pinnedTabs,undefined,'pin state remains private');
console.log('PASS: stable tab order, pin/unpin controls, protected close and adjacent activation');

/** Build an isolated workspace with public source buffers.
 * @param {void} none No arguments. @pre VM initialized. @post New independent tab fixture.
 * @return {Workspace} Workspace. @throws {Error} Fixture construction failure. */
function fixture() {
  const owner=new window.Workspace({action:fn=>fn(),doc:{id:'linked-version'}});
  owner.tabs.push('a.tex','b.tex','c.tex','d.tex'); owner.file='b.tex';
  owner.tabBar=new Element('div'); owner.schedulePaper=()=>{}; owner.run=fn=>fn();
  owner.openFile=async file=>{owner.file=file;owner.renderTabs();};
  for(const file of owner.tabs)adoptBuffer(owner,file,{saved:'saved',doc:{getValue:()=>file==='c.tex'?'dirty':'saved'}});
  owner.renderTabs(); return owner;
}
/** Open the normal tab menu and return its registered controls.
 * @param {Workspace} owner Owner. @param {string} file Target tab.
 * @param {object} options Include the compile contribution when testing builds.
 * @pre Open tab. @post Registry snapshot created.
 * @return {Element[]} Action buttons. @throws {Error} Mount failure. */
function actions(owner,file,{compile = false} = {}) {
  owner.openTabMenu(file,40,60);
  return owner.root.children.at(-1).children[0].children.map(row=>row.children[0])
    .filter(button=>compile || button.attrs['data-tool-id'] !== 'latex.compile-tab');
}
let owner=fixture(); owner.setTabPinned('a.tex',true);
assert.deepEqual(actions(owner,'b.tex').map(e=>e.textContent),['Close','Close Others','Close to the Right','Close Saved','Close Non-Pinned','Close All','Pin']);
assert.equal(actions(owner,'a.tex')[0].disabled,true,'Close disabled for pinned tab');
assert.equal(actions(owner,'a.tex').at(-1).textContent,'Unpin');
assert.equal(actions(owner,'d.tex')[2].disabled,true,'no tabs to right');
let prompts=0; context.confirm=()=>{prompts++;return false;};
await actions(owner,'b.tex')[4].events.click();
assert.deepEqual(Array.from(owner.tabs),['a.tex','b.tex','c.tex','d.tex'],'batch cancellation changes nothing');
assert.equal(prompts,1,'one confirmation for batch');
context.confirm=()=>true;
await actions(owner,'b.tex')[4].events.click();
assert.deepEqual(Array.from(owner.tabs),['a.tex'],'Close Non-Pinned protects pins');
assert.equal(owner.file,'a.tex');
owner=fixture(); owner.setTabPinned('a.tex',true);
await actions(owner,'b.tex')[1].events.click();
assert.deepEqual(Array.from(owner.tabs),['a.tex','b.tex'],'Close Others protects pinned tabs and target');
owner=fixture(); owner.setTabPinned('d.tex',true);
await actions(owner,'b.tex')[2].events.click();
assert.deepEqual(Array.from(owner.tabs),['a.tex','b.tex','d.tex'],'Close Right excludes pinned tabs');
owner=fixture();
await actions(owner,'b.tex')[3].events.click();
assert.deepEqual(Array.from(owner.tabs),['c.tex'],'Close Saved retains dirty tab');
owner=fixture(); owner.setTabPinned('a.tex',true);
let readOnly, blankDoc;
context.CodeMirror={Doc:text=>({text})};
owner.closeCitePop=()=>{};
owner.cm={swapDoc:doc=>{blankDoc=doc;},setOption:(key,value)=>{assert.equal(key,'readOnly');readOnly=value;}};
await actions(owner,'b.tex')[5].events.click();
assert.deepEqual(Array.from(owner.tabs),[],'explicit Close All includes pinned tabs');
assert.equal(owner.file,null); assert.equal(readOnly,true); assert.equal(blankDoc.text,'');
assert.equal(owner.isTabPinned('a.tex'),false,'closed pins cleared');
assert.equal(owner.files.size,0,'closed file buffers disposed');
owner=fixture(); const snapshot=owner.getOpenTabs();snapshot.reverse();
assert.deepEqual(Array.from(owner.getOpenTabs()),['a.tex','b.tex','c.tex','d.tex'],'public snapshot cannot mutate order');
let target;
owner.openTabMenu=(...args)=>{target=args;};
let prevented=false;
owner.tabBar.children[2].events.contextmenu({preventDefault:()=>{prevented=true;},clientX:42,clientY:63});
assert.equal(prevented,true);assert.deepEqual(target,['c.tex',42,63]);assert.equal(owner.file,'b.tex','context menu does not activate clicked tab');
console.log('PASS: registered context actions, disabled states, batch cancellation, pin protection and empty editor');

owner=fixture();
owner.openTabMenu('b.tex',40,60);
let menu=owner.root.children.at(-1);
assert.equal(menu.attrs.popover,'manual','menu owns dismissal rather than native light-dismiss');
const item=menu.querySelectorAll('button:not(:disabled)').find(e=>e.textContent==='Pin');
listeners.get('pointerdown')({target:item});
assert.equal(menu.open,true,'inside left pointerdown must not dismiss before click');
assert.equal(menu.removed,undefined,'menu remains mounted until click is delivered');
await item.events.click();
assert.equal(owner.isTabPinned('b.tex'),true,'left click executes pin before menu is disposed');
assert.equal(menu.removed,true); assert.equal(listeners.size,0,'action removes outside listener');
owner.openTabMenu('b.tex',40,60); menu=owner.root.children.at(-1);
const disabled=menu.children[0].children[1].children[0];
assert.equal(disabled.disabled,true);
listeners.get('pointerdown')({target:disabled});
assert.equal(menu.open,true,'clicking disabled menu item does not dismiss');
menu.events.keydown({key:'Escape',preventDefault:()=>{}});
assert.equal(menu.removed,true);assert.equal(listeners.size,0,'Escape cleans dismissal listener');
owner.openTabMenu('b.tex',40,60); menu=owner.root.children.at(-1);
listeners.get('pointerdown')({target:new Element('outside')});
assert.equal(menu.removed,true);assert.equal(listeners.size,0,'outside click dismisses and cleans listener');
console.log('PASS: left-pointerdown retains menu until action click; disabled items, Escape and outside dismissal');

let invoked;
window.EditorTools.registry.contribute('workspace.tabs',{
  id:'test.inspect-source-tab',label:'Inspect source tab',showText:true,
  available:({target})=>target.capabilities.compile,
  execute:({target,dismiss})=>{invoked=target;dismiss();},
});
owner=fixture();
owner.tabs.push('refs.bib');
let contributed=actions(owner,'refs.bib').at(-1);
assert.equal(contributed.parent.hidden,true,'the contribution uses the clicked bibliography capabilities');
const ordered=Array.from(owner.getOpenTabs());
contributed=actions(owner,'d.tex').at(-1);
assert.equal(contributed.parent.hidden,false,'the LaTeX capability enables the contribution');
await contributed.events.click();
assert.equal(invoked,owner.getTabTarget('d.tex'));
assert.equal(invoked.key,'d.tex');assert.equal(invoked.file,'d.tex');
assert.equal(invoked.fileType,'latex');assert.equal(invoked.sourceDocument,'linked-version');
assert.equal(invoked.scope,'linked');assert(Object.isFrozen(invoked.capabilities));
assert.equal(owner.file,'b.tex');assert.deepEqual(Array.from(owner.getOpenTabs()),ordered);

const oldTarget=invoked;
const staleActions=actions(owner,'d.tex');
await owner.closeTab('d.tex');
assert.equal(owner.getTabTarget('d.tex'),null);
await staleActions[2].events.click();
assert.deepEqual(Array.from(owner.getOpenTabs()),['a.tex','b.tex','c.tex','refs.bib'],'stale Close Right does not close other tabs');
owner.tabs.push('d.tex');owner.renderTabs();
assert.notEqual(owner.getTabTarget('d.tex'),oldTarget);
invoked=undefined;
await staleActions.at(-1).events.click();
await staleActions[6].events.click();
assert.equal(invoked,undefined,'a stale contribution cannot act on a reopened file with the same key');
assert.equal(owner.isTabPinned('d.tex'),false,'a stale pin cannot affect the reopened file');
console.log('PASS: contributed actions receive the exact inactive tab and capabilities and skip stale openings');

owner=fixture();
owner.tabs.push('refs.bib');
owner.setTabPinned('refs.bib',true);
const invoker=owner.tabBar.children.at(-1).children[0];
invoker.focus();
const keyboardActions=actions(owner,'refs.bib',{compile:true});
menu=owner.root.children.at(-1);
const [hiddenCompile, disabledClose, closeOthers, disabledCloseRight, closeSaved, , closeAll, unpin, hiddenContribution]=keyboardActions;
assert.equal(hiddenCompile.parent.hidden,true);
assert.equal(disabledClose.disabled,true);
assert.equal(disabledCloseRight.disabled,true);
assert.equal(hiddenContribution.parent.hidden,true);
assert.equal(hiddenContribution.disabled,false,'hidden actions can still have enabled buttons');
assert.equal(document.activeElement,closeOthers,'opening focuses the first visible, enabled action');

/** Send a menu navigation key and check the focus target.
 * @param {string} key Keyboard key. @param {Element} expected Expected focused element.
 * @pre The fixture menu is open. @post Menu focus matches the expected element.
 * @returns {void} Nothing. @throws {AssertionError} The key was ignored or focus differed.
 */
function pressMenuKey(key,expected) {
  let handled=false;
  menu.events.keydown({key,preventDefault:()=>{handled=true;}});
  assert.equal(handled,true,key+' is handled by the menu');
  assert.equal(document.activeElement,expected,key+' focuses the expected control');
}
pressMenuKey('ArrowDown',closeSaved);
pressMenuKey('ArrowUp',closeOthers);
pressMenuKey('ArrowUp',unpin);
pressMenuKey('ArrowDown',closeOthers);
pressMenuKey('End',unpin);
pressMenuKey('Home',closeOthers);
unpin.hidden=true;
pressMenuKey('End',closeAll);
pressMenuKey('Escape',invoker);
assert.equal(menu.removed,true);assert.equal(listeners.size,0);
assert.equal(owner.file,'b.tex','keyboard navigation does not activate the target tab');
console.log('PASS: tab-menu focus skips hidden and disabled actions, wraps, and returns on Escape');

owner=fixture();
owner.tabs.push('refs.bib');
const compileItem=file=>actions(owner,file,{compile:true}).find(button=>button.attrs['data-tool-id']==='latex.compile-tab');
const bibCompile=compileItem('refs.bib');
assert.equal(bibCompile.parent.hidden,true,'bibliography tabs omit the compile action');
owner.setTabPinned('d.tex',true);
const requests=[];
let buildResult={ok:true,file:'d.tex',seconds:1};
owner.o.api=async (url,options)=>{requests.push([url,JSON.parse(options.body)]);return buildResult;};
owner.o.base='/draft';owner.o.message=()=>{};
owner.getSourceBuffers().close('c.tex');
owner.saveAll=async()=>{requests.push('save');};
owner.renderLog=()=>{};
owner.loadPdf=async()=>{owner.pdf={from:owner.activeFilePreview.file};};
const linkedCompile=compileItem('d.tex');
assert.equal(linkedCompile.textContent,'Compile file preview');
await linkedCompile.events.click();
assert.deepEqual(requests,['save',['/draft/compile-active',{path:'d.tex'}]]);
assert.equal(owner.file,'b.tex');assert.equal(owner.isTabPinned('d.tex'),true);
const previousPdf=owner.pdf;
buildResult={ok:false,errors:['build failed'],log:'failure'};
await compileItem('a.tex').events.click();
assert.equal(owner.pdf,previousPdf,'a failed preview leaves the last good PDF open');
assert.equal(owner.file,'b.tex');assert.equal(owner.isTabPinned('d.tex'),true);
requests.length=0;
owner.saveAll=async()=>{requests.push('save');throw new Error('save failed');};
await compileItem('a.tex').events.click();
assert.deepEqual(requests,['save'],'a failed save stops compilation');
assert.equal(owner.pdf,previousPdf);
console.log('PASS: linked tab builds save first, target the exact inactive file and preserve selection, pins and the previous PDF on failure');
