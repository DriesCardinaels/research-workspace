import {Element,createDocument} from './support/pane-dom.mjs';
// Exercise explorer event routing with real controller and Tool dispatch.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {withPaneRuntime as withToolRuntime} from './support/tool-runtime.mjs';
import {productionModule} from './support/browser-runtime.mjs';

const document=createDocument();
const clipboard=[];
const context=vm.createContext({document,AbortController,console,innerWidth:1000,innerHeight:800,
  navigator:{clipboard:{writeText:async path=>clipboard.push(path)}}});
const menuSelector='button:not(:disabled):not([hidden], [hidden] *)';
const query=Element.prototype.querySelectorAll, matches=Element.prototype.matches;
Element.prototype.querySelectorAll=function(selector){
  if(selector!==menuSelector)return query.call(this,selector);
  return this.children.filter(child=>!child.hidden).flatMap(child=>[
    ...(child.tag==='button'&&!child.disabled?[child]:[]),...child.querySelectorAll(selector),
  ]);
};
Element.prototype.matches=function(selector){return selector===':popover-open'?this.open:matches.call(this,selector);};
Element.prototype.showPopover=function(){this.open=true;};
Element.prototype.hidePopover=function(){this.open=false;};
document.removeEventListener=()=>{};
vm.runInContext(productionModule('file-types'),context);
vm.runInContext(withToolRuntime(readFileSync(new URL('../static/explorer.js',import.meta.url),'utf8')),context);
const buttons=()=>document.body.children.at(-1).children[0].children.filter(item=>!item.hidden).map(item=>item.children[0]);
const labels=()=>buttons().map(button=>button.textContent||button.children[0]?.textContent);
const calls=[];let pending,fail=false;
const explorer=new context.ProjectExplorer({action:fn=>pending=fn(),create:(...args)=>calls.push(['create',...args]),reveal:entry=>calls.push(['reveal',entry]),directories:()=>[{parent:'',label:'Project root'},{parent:'target',label:'target'}],change:async(...args)=>{calls.push(args);if(fail)throw Error('Conflict');}});
const source={project:'p',path:'folder/note.tex',name:'note.tex',owner:null,folder:false},target={project:'p',path:'target',name:'target',owner:null,folder:true};
const wrapper=new Element('div'),file=new Element('button');wrapper.append(file);explorer.bind(file,source);
const event=()=>({preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},dataTransfer:{setData(){}}});
const menuEvent=event();file.oncontextmenu({...menuEvent,clientX:20,clientY:30});
assert.deepEqual(labels(),['Show in Finder','Duplicate','Rename…','Move to Folder…','Copy Relative Path','Delete…']);
context.EditorTools.Tool.activate(buttons()[1]);await pending;
assert.deepEqual(calls.at(-1),[source,'duplicate',undefined]);
assert.equal(wrapper.children[1].attributes['aria-label'],'Actions for note.tex');
const rootEntry={...target,path:'',name:'Project root'},rootRow=new Element('div');explorer.bind(rootRow,rootEntry);
assert.equal(rootRow.children[0].attributes['aria-label'],'Actions for Project root');
explorer.openMenu(rootEntry,20,30);
assert.deepEqual(labels(),['New File…','New Folder…','Show in Finder']);
explorer.openMenu(target,20,30);
assert.equal(labels().includes('Duplicate'),false,'folders cannot be duplicated');
explorer.openMenu(rootEntry,20,30);
context.EditorTools.Tool.activate(buttons()[2]);await pending;
assert.equal(calls.at(-1)[0],'reveal');assert.equal(calls.at(-1)[1].path,'');
const deleteRootEvent={...event(),key:'Delete'};rootRow.onkeydown(deleteRootEvent);
assert.equal(deleteRootEvent.prevented,undefined,'root cannot be deleted by keyboard');
explorer.openMenu({...source,path:'',document:'review'},20,30);
assert.deepEqual(labels(),['Show in Finder'],'managed snapshots support reveal only');
const folder=new Element('summary');explorer.bind(folder,target);
file.ondragstart(event());const over=event();folder.ondragover(over);assert.equal(over.dataTransfer.dropEffect,'move');
folder.ondrop(event());await pending;assert.equal(calls.at(-1)[2],'target/note.tex');
assert.equal(explorer.canDrop({...target,path:'a'}, {...target,path:'a/child'}),false);
assert.equal(explorer.canDrop(source,{...target,owner:'other'}),false);
assert.equal(explorer.canDrop(source,{...target,project:'other'}),false);
assert.equal(explorer.canDrop(source,{...target,path:'folder'}),false);
await explorer.edit(source,'rename');let dialog=document.body.children.at(-1),form=dialog.children[0];
const input=form.querySelector('input');input.value='renamed.tex';await form.events.submit(event());
assert.equal(calls.at(-1)[2],'folder/renamed.tex');assert.equal(dialog.open,false);
fail=true;await explorer.edit(source,'delete');dialog=document.body.children.at(-1);form=dialog.children[0];await form.events.submit(event());
assert.equal(dialog.open,true);assert.equal(form.querySelector('[role=alert]').textContent,'Conflict');
console.log('PASS: explorer menu, left-click control, drag routing, cycle/root checks, rename and recoverable dialog errors');
// Verify the real application's save boundary precedes every filesystem request.
const nodes=new Map();document.documentElement={dataset:{}};
document.getElementById=id=>{if(!nodes.has(id))nodes.set(id,new Element('div'));return nodes.get(id);};
context.localStorage={getItem:()=>null,removeItem(){}};
vm.runInContext(readFileSync(new URL('../static/app.js',import.meta.url),'utf8').split("window.addEventListener('beforeunload'")[0],context);
vm.runInContext(`
project={id:'p',folder:'/project'};globalThis.order=[];
flush=async()=>order.push('flush');draftView={unsaved:true,saveAll:async()=>{order.push('save');draftView.unsaved=false;}};
leaveDeskFile=async()=>order.push('leave');renderProjects=()=>{};renderProjectOverview=()=>{};
api=async(path,options)=>{order.push('api');globalThis.payload=JSON.parse(options.body);return {destination:payload.destination};};
refresh=async()=>order.push('refresh');message=()=>{};
`,context);
context.entry=source;
await vm.runInContext(`projectExplorer().change(entry,'move','target/note.tex')`,context);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(order)',context)),['flush','save','leave','api','refresh']);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(payload)',context)),{path:'folder/note.tex',operation:'move',destination:'target/note.tex',source_document:null});
vm.runInContext(`order=[];draftView.unsaved=true;`,context);
await vm.runInContext(`projectExplorer().change(entry,'duplicate')`,context);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(order)',context)),['flush','save','api','refresh'],'duplicate saves pending edits without closing the active editor');
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(payload)',context)),{path:'folder/note.tex',operation:'duplicate',source_document:null});
vm.runInContext(`order=[];flush=async()=>{throw Error('Unsaved edits');};`,context);
await assert.rejects(vm.runInContext(`projectExplorer().change(entry,'delete')`,context),/Unsaved edits/);
assert.equal(vm.runInContext('order.length',context),0,'failed saves cannot close the view or mutate disk');
console.log('PASS: real application saves before mutation and failed saves prevent all disk requests');

