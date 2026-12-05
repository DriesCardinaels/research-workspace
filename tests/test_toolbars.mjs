import {adoptBuffer} from './support/source-buffers.mjs';
import {withBuiltInTools} from './support/tool-runtime.mjs';
import {withFileTypeCatalog} from './support/filetype-runtime.mjs';
import {withToolRuntime} from './support/tool-runtime.mjs';
// Run: node tests/test_toolbars.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

class Element {
  /** Model a mounted control. Pre: tag; post: node with independently mutable UI state. */
  constructor(tag) { this.tag=tag; this.children=[]; this.attributes={}; this.events={}; this.hidden=false; this.textContent=''; }
  /** Add a presentation class.
   * @param {void} none No arguments. @pre Node exists. @post Class names are deduplicated.
   * @return {object} Minimal class-list interface. @throws {Error} None.
   */
  get classList() {
    const names = new Set((this.className || '').split(' ').filter(Boolean));
    const toggle = (name, enabled) => {
      if (enabled) names.add(name); else names.delete(name);
      this.className = [...names].join(' ');
    };
    return { add: name => toggle(name, true), toggle, contains: name => names.has(name) };
  }
  /** Match the compile popover state. @pre Control exists. @post No mutation. */
  matches(selector) { return selector === ':popover-open' && !!this.open; }
  /** Attach existing nodes. Pre: controls; post: order retained without cloning. */
  append(...nodes) { this.children.push(...nodes); }
  /** Insert controls before status text.
   * @param {...Element} nodes Controls to prepend. @pre Nodes exist. @post Order is preserved.
   * @return {void} Nothing. @throws {Error} None.
   */
  prepend(...nodes) { this.children.unshift(...nodes); }
  /** Replace rendered content. Pre: nodes; post: previous log or controls detached. */
  replaceChildren(...nodes) { this.children=nodes; }
  /** Read the first rendered node. Pre: none; post: DOM-compatible empty-content test. */
  get firstChild() { return this.children[0] || null; }
  /** Store accessibility state. Pre: name/value; post: string attribute. */
  setAttribute(name,value) { this.attributes[name]=String(value); }
  /** Read DOM metadata. @param {string} name Attribute name. @pre Node exists.
   * @post No change. @return {string|null} Stored attribute. @throws {void} None. */
  getAttribute(name) { return this.attributes[name] ?? null; }
  /** Record local handlers. Pre: event name and callback; post: event callable by the test. */
  addEventListener(name,callback) { this.events[name]=callback; }
}
const window={removeEventListener(){}};
const resizeObservers = [];
class ResizeObserver {
  constructor(notify) { this.notify = notify; resizeObservers.push(this); }
  observe() {}
  disconnect() { this.disconnected = true; }
}
const getComputedStyle = () => ({ columnGap: '0', marginLeft: '0', marginRight: '0', paddingLeft: '0', paddingRight: '0' });
vm.runInNewContext(withBuiltInTools(readFileSync(new URL('../static/toolbar.js',import.meta.url),'utf8')),{window,ResizeObserver,getComputedStyle,document:{
  createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag),removeEventListener(){},
}});
const {Tool,ToolRegistry,registry}=window.EditorTools;
let creations=0, executions=0;
class ExtensionTool extends Tool {
  static label='Custom action';
  /** Create an extension without changing owners or renderers. Pre: command service; post: one button. */
  create({execute}) { creations++;const button=new Element('button');button.addEventListener('click',execute);return button; }
  /** Refresh capability state. Pre: mounted button; post: busy documents disable the command. */
  update(button,{busy}) { button.disabled=!!busy; }
}
const extensions=new ToolRegistry();
extensions.register('custom',ExtensionTool,{views:['source','both']});
const context={view:'source',execute:()=>executions++,busy:false};
const toolbar=extensions.mount('custom',context,'Extension tools');
const wrapper=toolbar.element.children[0],control=wrapper.children[0];
assert.equal(control.attributes.title,'Custom action','tool label supplies hover text by default');
assert.equal(control.attributes['aria-label'],'Custom action','tool label supplies accessible name');
assert.equal(control.attributes['data-tool-label'],'Custom action','metadata is available to tooltip renderers');
class MissingLabel extends Tool {}
class BlankLabel extends Tool { static label='  '; }
class InvalidInfo extends Tool { static label='Valid'; static info=' '; }
assert.throws(()=>extensions.register('custom',MissingLabel),/static label/);
assert.throws(()=>extensions.register('custom',BlankLabel),/static label/);
assert.throws(()=>extensions.register('custom',InvalidInfo),/info/);
const described=new Element('button');
window.EditorTools.ToolInfo.apply(described,{label:'Import files',info:'Import files into this project'});
assert.equal(described.attributes.title,'Import files into this project');
assert.equal(described.attributes['aria-label'],'Import files');
window.EditorTools.ToolInfo.apply(described,{label:'Fallback'},true);
assert.equal(described.attributes.title,'Import files into this project','registry preserves detailed hover help');
assert.equal(described.attributes['aria-label'],'Import files');
assert.throws(()=>window.EditorTools.ToolInfo.apply(described,{}),/non-empty label/);
assert.throws(()=>window.EditorTools.ToolInfo.apply(described,{label:'  '}),/non-empty label/);
control.events.click(); assert.equal(executions,1);
toolbar.refresh({...context,view:'pdf',busy:true});
assert.equal(wrapper.hidden,true);assert.equal(toolbar.element.hidden,true);assert.equal(control.disabled,true);
toolbar.refresh({...context,view:'both'});
assert.equal(wrapper.hidden,false);assert.equal(control.disabled,false);
assert.equal(wrapper.children[0],control,'view changes retain controls, focus targets and listeners');
assert.equal(creations,1,'refresh does not recreate tools');
assert.throws(()=>extensions.register('custom',ExtensionTool),/already registered/);
assert.throws(()=>extensions.register('custom',class {}),/Tool subclass/);

