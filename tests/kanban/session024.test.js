'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const HOUR = 3600000;

function idleBrowser() {
  let now = Date.UTC(2026, 11, 24);
  let tick;
  let activity;
  const scopes = [];
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value)
  };
  const fields = {};
  const dialog = {
    addEventListener() {}, setAttribute() {},
    querySelector(key) { return fields[key] ??= {}; },
    showModal() { this.open=true; },
    close() { this.open=false; }
  };
  const ctx = vm.createContext({
    Date: {now:()=>now,parse:Date.parse}, window:{addEventListener(){}},
    document:{
      getElementById(){return null;},
      createElement: tag => tag === 'dialog' ? dialog : {},
      documentElement:{classList:{add(){}}},
      head:{append(){}}, body:{append(){}},
      addEventListener(event,fn){if(event==='keydown')activity=fn;}
    },
    setInterval(fn){tick=fn;},localStorage,sessionStorage:localStorage,
    location:{pathname:'/tarefas',hash:'',replace(){}},
    getSupabaseClient:()=>({auth:{signOut: async ({scope})=>scopes.push(scope)}})
  });
  for (const file of ['Access','Auth']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../../public/assets/scripts',file+'.js'),'utf8'),ctx);
  }
  ctx.startAt = new Date(now).toISOString();
  vm.runInContext("sessionGuard.start({id:'test',last_sign_in_at:startAt})",ctx);
  return { scopes, fields, dialog, ctx, advance(ms){now+=ms;tick();}, active(){activity();} };
}
test('sessão fica ativa após meia hora, avisa e expira só no navegador após 8h',()=>{
  const b=idleBrowser();
  b.advance(HOUR);
  assert.equal(b.scopes.length,0);
  b.advance(7*HOUR-60000);
  assert.equal(b.dialog.open,true);
  assert.equal(b.fields['#sessionExpiryContinue'].hidden,false);
  b.advance(60000);
  assert.deepEqual(b.scopes,['local']);
});
test('continuar conectado renova a inatividade, sem ultrapassar sete dias',()=>{
  const b=idleBrowser();
  b.advance(8*HOUR-60000);
  b.fields['#sessionExpiryContinue'].onclick();
  assert.equal(b.dialog.open,false);
  for(let i=0;i<26;i++){b.advance(6*HOUR); b.active();}
  b.advance(4*HOUR);
  assert.equal(b.scopes.length,0);
  assert.equal(b.fields['#sessionExpiryContinue'].hidden,true);
  assert.match(b.fields['#sessionExpiryMessage'].textContent,/7 dias/);
  b.advance(60000);
  assert.deepEqual(b.scopes,['local']);
});
test('revogação global requer escolha explícita',async()=>{
  const b=idleBrowser();
  await b.ctx.signOutUser(false);
  await b.ctx.signOutUser(true);
  assert.deepEqual(b.scopes,['local','global']);
});
