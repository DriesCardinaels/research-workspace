import {Element,createDocument} from './support/pane-dom.mjs';
import {withPaneRuntime as withToolRuntime} from './support/tool-runtime.mjs';
// Test actual dialog actions with unsaved bibliography text and a deterministic HTTP boundary.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const document=createDocument(),body=document.body,calls=[],window={};
let checkError=false, keyConfigured=false;
const localText='@article{key, title={Unsaved title}}';
const api=async(path,options={})=>{
  const data=options.body?JSON.parse(options.body):undefined;calls.push({path,data});
  if(path==='/api/bibliography/entries')return {entries:[{key:'key',title:'Unsaved title'}]};
  if(path==='/api/openalex/check'&&checkError)throw Error('Provider unavailable');
  if(path==='/api/openalex/check')return {works:[{title:'Candidate',authors:['Jane Doe'],year:'2026',venue:'Journal',url:'https://openalex.org/W1',comparison:[{field:'year',local:'2025',openalex:'2026',status:'review'}]}],lookup:'search'};
  if(path==='/api/openalex/search')return {works:[],lookup:'search'};
  if(path==='/api/settings/openalex'){if(options.method==='PUT')keyConfigured=!!data.api_key;return {configured:keyConfigured};}
  throw Error('Unexpected route '+path);
};
window.DraftMatch={};
const context=vm.createContext({window,api,document,navigator:{userAgent:'',platform:''}});
for (const file of ['vendor/codemirror/codemirror.min.js','vendor/codemirror/mode/stex/stex.min.js']) {
  vm.runInContext(readFileSync(new URL('../static/'+file,import.meta.url),'utf8'),context);
}
vm.runInContext(withToolRuntime(readFileSync(new URL('../static/workspace.js',import.meta.url),'utf8')),context);
vm.runInContext(withToolRuntime(readFileSync(new URL('../static/bibliography.js',import.meta.url),'utf8')),context);
/** Collect tokens of a given style from the installed mode. @param {string} name Mode. @param {string[]} lines Source.
 * @param {string} style Token style to collect.
 * @pre CodeMirror modes are loaded. @post Source text is unchanged.
 * @returns {string[]} One concatenated token string per line. @throws {AssertionError} A token makes no progress.
 */
function tokens(name,lines,style='comment') {
  const cm=context.CodeMirror,mode=cm.getMode({},name),state=cm.startState(mode);
  return lines.map(line=>{
    const stream=new cm.StringStream(line);
    let comment='';
    while(!stream.eol()){
      stream.start=stream.pos;
      if(mode.token(stream,state)===style)comment+=stream.current();
      assert(stream.pos>stream.start);
    }
    return comment;
  });
}
assert.deepEqual(tokens('stex',['% Draft note','Reported \\% in the paper. % Check this']),['% Draft note','% Check this']);
assert.deepEqual(tokens('bibtex',[
  '% Comment before an entry',
  '@article{key, title={A 10% change}}',
  '@COMMENT{First {nested value}',
  'last line} @book{next, title="100% complete"}',
  '@comment',
  '(A "quoted )" value) @string{pub="Publisher"}',
]),['% Comment before an entry','','@COMMENT{First {nested value}','last line}','@comment','(A "quoted )" value)']);
const tricky = [
  '@article{a,title={An unmatched " inside braces},',
  ' note={A literal \\{ and {nested} text}},',
  '@book(b,title="A {"} protected quote",',
  ' % a comment with " and {',
  ' year=2026)',
  '@misc{c,title={Last entry}}',
];
assert.deepEqual(tokens('bibtex',tricky,'attribute'),['title','note','title','','year','title']);
assert.deepEqual(tokens('bibtex',tricky,'keyword'),['@article','','@book','','','@misc']);
const all=n=>[n,...n.children.flatMap(all)];
const find=(d,text)=>all(d).find(n=>n.textContent===text);
const workspace=Object.create(window.Workspace.prototype);
workspace.file='references.bib';workspace.cites={bib_files:['references.bib']};workspace.o={api};
workspace.ensureFile=async f=>{assert.equal(f,'references.bib');return {doc:{getValue:()=>localText}};};
await window.openBibliography(workspace);
const dialog=body.children.at(-1),query=all(dialog).find(n=>n.getAttribute('aria-label')==='Search linked references');
query.value='key';query.oninput();
const matches=all(dialog).find(n=>n.className==='bibliography-suggestions');
assert.equal(matches.children.length,1,'bibkey autocomplete finds local entries');
query.value='Unsaved';query.oninput();assert.equal(matches.children.length,1,'title search uses unsaved bibliography');
query.value='Unrelated external title';query.oninput();
assert.equal(matches.children.length,0);assert.equal(find(dialog,'Check reference').disabled,true);
assert.ok(!calls.some(c=>c.path.startsWith('/api/openalex/')),'typing never contacts OpenAlex');
query.value='key';query.oninput();
await find(dialog,'Check reference').onclick();
assert.deepEqual(calls.find(c=>c.path==='/api/openalex/check').data,{text:localText,key:'key'});
assert.ok(find(dialog,'review'),'actual provider comparison is rendered');
assert.ok(!calls.some(c=>/draft\/file/.test(c.path)),'checking never saves source');
checkError=true;
await find(dialog,'Check reference').onclick();
assert.ok(find(dialog,'Provider unavailable'),'provider errors remain in the checker');
assert.equal(find(dialog,'Check reference').disabled,false,'failed checks can be retried');
assert.equal(query.disabled,false,'local search recovers after provider failure');
checkError=false;
workspace.cites={bib_files:[]};
await window.openBibliography(workspace);
const emptyDialog=body.children.at(-1);
assert.ok(find(emptyDialog,'No bibliography file is linked to this paper.'));
assert.equal(find(emptyDialog,'Check reference').disabled,true);
assert.ok(!find(emptyDialog,'Search OpenAlex'),'unlinked projects cannot search the external catalog');
workspace.cites={bib_files:['references.bib']};
workspace.ensureFile=async()=>{throw Error('Read failed');};
await window.openBibliography(workspace);
assert.ok(find(body.children.at(-1),'Read failed'),'file failures are reported at the dialog boundary');
const integrationHost=document.createElement('div');body.append(integrationHost);await window.mountIntegrationSettings(integrationHost).ready;
const settings=body.children.at(-1),input=all(settings).find(n=>n.tag==='input'),remove=find(settings,'Remove key');
assert.equal(remove.hidden,true,'remove is hidden until a key is configured');input.value='test-key';
find(settings,'Save key').onclick();await new Promise(resolve=>setImmediate(resolve));
assert.equal(input.value,'','saved secret is cleared from the password field');
assert.deepEqual(calls.find(c=>c.data?.api_key).data,{api_key:'test-key'});
assert.ok(find(settings,'Key configured'));assert.equal(remove.hidden,false);
remove.onclick();await new Promise(resolve=>setImmediate(resolve));
assert.equal(remove.hidden,true);assert.deepEqual(calls.at(-2).data,{api_key:''});
console.log('PASS: reference dialog checks unsaved text without saving, renders differences, and clears saved credentials');
