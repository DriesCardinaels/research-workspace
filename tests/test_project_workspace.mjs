// Project-level PDF pairing uses native document buffers and public host capabilities.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {withBuiltInTools} from './support/tool-runtime.mjs';
import {productionModule} from './support/browser-runtime.mjs';
/** Minimal host DOM. Pre: trusted element tag. Post: lifecycle/state changes remain observable. */
function element(tag='div') {
 const attributes=new Map(),classes=new Set(),events=new Map();
 const node={tagName:tag.toUpperCase(),children:[],dataset:{},style:{setProperty(){}},value:'',isConnected:false,
  classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},
  setAttribute(name,value){attributes.set(name,value);},getAttribute:name=>attributes.get(name),
  addEventListener:(name,callback)=>events.set(name,callback),removeEventListener(){},
  append(...nodes){for(const child of nodes){child.remove?.();child.parent=this;this.children.push(child);}},
  replaceChildren(...nodes){this.children=[];this.append(...nodes);},remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);},
  dispatch:(name,event={})=>events.get(name)?.({target:node,...event}),cloneNode:()=>element(tag),
  matches:selector=>selector===':popover-open' && !!node.open,
  showPopover:()=>{node.open=true;},hidePopover:()=>{node.open=false;},
  getBoundingClientRect:()=>({width:200,height:200}),querySelector:()=>null,focus(){}};
 return node;
}
const document={createElement:element,createElementNS:(_ns,tag)=>element(tag),documentElement:{},body:element(),addEventListener(){},removeEventListener(){}};
const closePrompts=[];
let discard=false;
const context=vm.createContext({window:{document,innerWidth:800,innerHeight:600,addEventListener(){}},document,navigator:{userAgent:'',platform:''},localStorage:{getItem:()=>null},URLSearchParams,AbortController,setTimeout,clearTimeout,requestAnimationFrame:callback=>setTimeout(callback,0),confirm:prompt=>{closePrompts.push(prompt);return discard;}});
const load=path=>vm.runInContext(readFileSync(new URL('../static/'+path,import.meta.url),'utf8'),context);
load('vendor/codemirror/codemirror.min.js');
vm.runInContext(withBuiltInTools(readFileSync(new URL('../static/toolbar.js',import.meta.url),'utf8')),context);
const {Doc:nativeDoc, defineMode}=context.CodeMirror, editors=[];
context.CodeMirror=Object.assign((container)=>{
 let doc=nativeDoc('');const wrapper=element();container.append(wrapper);
 const editor={getDoc:()=>doc,swapDoc:value=>{doc=value;},setOption(name,value){this[name]=value;},on(){},refresh(){},focus(){},getWrapperElement:()=>wrapper};editors.push(editor);return editor;
},{Doc:nativeDoc,defineMode});
vm.runInContext(productionModule('file-types'),context);
load('text-editor.js');load('features/notes/sources.js');
load('features/diagrams/diagram.js');
context.window.TextPreviews.register('markdown',()=>({label:'README preview',element:element(),update(){},dispose(){this.element.remove();}}));
context.window.TextEditorViews.register('text',()=>({mode:'note',mount:async()=>{},dispose(){}}));
const previews=[];
context.window.NotePdfPreview={create:initial=>{
 let current=initial;
 const preview={id:'note-pdf',label:'Source PDF',element:element(),viewLabels:{edit:'Notes',split:'Both',preview:'PDF'},targets:[],updates:[],
  update:text=>preview.updates.push(text),show:async target=>preview.targets.push(target),rebind:next=>{current=next;preview.rebound=current.session.file;},dispose:()=>{preview.disposed=true;preview.element.remove();}};
 previews.push(preview);return preview;
}};
const texts=new Map([['chapter-1.txt','First note without any file links'],['chapter-2.txt','Second note'],['readme.md','Readme']]),writes=[],errors=[];
let saveGate;
const base='/api/projects/'+'a'.repeat(32),pdfBase=base+'/documents/'+'b'.repeat(32);
let catalog=[{target:{path:'book.pdf',sourceDocument:null},entry:{name:'book.pdf'},label:'Book / book.pdf',pdf:true,resolvePdf:async()=>pdfBase}];
const host=new context.window.TextWorkspace({base,api:async(url,options)=>{
 const data=options?JSON.parse(options.body):null,path=data?.path||new URL(url,'http://localhost').searchParams.get('path');
 if(data){await saveGate;writes.push(data);texts.set(path,data.text);}return {file:path,text:texts.get(path),sha:'revision'};
},message:error=>errors.push(error),capabilities:()=>({listProjectSources:async()=>catalog,pdfSourceColors:{}})});
await host.openFile('chapter-1.txt');host.root.isConnected=true;await host.mount();
assert.equal(previews.length,1,'sole project PDF opens without any written file/quote link');
assert(previews[0].targets[0].href.startsWith(pdfBase));assert.equal(writes.length,0);
const firstDoc=editors[0].getDoc();firstDoc.replaceRange(' edited',{line:0,ch:firstDoc.getLine(0).length});
await host.openFile('chapter-2.txt');assert.equal(previews.length,1,'PDF remains open when switching notes');
assert.equal(previews[0].rebound,'chapter-2.txt');assert(!previews[0].disposed);
await host.openFile('chapter-1.txt');assert.equal(editors[0].getDoc(),firstDoc,'returning to a note retains its native buffer and undo history');
assert(editors[0].getDoc().getValue().endsWith(' edited'));assert(host.unsaved);assert.equal(writes.length,0);
const picker=host.root.children[2].children[0].children[0],select=picker.children[1];
select.value='';await select.dispatch('change');assert(previews[0].disposed,'None closes PDF without touching unsaved notes');
assert.equal(previews.length,1,'an explicitly cleared PDF is not automatically reopened');
assert.equal(writes.length,0);assert(host.unsaved);
await host.openFile('readme.md');
const tabs=host.root.children[1];
const close=path=>tabs.children.find(tab=>tab.children[1].getAttribute('aria-label')==='Close '+path).children[1].dispatch('click');
await close('chapter-2.txt');
assert.equal(host.file,'readme.md','closing an inactive tab leaves the active file open');
await close('readme.md');
assert.equal(editors[0].getDoc(),firstDoc,'closing the active tab selects the neighbor without losing its history');
await close('chapter-1.txt');
assert.equal(closePrompts.length,1);assert(host.unsaved,'canceling a dirty close preserves the buffer');