const owner={ isLatexSource() { return this.file.endsWith('.tex'); }, isBibliographySource() { return this.file.endsWith('.bib'); },
  file:'main.tex', reviewAvailable:()=>true, getTabTarget:()=>null };
const source=registry.mount('workspace.source',{owner,view:'both'},'Source');
assert.equal(source.element.children.length,3);
assert.equal(source.element.children[2].hidden,true,'metadata checker is absent from LaTeX toolbar');
owner.file='references.bib';source.refresh({owner,view:'both'});
assert.equal(source.element.children[0].hidden,true,'BibTeX does not offer LaTeX formatting');
assert.equal(source.element.children[2].hidden,false,'bibliography checks remain available');
source.refresh({owner,view:'pdf'});assert.equal(source.element.hidden,true);
const build=registry.mount('workspace.build',{owner,view:'pdf'},'Build');
assert.equal(build.element.hidden,false,'PDF-only view exposes its build control');
build.refresh({owner,view:'source'});
assert.equal(build.element.hidden,true,'source-only view does not place a build button above source');
build.refresh({owner,view:'both'});
assert.equal(build.element.hidden,false,'split view keeps compilation beside the preview');
let selected;
const pdfOwner={getToolbarState:()=>({readOnly:pdfOwner.readOnly,tool:'select'}),runToolbarCommand:fn=>fn(),readOnly:false,setTool:id=>{selected=id;}};
const marks=registry.mount('pdf.marks',{owner:pdfOwner,view:'review'},'Marks');
marks.element.children[1].children[0].events.click();assert.equal(selected,'highlight');
pdfOwner.readOnly=true;marks.refresh({owner:pdfOwner,view:'review'});
assert.equal(marks.element.hidden,true,'read-only PDFs do not expose editing commands');
window.DraftMatch={};
vm.runInNewContext(withToolRuntime(readFileSync(new URL('../static/workspace.js',import.meta.url),'utf8')),{window,setTimeout,clearTimeout,document:{createElement:tag=>new Element(tag)}});
const paneWorkspace=new window.Workspace({});
Object.assign(paneWorkspace,{view:'both',file:'main.tex',status:{linked:true},statusBar:new Element('footer'),tabBar:new Element('tabs')});
let workspaceExtensionCalls = 0;
registry.contribute('workspace.source', { id:'test.workspace-source', label:'Source extension', showText:true,
  execute:() => workspaceExtensionCalls++ }, { views:['source','both'] });