// Native file drops and folder actions must retain the exact import destination.
const imported=[],selected=[];
const importExplorer=new context.ProjectExplorer({action:fn=>pending=fn(),
  import:(entry,files)=>imported.push({entry,files}),select:entry=>selected.push(entry)});
const destinationRow=document.createElement('summary');importExplorer.bind(destinationRow,target);
destinationRow.onclick();assert.equal(selected[0].path,'target');
const nativeDrag=event();nativeDrag.dataTransfer.types=['Files'];destinationRow.ondragover(nativeDrag);
assert.equal(nativeDrag.dataTransfer.dropEffect,'copy');assert.equal(nativeDrag.stopped,true);
const nativeDrop=event();nativeDrop.dataTransfer.files=[{name:'paper.pdf'},{name:'notes.md'}];
destinationRow.ondrop(nativeDrop);await pending;
assert.equal(imported[0].entry.path,'target');assert.equal(imported[0].files[0].name,'paper.pdf');
assert.equal(nativeDrop.stopped,true,'folder imports cannot bubble into root imports');
importExplorer.openMenu(target,20,30);
const importAction=buttons().find(button=>button.attributes['data-tool-id']==='explorer.import');
assert.ok(importAction);context.EditorTools.Tool.activate(importAction);await pending;
assert.equal(imported[1].entry.path,'target');assert.equal(imported[1].files,undefined);
console.log('PASS: native folder drops, folder selection and context-menu imports preserve their destination');

