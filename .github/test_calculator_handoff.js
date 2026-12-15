/* Customer-facing calculator behavior; no network or real WhatsApp requests. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../assets/ozay-calculators.js'),'utf8');
const formulas=require('../assets/ozay-calculators.js');
const samples={
  camera:{count:'4',bitrate:'4',days:'7',hours:'24',cameraRate:'2500',recorderRate:'5000',otherRate:'1000'},
  irrigation:{area:'100',supply:'30',heads:'8',headRate:'6',emitters:'50',dripRate:'2',areaRate:'80',otherRate:'1000'},
  electrical:{linye:'2',sorti:'12',pano:'1',montaj:'0',linyeRate:'500',sortiRate:'150',panoRate:'2000',montajRate:'',otherRate:'250'}
};
function element(){
  return {children:[],disabled:true,listeners:{},_text:'',
    get textContent(){return this._text;},
    set textContent(value){this._text=value;this.children=[];},
    appendChild(child){this.children.push(child);},
    addEventListener(type,fn){this.listeners[type]=fn;}};
}
function harness(kind='camera',mode='pending'){
  const fields=Object.entries(samples[kind]).map(([key,value])=>({dataset:{key},value,valid:true,reportValidity(){return this.valid;}}));
  const output=element(),run=element(),send=element(),root=element();
  root.getAttribute=()=>kind;
  root.querySelectorAll=()=>fields;
  root.querySelector=selector=>({'[data-calc-result]':output,'[data-calc-run]':run,'[data-calc-send]':send}[selector]);
  let timerId=0,navigationAttempts=0,throwsRemaining=0;
  const timers=new Map(),events=[],destinations=[];
  const windowListeners={},documentListeners={};
  const listen=(listeners,type,fn)=>{(listeners[type]??=[]).push(fn);};
  const emit=(listeners,type,event={})=>{for(const fn of listeners[type]||[])fn(event);};
  const window={
    location:{assign(url){navigationAttempts++;if(throwsRemaining>0){throwsRemaining--;throw Error('Navigation blocked');}destinations.push(url);}},
    setTimeout(fn,delay){const id=++timerId;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},
    addEventListener(type,fn){listen(windowListeners,type,fn);}
  };
  if(mode!=='missing')window.ozayTrack=(name,data,callback)=>{
    events.push({name,data,callback});
    if(mode==='throw')throw Error('tracker failed');
    if(mode==='sync')callback();
    return mode!=='rejected';
  };
  const document={querySelectorAll:()=>[root],createElement:()=>element(),visibilityState:'visible',
    addEventListener(type,fn){listen(documentListeners,type,fn);}};
  vm.runInNewContext(source,{window,document,Intl,console});
  return {fields,output,run,send,events,destinations,timers,
    calculate(){run.listeners.click();},
    clickSend(){send.listeners.click();},
    change(key,value){fields.find(f=>f.dataset.key===key).value=value;root.listeners.input();},
    callback(index=0){events[index].callback();},
    timeout(){for(const t of [...timers.values()])t.fn();},
    pageshow(persisted=false){emit(windowListeners,'pageshow',{persisted});},
    visibility(state){document.visibilityState=state;emit(documentListeners,'visibilitychange');},
    focus(){emit(windowListeners,'focus');},
    throwNextNavigation(){throwsRemaining++;},
    get navigationAttempts(){return navigationAttempts;},
    text(){return output.children[0]?.children.map(c=>c.textContent).join('\n')||output.textContent;}};
}
const tests=[];
const test=(name,fn)=>tests.push({name,fn});
test('Camera capacity and optional cost sample',()=>{
  const lines=formulas.camera(samples.camera).join('\n');
  assert.match(lines,/1,21 TB/);assert.match(lines,/1,51 TB/);assert.match(lines,/en az 4 kanal/);assert.match(lines,/16\.000 TL/);
});
test('Irrigation independently separates sprinkler and drip zones',()=>{
  const lines=formulas.irrigation(samples.irrigation).join('\n');
  assert.match(lines,/en az 3 ayrı vana/);assert.match(lines,/9\.000 TL/);
  assert.throws(()=>formulas.irrigation({...samples.irrigation,supply:'1'}),/Tek bir başlığın/);
});
test('Electrical cost counts only entered work quantities',()=>{
  assert.match(formulas.electrical(samples.electrical).join('\n'),/5\.050 TL/);
  assert.throws(()=>formulas.electrical({...samples.electrical,linye:'0',sorti:'0',pano:'0',montaj:'0',otherRate:''}),/En az bir iş/);
});
for(const kind of Object.keys(samples)){
  test(kind+': repeated click while pending produces one event and one navigation',()=>{
    const h=harness(kind);h.calculate();assert.equal(h.send.disabled,false);
    h.clickSend();h.clickSend();
    assert.equal(h.events.length,1);assert.equal(h.send.disabled,true);assert.equal(h.destinations.length,0);
    h.callback();h.callback();h.timeout();
    assert.equal(h.destinations.length,1);assert.equal(h.send.disabled,true);
    assert.equal(h.events[0].name,'whatsapp_quote_opened');
    assert.deepEqual(Object.keys(h.events[0].data).sort(),['form_type','service']);
    assert.equal(h.events[0].data.form_type,'calculator');
    const url=new URL(h.destinations[0]);assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/905384843479');
    assert.match(url.searchParams.get('text'),/Proje konumu:/);
  });
}
test('No consent or rejected tracker still opens the prepared quote',()=>{
  const h=harness('camera','rejected');h.calculate();h.clickSend();
  assert.equal(h.destinations.length,1);assert.equal(h.timers.size,0);
});
test('Missing tracker still opens the prepared quote',()=>{
  const h=harness('camera','missing');h.calculate();h.clickSend();assert.equal(h.destinations.length,1);assert.equal(h.timers.size,0);
});
test('Throwing tracker still opens the prepared quote',()=>{
  const h=harness('camera','throw');h.calculate();h.clickSend();assert.equal(h.destinations.length,1);assert.equal(h.timers.size,0);
});
test('Accepted tracker without callback cannot trap navigation',()=>{
  const h=harness();h.calculate();h.clickSend();
  assert.equal([...h.timers.values()][0].delay,700);
  h.timeout();h.callback();assert.equal(h.destinations.length,1);
});
test('Synchronous callback cancels the fallback',()=>{
  const h=harness('camera','sync');h.calculate();h.clickSend();h.timeout();assert.equal(h.destinations.length,1);assert.equal(h.timers.size,0);
});
test('Back/BFCache return can start one new request',()=>{
  const h=harness();h.calculate();h.clickSend();h.callback();h.pageshow(true);
  assert.equal(h.send.disabled,false);h.clickSend();h.callback(1);
  assert.equal(h.events.length,2);assert.equal(h.destinations.length,2);
});
test('Callback does not unlock a second click before leaving the page',()=>{
  const h=harness();h.calculate();h.clickSend();h.callback();h.clickSend();h.timeout();
  assert.equal(h.events.length,1);assert.equal(h.destinations.length,1);assert.equal(h.send.disabled,true);
});
test('Initial pageshow and focus cannot unlock a pending or started handoff',()=>{
  const h=harness();h.calculate();h.clickSend();h.pageshow(false);h.focus();h.clickSend();
  assert.equal(h.events.length,1);h.callback();h.pageshow(false);h.focus();h.clickSend();
  assert.equal(h.events.length,1);assert.equal(h.destinations.length,1);assert.equal(h.send.disabled,true);
});
test('Native app hidden-to-visible return permits a new request',()=>{
  const h=harness();h.calculate();h.clickSend();h.callback();
  h.visibility('visible');h.clickSend();assert.equal(h.events.length,1);
  h.visibility('hidden');h.visibility('visible');assert.equal(h.send.disabled,false);
  h.clickSend();h.callback();assert.equal(h.destinations.length,1);h.callback(1);
  assert.equal(h.events.length,2);assert.equal(h.destinations.length,2);
});
test('Visibility changes before navigation do not count as an app return',()=>{
  const h=harness();h.calculate();h.clickSend();h.visibility('hidden');h.visibility('visible');h.clickSend();
  assert.equal(h.events.length,1);h.callback();h.visibility('visible');h.clickSend();
  assert.equal(h.events.length,1);assert.equal(h.destinations.length,1);assert.equal(h.send.disabled,true);
});
test('Navigation exception permits retry without an old callback navigating again',()=>{
  const h=harness();h.calculate();h.throwNextNavigation();h.clickSend();h.callback();
  assert.equal(h.navigationAttempts,1);assert.equal(h.destinations.length,0);assert.equal(h.send.disabled,false);
  h.callback();h.timeout();assert.equal(h.navigationAttempts,1);
  h.clickSend();h.callback(1);assert.equal(h.events.length,2);assert.equal(h.navigationAttempts,2);assert.equal(h.destinations.length,1);
});
test('BFCache return cancels a request that had not navigated yet',()=>{
  const h=harness();h.calculate();h.clickSend();h.pageshow(true);h.callback();h.timeout();
  assert.equal(h.destinations.length,0);assert.equal(h.timers.size,0);assert.equal(h.send.disabled,false);
  h.clickSend();h.callback(1);assert.equal(h.destinations.length,1);
});
test('Changing an input invalidates the previously prepared result',()=>{
  const h=harness();h.calculate();h.change('count','8');h.clickSend();
  assert.equal(h.send.disabled,true);assert.equal(h.events.length,0);assert.equal(h.destinations.length,0);
});
test('Recalculation during a pending request does not unlock repeat submission',()=>{
  const h=harness();h.calculate();h.clickSend();h.change('count','8');h.calculate();h.clickSend();
  assert.equal(h.send.disabled,true);assert.equal(h.events.length,1);h.callback();assert.equal(h.destinations.length,1);
});
test('Invalid native input never enables handoff',()=>{
  const h=harness();h.fields[0].valid=false;h.calculate();h.clickSend();assert.equal(h.send.disabled,true);assert.equal(h.events.length,0);
});
let passed=0;
for(const t of tests){try{t.fn();passed++;console.log('PASS '+t.name);}catch(e){console.error('FAIL '+t.name);throw e;}}
console.log(passed+'/'+tests.length+' calculator tests passed.');