let finishSave;
saveGate=new Promise(resolve=>{finishSave=resolve;});
const saving=host.saveAll(), closing=close('chapter-1.txt');
assert.equal(host.file,'chapter-1.txt','closing waits for the pending save');
finishSave();await Promise.all([saving,closing]);
assert.equal(closePrompts.length,1,'a completed save closes without a discard prompt');
assert.equal(host.file,undefined);assert.equal(tabs.children.length,0);assert(editors[0].readOnly);
await host.openFile('chapter-1.txt');
assert.notEqual(editors[0].getDoc(),firstDoc,'a closed note reopens from disk in a new buffer');
assert(editors[0].getDoc().getValue().endsWith(' edited'));assert(!editors[0].readOnly);
editors[0].getDoc().replaceRange('discard me',{line:0,ch:0});
discard=true;await close('chapter-1.txt');assert.equal(host.file,undefined);
assert.equal(writes.length,1,'confirming discard does not persist changes');
host.destroy();
// Several source PDFs are listed automatically; the workspace never guesses among them.
const otherPdfBase=base+'/documents/'+'c'.repeat(32);
catalog=[...catalog,{...catalog[0],target:{path:'other.pdf',sourceDocument:null},entry:{name:'other.pdf'},label:'Other PDF',resolvePdf:async()=>otherPdfBase}];
const multi=new context.window.TextWorkspace({base,api:async()=>({file:'chapter-2.txt',text:'Unlinked note',sha:'one'}),message:error=>errors.push(error),capabilities:()=>({listProjectSources:async()=>catalog,pdfSourceColors:{}})});
const previewCount=previews.length;
await multi.openFile('chapter-2.txt');multi.root.isConnected=true;await multi.mount();
assert.equal(previews.length,previewCount,'multiple PDFs wait for a choice');
const multiSelect=multi.root.children[2].children[0].children[0].children[1];assert.equal(multiSelect.children.length,3,'every project PDF appears automatically');
multiSelect.value='1';await multiSelect.dispatch('change');assert.equal(previews.length,previewCount+1);assert.equal(previews.at(-1).targets[0].name,'other.pdf');
multi.setPreviewMode('preview');
assert(multi.root.children[2].children[0].hidden,'PDF-only mode hides the source pane');
const previewTabs=multi.root.children[1];
await previewTabs.children[0].children[1].dispatch('click');
assert.equal(multi.file,undefined,'the tab strip can close the active note in PDF-only mode');
multi.destroy();assert.equal(errors.length,0);