const sourceHeader=paneWorkspace.createPaneBars();
const nodes=element=>[element,...element.children.flatMap(nodes)];
const controlById = (root, id) => nodes(root).find(control => control.attributes['data-tool-id'] === id);
const compileIdentity = controlById(paneWorkspace.previewHeader, 'workspace.compile');
assert.equal(sourceHeader.children[0].children[0],paneWorkspace.tabBar,'file tabs have their own navigation strip');
assert.equal(controlById(sourceHeader, 'workspace.compile'),undefined,'source header contains no compile controls');
assert.ok(compileIdentity,'PDF header owns compilation');
assert.ok(controlById(sourceHeader, 'workspace.comment-selection'),'registered source command is mounted');
await Tool.activate(controlById(sourceHeader, 'test.workspace-source'));
assert.equal(workspaceExtensionCalls, 1, 'workspace does not supply a field for a contributed control');
for(const toolbar of paneWorkspace.toolbars)toolbar.refresh({owner:paneWorkspace,view:'pdf'});
assert.equal(controlById(paneWorkspace.previewHeader, 'workspace.compile'),compileIdentity,'view switches retain the same build controls and handlers');
paneWorkspace.refreshToolbars();
const sourceToolbar = paneWorkspace.toolbars[2];
const formatWrapper = sourceToolbar.element.children[0];
const [formatWrap] = formatWrapper.children;
const [box] = formatWrap.children;
const [inline, more, overflow] = box.children;
formatWrap.parentElement = formatWrapper;
formatWrapper.parentElement = sourceToolbar.element;
formatWrap.isConnected = true;
formatWrap.clientWidth = sourceToolbar.element.clientWidth = 56;
box.offsetWidth = box.clientWidth = 56;
more.offsetWidth = 24;
for (const item of inline.children) item.offsetWidth = 24;
const observer = resizeObservers.at(-1);
observer.notify();
assert.ok(overflow.children.length > 0, 'narrow source pane moves formatting commands into overflow');
let formattingCalls = 0;
paneWorkspace.toggleComment = () => { formattingCalls++; };
await Tool.activate(more);
await Tool.activate(controlById(overflow, 'source.comment'));
assert.equal(formattingCalls, 1, 'an overflow entry runs its registered source command');
assert.equal(overflow.hidden, true);
await Tool.activate(more);
assert.equal(overflow.hidden, false);
let focused = false;
paneWorkspace.focusSource = () => { focused = true; };
overflow.events.keydown({key:'Escape',preventDefault(){}});
assert.equal(overflow.hidden, true);
assert.equal(focused, true, 'Escape returns focus to the source editor');
formatWrap.clientWidth = sourceToolbar.element.clientWidth = 480;
observer.notify();
assert.equal(more.hidden, true, 'expanded source pane restores inline formatting commands');
assert.equal(overflow.children.length, 0);
vm.runInNewContext(withFileTypeCatalog(readFileSync(new URL('../static/file-types.js',import.meta.url),'utf8')),{window});
let sourceExtensionCalls=0;
registry.contribute('latex.tools',{id:'latex.extension',label:'LaTeX extension',showText:true,execute:context=>{
  assert.equal(context.fileType,'latex');assert.equal(context.owner,undefined);assert.equal(context.cm,undefined);
  assert.equal(typeof context.editor.editSelection,'function');sourceExtensionCalls++;
}});
registry.contribute('bibtex.tools',{id:'bibtex.extension',label:'BibTeX extension',showText:true,execute:()=>{}});
paneWorkspace.refreshFileToolbars();
const extra=nodes(sourceHeader).find(node=>node.attributes['data-tool-id']==='latex.extension');
assert.ok(extra,'filetype-specific tools mount without changing the source host');
await extra.events.click();assert.equal(sourceExtensionCalls,1);
paneWorkspace.file='references.bib';paneWorkspace.refreshFileToolbars();
assert.equal(nodes(sourceHeader).includes(extra),false,'switching filetypes removes previous contributions');
assert.ok(nodes(sourceHeader).some(node=>node.attributes['data-tool-id']==='bibtex.extension'));
paneWorkspace.disposeToolbars();
assert.equal(observer.disconnected, true, 'unmount releases formatting resize observation');
const workspace=Object.create(window.Workspace.prototype);
workspace.status={base_number:26,changes:[{}],builds:[{ok:true,log:'Saved compiler output'}]};
workspace.log=new Element('log');workspace.log.hidden=true;workspace.promoteBtn=new Element('button');
workspace.renderVersionAction();assert.equal(workspace.promoteBtn.disabled,false);
adoptBuffer(workspace,'main.tex',{saved:'saved',doc:{getValue:()=>'unsaved'}});
workspace.renderVersionAction();assert.equal(workspace.promoteBtn.disabled,true,'version action respects unsaved source');
workspace.getSourceBuffers().close('main.tex');
let releaseBuild;
const heldSave=new Promise(resolve=>{releaseBuild=resolve;});
const busyWorkspace=new window.Workspace({base:'/fixture',api:async()=>({ok:false,errors:[],log:''}),message(){}});
busyWorkspace.status={...workspace.status};busyWorkspace.promoteBtn=new Element('button');
busyWorkspace.saveAll=()=>heldSave;busyWorkspace.renderLog=()=>{};
busyWorkspace.renderBuild=()=>busyWorkspace.renderVersionAction();
const pendingBuild=busyWorkspace.compileActiveFile({file:'main.tex'});
assert.equal(busyWorkspace.promoteBtn.disabled,true,'version action remains disabled while compiling');
releaseBuild();await pendingBuild;
workspace.toggleLog(true);
assert.equal(workspace.log.hidden,false);
assert.equal(workspace.log.children.at(-1).textContent,'Saved compiler output','initial log opens saved output without compiling');
workspace.toggleLog(false);assert.equal(workspace.log.hidden,true);
console.log('PASS: class registration, view/capability scoping, stable controls, dynamic state, BibTeX and read-only previews');

