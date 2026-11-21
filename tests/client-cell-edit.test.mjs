import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));

// Minimal DOM: enough for renderBody to build rows and attach cell listeners.
function node(tag){
  const n={tagName:tag.toUpperCase(),nodeType:1,children:[],attrs:{},listeners:{},textContent:'',style:{setProperty(){}},
    classList:{add(){},remove(){},contains:()=>false},
    setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k];},removeAttribute(k){delete this.attrs[k];},
    addEventListener(t,f){(this.listeners[t]||=[]).push(f);},
    append(...k){for(const c of k){this.children.push(c); if(c.nodeType===3) this.textContent+=c.data;}},
    fire(t,ev={}){(this.listeners[t]||[]).forEach(f=>f({target:this,...ev}));}};
  return n;
}
function client(){
  const sent=[]; const body=node('tbody');
  const document={createElement:node,createTextNode:d=>({nodeType:3,data:String(d)}),querySelectorAll:()=>[]};
  const context=vm.createContext({document,store:{load:(k,d)=>d,save(){}},window:{matchMedia:()=>({matches:false})},
    $:id=>id==='#body'?body:null,send:m=>sent.push(JSON.parse(JSON.stringify(m))),
    applyLocks(){},updateSelBar(){},toast(){},renderAll(){},renderHistory(){},colorColumn:n=>n,COLORS:['#fff'],hiddenCols:[]});
  vm.runInContext(section('const el =','const PALETTES')+section('let state =','applyTheme();')+section('function curEvent()','/* ====================== render')
    +section('function visibleCols()','function renderPresence()')+section('/* ====================== cell locking','/* ====================== row ops'),context);
  const onState=section("if(m.t==='state'){","else if(m.t==='presence')").replace(/^if/,'m=>{if').replace(/\s*$/,'}');
  vm.runInContext(`state.events=[{id:'e',columns:[{key:'cue'},{key:'x'},{key:'y'}],days:[{id:'d',shows:[{id:'s',cues:[{id:'a',x:'',y:''},{id:'b',x:'',y:''}]}]}]}];ensureSel();var onState=${onState};renderBody();`,context);
  const cell=(cueId,key)=>body.children.flatMap(tr=>tr.children).find(td=>td.attrs['data-cue']===cueId&&td.attrs['data-key']===key);
  const type=(td,text)=>{td.textContent=text;td.fire('input');};
  const lastEvent=()=>sent.filter(m=>m.t==='event:update').at(-1).event;
  return {cell,type,sent,lastEvent,state:m=>vm.runInContext('onState',context)(m),run:c=>vm.runInContext(c,context)};
}

test('edits made after a mid-edit state broadcast are not lost (Tab cell to cell)',()=>{
  const c=client(); const x=c.cell('a','x'), y=c.cell('a','y'), bx=c.cell('b','x');
  x.fire('focus'); c.type(x,'Lights up'); x.fire('blur');
  const echo=structuredClone(c.lastEvent());
  y.fire('focus'); c.state({t:'state',events:[echo]});          // echo of X lands while Y is focused
  c.type(y,'Follow spot'); y.fire('blur');
  bx.fire('focus'); c.type(bx,'Haze'); bx.fire('blur');
  const cues=c.lastEvent().days[0].shows[0].cues;
  assert.deepEqual(cues.map(q=>[q.x,q.y]),[['Lights up','Follow spot'],['Haze','']]);
});
test('typing before a mid-edit broadcast is kept on blur',()=>{
  const c=client(); const x=c.cell('a','x');
  x.fire('focus'); c.type(x,'Lights up');
  c.state({t:'state',events:[structuredClone(c.run('state.events[0]'))].map(e=>(e.days[0].shows[0].cues[0].x='',e))});
  x.fire('blur');
  assert.equal(c.lastEvent().days[0].shows[0].cues[0].x,'Lights up');
});
test('focusing and leaving an untouched auto-numbered Cue # cell does not make the number stick',()=>{
  const c=client(); const n=c.cell('a','cue');
  assert.equal(n.textContent,'1');
  n.fire('focus'); n.fire('blur');
  assert.equal(c.lastEvent().days[0].shows[0].cues[0].cue,undefined);
});