const sources=new Map([['notes.txt','Field notes'],['flowchart.mmd','flowchart LR\n  A --> B'],['README.md','# Guide']]);
let catalogReads=0;
const switching=new context.window.TextWorkspace({base,
 api:async(url,options)=>{
   assert.equal(options,undefined,'switching tabs must not save edits');
   const file=new URL(url,'http://localhost').searchParams.get('path');
   return {file,text:sources.get(file),sha:'one'};
 },message:error=>errors.push(error),capabilities:()=>({listProjectSources:async()=>{catalogReads++;return catalog;}}),
});
await switching.openFile('notes.txt');switching.root.isConnected=true;await switching.mount();
const switchingEditor=editors.at(-1), noteDoc=switchingEditor.getDoc();
const content=switching.root.children[2], projectPicker=content.children[0].children[0];
const previewTitle=content.children[2].children[0];
noteDoc.replaceRange(' pending',{line:0,ch:11});
assert.equal(switching.canPreviewProjectPdf,true);
const projectSelect=projectPicker.children[1];
projectSelect.value='1';await projectSelect.dispatch('change');
const selectedPdf=previews.at(-1);
switching.setPreviewMode('edit');
const readsWithNote=catalogReads;

await switching.openFile('flowchart.mmd');
assert.equal(switching.canPreviewProjectPdf,false);
assert.equal(projectPicker.hidden,true);
assert.equal(selectedPdf.disposed,true,'a Mermaid tab releases the note PDF and owns its preview');
assert.equal(previewTitle.textContent,'Diagram preview');
assert.throws(()=>switching.previewProjectPdf(otherPdfBase+'/original#page=1&kind=context'),/cannot preview a PDF/);
const diagramDoc=switchingEditor.getDoc();
diagramDoc.replaceRange(' --> C',{line:1,ch:9});
switching.setPreviewMode('preview');

await switching.openFile('README.md');
assert.equal(switching.canPreviewProjectPdf,false);
assert.equal(projectPicker.hidden,true);
assert.equal(previewTitle.textContent,'README preview');
assert.equal(catalogReads,readsWithNote,'native previews do not load the project PDF picker');
switching.setPreviewMode('edit');

await switching.openFile('notes.txt');
assert.equal(switching.canPreviewProjectPdf,true);
assert.equal(previewTitle.textContent,'Source PDF');
assert.equal(previews.at(-1).targets[0].href,selectedPdf.targets[0].href,'the explicitly paired PDF returns even with multiple candidates');
assert.equal(content.dataset.view,'edit','the note restores its notes-only layout');
assert.equal(switchingEditor.getDoc(),noteDoc);
assert.equal(noteDoc.getValue(),'Field notes pending');
noteDoc.undo();assert.equal(noteDoc.getValue(),'Field notes');
noteDoc.redo();assert.equal(noteDoc.getValue(),'Field notes pending');
await switching.openFile('flowchart.mmd');
assert.equal(content.dataset.view,'preview','the diagram restores its preview-only layout');
assert.equal(switchingEditor.getDoc(),diagramDoc);
assert.equal(diagramDoc.getValue(),'flowchart LR\n  A --> B --> C');
await switching.openFile('README.md');
assert.equal(content.dataset.view,'edit','Markdown restores its source-only layout');
assert.equal(switching.unsaved,true);
switching.destroy();assert.equal(errors.length,0);
console.log('PASS: project PDF pairing respects file providers and restores separate previews, layouts and native undo history');

const reads=new Map();
const parallel=new context.window.TextWorkspace({base,api:url=>new Promise(resolve=>{
 const path=new URL(url,'http://localhost').searchParams.get('path');
 assert(!reads.has(path),'opening the same file twice shares its pending read');
 reads.set(path,()=>resolve({file:path,text:path,sha:'one'}));
}),message:error=>errors.push(error)});
const first='long/project/chapters/chapter-7.txt', second='long/project/chapters/chapter-8.txt';
const openFirst=parallel.openFile(first), openSecond=parallel.openFile(second), reopenSecond=parallel.openFile(second);
reads.get(second)();await Promise.all([openSecond,reopenSecond]);
reads.get(first)();await openFirst;
const sharedStrip=parallel.root.children[1];
assert.deepEqual(Array.from(sharedStrip.children,tab=>tab.children[0].textContent),['chapter-7.txt','chapter-8.txt']);
assert.equal(parallel.file,second,'a late read adds a tab without replacing the last selection');
const [firstKey]=parallel.getOpenTabs();
/** Open the real tab menu by strip position. @pre Tab is open.
 * @post Active file is unchanged. @returns Menu controls. @throws Error on a missing tab.
 */
