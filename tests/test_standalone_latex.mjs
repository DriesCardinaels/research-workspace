import {productionModule} from './support/browser-runtime.mjs';
// Source-only LaTeX must use the real existing Workspace shell, split panes and Tools.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
class Element {
  /** @pre DOM fixture. @post Empty node with normal layout/control state. @throws None. */
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.style={};this.events={};this.dataset={};const classes=new Set();this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)};}
  setAttribute(k,v){this.attrs[k]=String(v);if(k.startsWith('data-'))this.dataset[k.slice(5)]=String(v);if(['value','hidden','disabled'].includes(k))this[k]=v;}
  getAttribute(k){return this.attrs[k]??null;}
  removeAttribute(k){delete this.attrs[k];}
  append(...nodes){this.children.push(...nodes);}
  prepend(...nodes){this.children.unshift(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  insertBefore(node,other){this.children.splice(this.children.indexOf(other),0,node);}
  addEventListener(k,fn){(this.events[k]||=[]).push(fn);}
  removeEventListener(){}
  querySelectorAll(selector){return this.children.filter(x=>typeof x==='object').flatMap(x=>[...(selector==='button'&&x.tag==='button'?[x]:[]),...x.querySelectorAll(selector)]);}
  matches(selector){return selector===':popover-open'&&!!this.open;}
  showPopover(){this.open=true;}
  hidePopover(){this.open=false;}
  querySelector(){return null;}
  getBoundingClientRect(){return {width:800,left:0,right:800,bottom:40};}
  get firstChild(){return this.children[0];}
  get lastChild(){return this.children.at(-1);}
  remove(){}
  focus(){}
}
const calls=[];let response,pending;
let active;
let editorKeys;
const CodeMirror=(_host, {extraKeys})=>{editorKeys=extraKeys;return {on(){},off(){},setOption(){},getOption(){return false;},getDoc:()=>active,swapDoc:doc=>{active=doc;},refresh(){},getSelection:()=>'',getValue:()=>active?.getValue()||'',clearGutter(){},operation:fn=>fn(),getScrollInfo:()=>({left:0,top:0}),getCursor:()=>({line:0,ch:0})};};
CodeMirror.Doc=text=>({getValue:()=>text,getCursor:()=>({line:0,ch:0}),setCursor(){}});
class PdfAnnotator {
  constructor(options){this.options=options;this.root=new Element('pdf');this.scroller={scrollTop:0,scrollHeight:100};this.scale=1;this.pages=[];calls.push(['pdf',options.pdfUrl]);}
  async open(){calls.push('open-pdf');}
  async destroy(){calls.push('destroy-pdf');}
  relayout(){}
  setScale(){}
}
const window={DraftMatch:{},addEventListener(){},removeEventListener(){},innerWidth:1000};
const context=vm.createContext({window,document:{createElement:tag=>new Element(tag),addEventListener(){},removeEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},CodeMirror,PdfAnnotator,setTimeout,clearTimeout,requestAnimationFrame:fn=>fn(),console,ResizeObserver:class{observe(){}disconnect(){}}});
for (const name of ['toolbar','file-types','workspace','latex-source-session']) vm.runInContext(productionModule(name), context);
context.EditorTools=window.EditorTools;
const sourceStatus={linked:false,source_only:true,selected:'main.tex',main:'main.tex',files:['main.tex','sections/intro.tex','references.bib'],notes:[],changes:[],builds:[],base_number:0,draft_pdf:false};
/** @pre Isolated routes. @post Only source routes are called; no PDF is needed to open. @return Workspace. */
function create(){const options={base:'/api/projects/one',api:async(url,options={})=>{
 const path=new URL(url,'http://localhost').searchParams.get('path');
 calls.push([url,options.method||'GET',options.body&&JSON.parse(options.body)]);
 if(url.includes('/latex/source'))return {...sourceStatus,selected:path,draft_pdf:!!response?.ok&&!response.linked,document:response?.document};
 if(url.includes('/text-file'))return {file:path,text:'source',sha:'sha'};
 if(url.includes('/latex/citations'))return {entries:[],problems:[],bib_files:[],duplicates:[],missing_bib:[]};
 if(url.endsWith('/latex/compile'))return pending?await pending:response;
 throw new Error('Unexpected route '+url);
},message:message=>calls.push(['message',message]),action:command=>command(),onLinked:async result=>calls.push(['linked',result.document.id])};
const session=new window.LatexSourceSession(options);const ws=new window.Workspace({...options,sourceSession:session,token:'token',colors:{}});
// Unrelated text analysis and review painting are covered by their own suites.
for(const name of ['refreshPaper','applyMarks','refreshCiteMarks','renderReview','updateWordCount','setSourceMode','loadCitations'])ws[name]=async()=>{};
ws.readingOrder=async()=>['main.tex'];
return ws;}
const editor=create();await editor.openFile('main.tex');
const standaloneTarget=editor.getTabTarget('main.tex');
assert.equal(standaloneTarget.scope,'standalone');
assert.equal(standaloneTarget.sourceDocument,null);
assert.equal(standaloneTarget.fileType,'latex');
assert.equal(standaloneTarget.capabilities.compile,true);
const header=new Element('nav');
editor.root.isConnected=true;let measured=0;
const refresh=editor.cm.refresh;editor.cm.refresh=()=>{assert.equal(editor.root.isConnected,true);measured++;refresh();};
await editor.mount({headerSlot:header});
assert.ok(measured>0,'first visible frame must measure the source editor after attachment');
assert.equal(header.firstChild,editor.headerTools,'layout Tools belong in the shared document header');
assert.ok(editor instanceof window.Workspace,'source must use the existing editor');
assert.equal(editor.root.className,'ws');assert.equal(editor.left.className,'ws-left');assert.equal(editor.right.className,'ws-right');assert.equal(editor.split.className,'ws-split');
assert.equal(editor.view,'both');assert.equal(editor.left.hidden,false);assert.equal(editor.right.hidden,false);assert.equal(editor.split.hidden,false);
assert.equal(editor.file,'main.tex');assert.equal(editor.pdf,undefined,'split preview exists before a PDF does');
const [reviewTools, buildTools, sourceTools] = editor.toolbars.map(toolbar=>toolbar.element);
const [compileControls] = buildTools.children[0].children;
const [recompile, compileArrow] = compileControls.children;
const [comment] = sourceTools.children[1].children;
assert.equal(recompile.disabled,false);
assert.equal(compileArrow.disabled,true);
assert.equal(comment.disabled,true);
assert.ok(reviewTools.children.every(wrapper=>wrapper.children[0].disabled));
assert.ok(editor.toolbars.length>=3,'existing source, build and action Tools are mounted');
assert.equal(calls.some(call=>Array.isArray(call)&&call[0].endsWith('/latex/compile')),false);
await window.EditorTools.Tool.activate(editor.viewSwitch.children[0]);assert.equal(editor.right.hidden,true);
assert.equal(buildTools.hidden,true);assert.equal(sourceTools.hidden,false);
const actualCompile = editor.compile;
let keyboardCompiles = 0;
editor.compile = () => { keyboardCompiles++; };
await editorKeys['Ctrl-Enter']();
await editorKeys['Cmd-Enter']();
assert.equal(keyboardCompiles,2,'Recompile keyboard commands work in the source layout');
editor.compile = actualCompile;
let standaloneComments = 0;
editor.commentFromSource = () => { standaloneComments++; };
await editorKeys['Ctrl-Alt-M']();
assert.equal(standaloneComments,0,'source-only commenting stays disabled from the keyboard');
await window.EditorTools.Tool.activate(editor.viewSwitch.children[2]);assert.equal(editor.left.hidden,true);
assert.equal(buildTools.hidden,false);assert.equal(sourceTools.hidden,true);
await window.EditorTools.Tool.activate(editor.viewSwitch.children[1]);assert.equal(editor.right.hidden,false);assert.equal(editor.left.hidden,false);
// Saving remains the existing Workspace operation; build order and linked transition are preserved.
editor.saveAll=async()=>calls.push('save');response={ok:false,errors:['build failed'],log:'failure'};calls.length=0;await editor.compile();assert.equal(calls[0],'save');assert.equal(editor.pdf,undefined);assert.equal(editor.compiling,null);
response={ok:true,linked:false,document:{id:'paper'},seconds:1};calls.length=0;await editor.compile();assert.equal(calls[0],'save');assert.ok(calls.some(call=>call[0]==='pdf'&&call[1].includes('/documents/paper/source-preview')));assert.equal(editor.pdfPane.children[0],editor.pdf.root,'compiled output uses the existing PDF pane');
await editor.openFile('sections/intro.tex');
await editor.openFile('main.tex');
editor.setTabPinned('sections/intro.tex',true);
/** Get the actual standalone menu item. @pre File is open. @post Selection is unchanged.
 * @returns {Element} Compile control. @throws {Error} Menu creation failure.
 */
function compileItem(file) {
  editor.openTabMenu(file,40,50);
  return editor.root.children.at(-1).children[0].children[0].children[0];
}
const introCompile=compileItem('sections/intro.tex');
assert.equal(introCompile.textContent,'Compile document');
response={ok:true,linked:false,main:'main.tex',document:{id:'paper'},seconds:1};
calls.length=0;
await window.EditorTools.Tool.activate(introCompile);
assert.deepEqual(calls.slice(0,2),['save',['/api/projects/one/latex/compile','POST',{path:'sections/intro.tex',link:false}]]);
assert.equal(editor.file,'main.tex');assert.equal(editor.isTabPinned('sections/intro.tex'),true);
const lastPdf=editor.pdf;
response={ok:false,errors:['build failed'],log:'failure'};
await window.EditorTools.Tool.activate(compileItem('sections/intro.tex'));
assert.equal(editor.pdf,lastPdf,'failed tab builds keep the previous standalone PDF');
assert.equal(editor.file,'main.tex');assert.equal(editor.isTabPinned('sections/intro.tex'),true);
response={ok:true,linked:true,document:{id:'paper'},file:'main.tex'};calls.length=0;await editor.compile();assert.ok(calls.some(call=>call[0]==='linked'));
editor.reconnect('/api/projects/two');response={ok:false,errors:[],log:'failure'};calls.length=0;await editor.compile();assert.ok(calls.some(call=>call[0]==='/api/projects/two/latex/compile'));
await editor.destroy();
// Linked workspaces render their shell before the PDF arrives.
const linked=create(), linkedHeader=new Element('nav');
let placements=0;
linkedHeader.replaceChildren=(...children)=>{placements++;linkedHeader.children=children;};
linked.o.headerSlot=linkedHeader;
linked.root.isConnected=true;
linked.openFile=async()=>{};
let finishPdf;
const delayedPdf=new Promise(resolve=>{finishPdf=resolve;});
linked.loadPdf=()=>delayedPdf;
const opening=linked.open({...sourceStatus,linked:true,source_only:false,draft_pdf:true});
assert.ok(linked.headerTools,'linked workspace rendered its controls synchronously');
assert.equal(linkedHeader.firstChild,linked.headerTools,'the first render puts the controls in the header');
assert.ok(!linked.root.children.includes(linked.headerTools),'no temporary layout controls row');
finishPdf();await opening;await linked.mount();
assert.equal(placements,1,'mount measures the workspace without moving the controls');
const [, linkedBuild, linkedSource] = linked.toolbars.map(toolbar=>toolbar.element);
const linkedCompile = linkedBuild.children[0].children[0].children[0];
const linkedComment = linkedSource.children[1].children[0];
const toolbarCalls = [];
linked.compile = () => toolbarCalls.push('compile');
linked.commentFromSource = () => toolbarCalls.push('comment');
await window.EditorTools.Tool.activate(linkedCompile);
await editorKeys['Cmd-Enter']();
await window.EditorTools.Tool.activate(linkedComment);
await editorKeys['Cmd-Alt-M']();
assert.deepEqual(toolbarCalls,['compile','compile','comment','comment'],'linked buttons and CodeMirror shortcuts share registered actions');
await linked.destroy();
// Closing while a build runs cannot reopen a view or replace a new workspace.
response=undefined;const closed=create();await closed.openFile('main.tex');closed.saveAll=async()=>{};let release;pending=new Promise(resolve=>{release=resolve;});const build=closed.compile();await Promise.resolve();await closed.destroy();calls.length=0;release({ok:true,linked:true,document:{id:'paper'}});await build;assert.equal(calls.length,0);
console.log('PASS: source-only LaTeX reuses the existing Workspace, split panes, toolbar, compile lifecycle and PDF renderer');