// Existing archive-only PDFs must expose the same actions as ordinary disk files.
vm.runInContext(`
  navigationIcon=()=>document.createElement('span');fileBadge=()=>document.createElement('span');
  globalThis.pdfTree=document.createElement('div');
  appendTree(pdfTree,[{kind:'pdf',name:'book.pdf',path:'book.pdf',document:'review'}],project,'p',null);
  flush=async()=>{};
`,context);
const legacyPdf=vm.runInContext('pdfTree.children[0].children[0]',context);
assert.equal(legacyPdf.draggable,true,'existing managed PDFs cannot remain locked in the tree');
assert.equal(legacyPdf.getAttribute('data-tooltip-delay'),'1500','file labels use a deliberate hover delay');
legacyPdf.oncontextmenu({...event(),clientX:20,clientY:30});
assert.deepEqual(labels(),
  ['Show in Finder','Duplicate','Rename…','Move to Folder…','Copy Relative Path','Delete…']);
await vm.runInContext(`projectExplorer().change({project:'p',path:'book.pdf',name:'book.pdf',owner:null,document:'review'},'duplicate')`,context);
assert.equal(vm.runInContext('payload.operation',context),'duplicate');
assert.equal(vm.runInContext('payload.document',context),'review','legacy PDF duplicates must identify the archive review');
await vm.runInContext(`projectExplorer().change({project:'p',path:'book.pdf',name:'book.pdf',owner:null,document:'review'},'move','books/book.pdf')`,context);
assert.equal(vm.runInContext('payload.document',context),'review','moves must identify the archive review to preserve history');
assert.equal(vm.runInContext('payload.destination',context),'books/book.pdf');
console.log('PASS: legacy PDFs support dragging, rename, move and delete with review-aware mutation routing');

// Tree and tab dispatch share the same command and keep editor and disk paths distinct.
context.window.DraftMatch={};
vm.runInContext(productionModule('workspace'),context);
await vm.runInContext(`
  globalThis.buildCalls=[];globalThis.tree=document.createElement('div');document.body.append(tree);
  current={id:'linked'};
  draftView=new window.Workspace({base:'/api/projects/p/documents/linked/draft',doc:current,action:fn=>fn()});
  draftView.tabs.push('main.tex','chapters/appendix.tex');draftView.file='main.tex';
  draftView.setTabPinned('chapters/appendix.tex',true);
  draftView.compileActiveFile=async opts=>buildCalls.push(opts.file);
  appendTree(tree,[{kind:'file',type:'tex',name:'appendix.tex',path:'paper/chapters/appendix.tex',
    source_document:'linked',source_path:'chapters/appendix.tex'}],project,'p',null);
`,context);
const linkedRow=vm.runInContext('tree.children[0].children[0]',context);
linkedRow.oncontextmenu({...event(),clientX:20,clientY:30});
const compileId='latex.compile-tab',copyId='file.copy-path';
const byId=id=>buttons().find(button=>button.attributes['data-tool-id']===id);
assert.equal(byId(compileId).textContent,'Compile file preview');
await context.EditorTools.Tool.activate(byId(compileId));
assert.equal(vm.runInContext('buildCalls[0]',context),'chapters/appendix.tex');
assert.equal(vm.runInContext('draftView.file',context),'main.tex','tree compile does not activate a matching open tab');
assert.equal(vm.runInContext(`draftView.isTabPinned('chapters/appendix.tex')`,context),true);
linkedRow.oncontextmenu({...event(),clientX:20,clientY:30});
await context.EditorTools.Tool.activate(byId(copyId));
assert.equal(clipboard.at(-1),'paper/chapters/appendix.tex','tree copy uses the project-relative disk path');
const tabTool=id=>vm.runInContext(`draftView.openTabMenu('chapters/appendix.tex',20,30);
  draftView.root.children.at(-1).children[0].children.find(item=>item.children[0].getAttribute('data-tool-id')===${JSON.stringify(id)}).children[0]`,context);