async function tabActions(owner, index) {
  const tab = owner.root.children[1].children[index];
  await tab.dispatch('contextmenu',{preventDefault(){},clientX:40,clientY:50});
  return owner.root.children.at(-1).children[0].children.map(row=>row.children[0]);
}
parallel.setTabPinned(firstKey,true);
await (await tabActions(parallel,1)).find(button=>button.textContent==='Close Others').dispatch('click');
assert.equal(sharedStrip.children.length,2,'the shared Close Others action protects pinned notes');
parallel.setTabPinned(firstKey,false);
await (await tabActions(parallel,1)).find(button=>button.textContent==='Close Others').dispatch('click');
assert.equal(sharedStrip.children.length,1);assert.equal(parallel.file,second);
parallel.destroy();assert.equal(errors.length,0);
console.log('PASS: project PDF pairing, independent buffers, concurrent tabs, shared actions, discard confirmation, pending saves, and reopening');

let target;
context.window.EditorTools.registry.contribute('workspace.tabs',{
 id:'test.inspect-text-tab',label:'Inspect text tab',showText:true,
 available:({target})=>target.capabilities.text,
 execute:context=>{target=context.target;context.dismiss();},
});
const samePath=new context.window.TextWorkspace({base,api:async()=>({file:'notes.txt',text:'Note',sha:'one'}),
 message:error=>errors.push(error)});
await samePath.openFile('notes.txt','first-version');
await samePath.openFile('notes.txt','second-version');
const [linkedFirst,linkedSecond]=samePath.getOpenTabs();
const activeDoc=editors.at(-1).getDoc();
await (await tabActions(samePath,0)).at(-1).dispatch('click');
assert.equal(target,samePath.getTabTarget(linkedFirst));
assert.equal(target.file,'notes.txt');assert.equal(target.fileType,'text');
assert.equal(target.sourceDocument,'first-version');
assert.equal(target.capabilities.text,true);
assert.equal(samePath.sourceDocument,'second-version');
assert.equal(editors.at(-1).getDoc(),activeDoc);
await (await tabActions(samePath,0)).find(button=>button.textContent==='Pin').dispatch('click');
assert.equal(samePath.isTabPinned(linkedFirst),true);
assert.equal(samePath.isTabPinned(linkedSecond),false);
assert.deepEqual(Array.from(samePath.getOpenTabs()),[linkedFirst,linkedSecond]);
samePath.destroy();assert.equal(errors.length,0);
console.log('PASS: tab contributions and Pin distinguish inactive notes with the same path in different source roots');

// A running server can still serve its startup catalog after the browser code changes on disk.
const currentFileTypes=context.window.FileTypes, currentCatalog=context.window.WorkbenchFileTypeCatalog;
const legacyCatalog=structuredClone(currentCatalog);
const legacyNote=legacyCatalog.types.find(type=>type.id==='text');
delete legacyNote.capabilities.projectPdfPairing;
context.window.WorkbenchFileTypeCatalog=legacyCatalog;
context.window.FileTypes={...currentFileTypes,registry:new currentFileTypes.FileTypeRegistry()};
load('filetype-adapters.js');
const legacyBook=new context.window.TextWorkspace({base,
 api:async()=>({file:'chapter-8.txt',text:'Example passage. [Source]('+pdfBase+'/original#page=100&kind=context)',sha:'one'}),
 message:error=>errors.push(error),capabilities:()=>({listProjectSources:async()=>catalog,pdfSourceColors:{}}),
});
await legacyBook.openFile('chapter-8.txt');legacyBook.root.isConnected=true;await legacyBook.mount();
assert.equal(legacyBook.canPreviewProjectPdf,true,'a legacy catalog retains the original note capability');
assert.equal(previews.at(-1).targets.at(-1).href,pdfBase+'/original#page=100&kind=context','mount restores the note source PDF');
await legacyBook.previewProjectPdf(pdfBase+'/original#page=100&kind=context');
assert.equal(previews.at(-1).targets.at(-1).href,pdfBase+'/original#page=100&kind=context');
assert.equal(context.window.FileTypes.registry.resolve('README.md').capabilities.projectPdfPairing,undefined);
assert.equal(context.window.FileTypes.registry.resolve('map.mmd').capabilities.projectPdfPairing,undefined);
legacyBook.destroy();assert.equal(errors.length,0);

legacyNote.capabilities.projectPdfPairing=false;
context.window.FileTypes={...currentFileTypes,registry:new currentFileTypes.FileTypeRegistry()};
load('filetype-adapters.js');
assert.equal(context.window.FileTypes.registry.resolve('chapter-8.txt').capabilities.projectPdfPairing,false,'an explicit opt-out takes precedence over compatibility');
console.log('PASS: a startup catalog without the pairing flag still supports book notes and honors explicit opt-outs');