// PDF actions use only public operations and respect archive/preview capabilities.
const actionsCalled=[];
let actionState={readOnly:false,bareBar:false,noteCount:2,showNotes:true,canCopyAll:true,canUndo:true,canRedo:true};
const actionOwner={getToolbarState:()=>actionState,runToolbarCommand:fn=>fn(),undo:()=>actionsCalled.push('undo'),
  redo:()=>actionsCalled.push('redo'),toggleNotes:()=>actionsCalled.push('notes'),copyToolbarComments:()=>actionsCalled.push('copy'),exportPdf:()=>actionsCalled.push('export')};
const actions=registry.mount('pdf.actions',{owner:actionOwner,view:'review'},'Actions');
for(const item of actions.element.children)item.children[0].events.click({currentTarget:item.children[0]});
assert.deepEqual(actionsCalled,['undo','redo','notes','copy','export']);
assert.equal(actions.element.children[2].children[0].textContent,'Notes (2)');
actionState={...actionState,readOnly:true};actions.refresh({owner:actionOwner,view:'review'});
assert.deepEqual(actions.element.children.map(item=>item.hidden),[true,true,false,false,true]);
actionState={...actionState,readOnly:false,bareBar:true};actions.refresh({owner:actionOwner,view:'pdf'});
assert.deepEqual(actions.element.children.map(item=>item.hidden),[false,false,true,false,true]);
console.log('PASS: PDF actions dispatch through public methods and honor review/preview/read-only capabilities');