await context.EditorTools.Tool.activate(tabTool(compileId));
await context.EditorTools.Tool.activate(tabTool(copyId));
assert.equal(vm.runInContext('buildCalls[1]',context),vm.runInContext('buildCalls[0]',context));
assert.equal(clipboard.at(-1),'chapters/appendix.tex','tab copy uses its source-root-relative path');

linkedRow.oncontextmenu({...event(),clientX:20,clientY:30});
const staleCopy=byId(copyId);
linkedRow.remove();
await context.EditorTools.Tool.activate(staleCopy);
assert.equal(clipboard.length,2,'a removed row cannot dispatch a stale action');

await vm.runInContext(`
  globalThis.opened=[];
  openDocument=async(doc,options)=>{
    opened.push({id:doc.id,buildOnOpen:options.buildOnOpen});current=doc;
    draftView=new window.Workspace({base:'/api/projects/p/documents/'+doc.id+'/draft',doc,action:fn=>fn()});
    draftView.status={linked:true};
    draftView.openFile=async file=>{draftView.tabs.push(file);draftView.file=file;};
    draftView.compileActiveFile=async ({file})=>buildCalls.push(doc.id+':'+file);
  };
  rememberFile=()=>{};
  tree.replaceChildren();
  appendTree(tree,[{kind:'file',type:'tex',name:'appendix.tex',path:'other/chapters/appendix.tex',
    source_document:'other-linked',source_path:'chapters/appendix.tex'}],project,'p',null);
`,context);
vm.runInContext('tree.children[0].children[0]',context).oncontextmenu({...event(),clientX:20,clientY:30});
await context.EditorTools.Tool.activate(byId(compileId));
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(opened)',context)),[{id:'other-linked',buildOnOpen:false}]);
assert.equal(vm.runInContext('buildCalls.at(-1)',context),'other-linked:chapters/appendix.tex');

vm.runInContext(`
  draftView=null;current=null;independentEditorKind='standalone-source';
  textView={getTabTarget:file=>({file,scope:'standalone',sourceDocument:null}),
    compileTab:async target=>buildCalls.push('standalone:'+target.file)};
  tree.replaceChildren();
  appendTree(tree,[{kind:'file',type:'tex',name:'main.tex',path:'standalone/main.tex'},
    {kind:'file',type:'bib',name:'refs.bib',path:'standalone/refs.bib'}],project,'p',null);
`,context);
vm.runInContext('tree.children[0].children[0]',context).oncontextmenu({...event(),clientX:20,clientY:30});
assert.equal(byId(compileId).textContent,'Compile document');
await context.EditorTools.Tool.activate(byId(compileId));
assert.equal(vm.runInContext('buildCalls.at(-1)',context),'standalone:standalone/main.tex');
vm.runInContext('tree.children[1].children[0]',context).oncontextmenu({...event(),clientX:20,clientY:30});
assert.equal(byId(compileId),undefined,'a bibliography has no explorer compile command');
console.log('PASS: same registered compile and copy actions in tree and tab menus, exact linked paths and stale row protection');