// Exercise the real annotator's document event boundary and mounted controls.
const originalAppend=Element.prototype.append;
Element.prototype.append=function(...children){for(const child of children){child.remove?.();child.parent=this;}originalAppend.call(this,...children);};
Element.prototype.remove=function(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;};
Element.prototype.removeEventListener=function(name){delete this.events[name];};
Element.prototype.contains=function(child){return this===child||this.children.some(node=>node.contains(child));};
Element.prototype.matches=function(selector){return selector===':hover'&&this.hovered;};
Element.prototype.closest=function(selector){return selector==='.pdfa'&&this.className?.split(' ').includes('pdfa')?this:this.parent?.closest(selector);};
Element.prototype.querySelectorAll=function(selector){
  return this.children.flatMap(child=>[
    ...((selector==='summary'&&child.tag==='summary')||
      (selector==='.pdfa-btn'&&child.className?.split(' ').includes('pdfa-btn'))||
      (selector==='.pdfa-settings[open]'&&child.open&&child.className?.includes('pdfa-settings'))?[child]:[]),
    ...child.querySelectorAll(selector),
  ]);
};
Element.prototype.querySelector=function(selector){return this.querySelectorAll(selector)[0]??null;};
const classList=Object.getOwnPropertyDescriptor(Element.prototype,'classList').get;
Object.defineProperty(Element.prototype,'classList',{get(){return {...classList.call(this),remove:(...names)=>{
  this.className=this.className?.split(' ').filter(name=>!names.includes(name)).join(' ');
}};}});
const pdfListeners=new Map();
const pdfDocument={activeElement:null,createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag),
  addEventListener(name,fn){if(!pdfListeners.has(name))pdfListeners.set(name,new Set());pdfListeners.get(name).add(fn);},
  removeEventListener(name,fn){pdfListeners.get(name)?.delete(fn);},
};
Element.prototype.focus=function(){pdfDocument.activeElement=this;};
const pdfContext=vm.createContext({document:pdfDocument,window,clearTimeout,setTimeout,ResizeObserver:class{observe(){}disconnect(){}}});
// The existing registry's controls use the same element fixture, including SVG creation.
vm.runInContext(withToolRuntime(readFileSync(new URL('../static/annotator.js',import.meta.url),'utf8')),pdfContext);
const pdfCalls=[];
registry.contribute('pdf.actions',{id:'test.pdf-shortcut',label:'Extension',showText:true,shortcut:'Q',execute:()=>pdfCalls.push('extension')});

/** Build a real PDF toolbar with deterministic editor operations. @param {boolean} readOnly Preview flag.
 * @pre The registry and DOM fixture are available. @post Viewer receives document events.
 * @returns {object} Viewer. @throws {Error} Fixture or DOM failure.
 */
function pdfViewer(readOnly=false){
  const viewer=new window.PdfAnnotator({readOnly,colors:{highlight_colors:[{id:'yellow',label:'Yellow',hex:'#ffff00'}],
    pen_colors:[{label:'Ink',hex:'#112233'}],pen_widths:[1,2,3]}});
  viewer.root.isConnected=true;viewer.root.hovered=true;
  viewer.undoStack.push({});viewer.redoStack.push({});viewer.renderBar();
  viewer.setTool=id=>pdfCalls.push(id);viewer.undo=()=>pdfCalls.push('undo');viewer.redo=()=>pdfCalls.push('redo');
  viewer.zoom=factor=>pdfCalls.push(factor>1?'zoom-in':'zoom-out');viewer.setScale=scale=>pdfCalls.push(scale===null?'fit':'scale');
  return viewer;
}

/** Send a document keyboard event. @param {string} key Browser key. @param {object} modifiers Modifier flags.
 * @pre Viewer listeners are mounted. @post Listeners see the original event.
 * @returns {object} Event with prevention state. @throws {Error} Dispatch failure.
 */
function pdfKey(key,modifiers={}){
  const event={key,...modifiers,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}};
  for(const listener of pdfListeners.get('keydown'))listener(event);
  return event;
}

const pdf=pdfViewer();
const controlFor=id=>nodes(pdf.bar).find(control=>control.attributes['data-tool-id']===id);
for(const [id,key,modifiers,expected] of [
  ['select','v',{},'select'],['highlight','H',{shiftKey:true},'highlight'],['strikethrough','r',{},'strikethrough'],
  ['replace','t',{},'replace'],['pen','p',{},'pen'],['eraser','e',{},'eraser'],
  ['pdf.undo','z',{metaKey:true},'undo'],['pdf.undo','z',{ctrlKey:true,repeat:true},'undo'],
  ['pdf.redo','Z',{metaKey:true,shiftKey:true},'redo'],['pdf.redo','Z',{ctrlKey:true,shiftKey:true},'redo'],
  ['pdf.redo','y',{ctrlKey:true},'redo'],['pdf.redo','y',{metaKey:true},'redo'],
  ['annotator.zoom-in','+',{shiftKey:true},'zoom-in'],['annotator.zoom-in','+',{},'zoom-in'],
  ['annotator.zoom-in','=',{repeat:true},'zoom-in'],
  ['annotator.zoom-out','-',{},'zoom-out'],['annotator.fit','0',{},'fit'],['test.pdf-shortcut','q',{},'extension'],
]){
  const before=pdfCalls.length;
  Tool.activate(controlFor(id));
  assert.equal(pdfKey(key,modifiers).defaultPrevented,true);
  assert.deepEqual(pdfCalls.slice(before),[expected,expected],id+' dispatches the same action for button and key');
}
const beforeGuard=pdfCalls.length;
for(const tagName of ['INPUT','TEXTAREA','SELECT','DIV']){
  pdfDocument.activeElement={tagName,isContentEditable:tagName==='DIV'};
  assert.equal(pdfKey('h').defaultPrevented,undefined);
  assert.equal(pdfKey('z',{ctrlKey:true}).defaultPrevented,undefined);
}
pdfDocument.activeElement=null;
assert.equal(pdfKey('h',{altKey:true}).defaultPrevented,undefined);
assert.equal(pdfKey('h',{isComposing:true}).defaultPrevented,undefined);
assert.equal(pdfKey('h',{defaultPrevented:true}).defaultPrevented,true);
pdf.root.hovered=false;assert.equal(pdfKey('0').defaultPrevented,undefined);
pdf.root.hovered=true;pdf.exporting=true;assert.equal(pdfKey('0').defaultPrevented,undefined);pdf.exporting=false;
assert.equal(pdfCalls.length,beforeGuard);
const settings=nodes(pdf.bar).find(control=>control.tag==='details');
settings.open=true;
pdfKey('Escape');
assert.equal(settings.open,false);
assert.equal(pdfDocument.activeElement,settings.querySelector('summary'));
pdfDocument.activeElement=null;
const oldMount=pdf.zoomToolbar;
pdf.undoStack=[];pdf.scale=1.25;pdf.doc={numPages:2};pdf.renderBar();
assert.equal(oldMount.activateShortcut({key:'0'}),false,'rerender retires the previous toolbar dispatch');
assert.equal(controlFor('annotator.fit').textContent,'125%');
assert.equal(controlFor('annotator.fit').getAttribute('title'),'Fit to width (0) · 2 pages');
assert.equal(controlFor('pdf.undo').disabled,true);
assert.equal(pdfKey('z',{ctrlKey:true}).defaultPrevented,true,'visible disabled undo reserves its shortcut without invoking it');
assert.equal(pdfCalls.length,beforeGuard);

const archived=pdfViewer(true);
pdfDocument.activeElement=archived.bar;
assert.equal(pdfKey('h').defaultPrevented,undefined,'annotations cannot change in the focused read-only viewer');
assert.equal(pdfKey('z',{ctrlKey:true}).defaultPrevented,undefined);
assert.equal(pdfKey('0').defaultPrevented,true,'read-only zoom remains available');
assert.deepEqual(pdfCalls.slice(beforeGuard),['fit']);
await archived.destroy();await pdf.destroy();
assert.equal(pdfListeners.get('keydown').size,0,'destroy removes the viewer keyboard listeners');
console.log('PASS: PDF toolbar shortcuts preserve aliases, guard typing and read-only history, and clean up on rerender and teardown');
