'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = name => fs.readFileSync(path.join(__dirname,'../public/assets/scripts',name+'.js'),'utf8');

test('SDK de logout devolve erro sem lançar e a sessão não é anunciada como encerrada',async()=>{
  const scopes=[], messages=[];
  const ctx=vm.createContext({getSupabaseClient:()=>({auth:{signOut:async({scope})=>{
    scopes.push(scope);return {error:new Error('offline')};
  }}}),window:{alert:m=>messages.push(m)}});
  vm.runInContext(source('Auth')+";currentAuthUser={id:'user'}",ctx);
  assert.equal(await ctx.signOutUser(true),false);
  assert.equal(await ctx.signOutUser(),false);
  assert.equal(vm.runInContext('currentAuthUser.id',ctx),'user');
  assert.deepEqual(scopes,['global','local']);
  assert.match(messages[0],/todos os dispositivos/);
  assert.match(messages[1],/esta sessão/);
});
test('meses ordenam na virada do ano e preferências ficam isoladas entre contas',()=>{
  const values=new Map();
  const ctx=vm.createContext({currentAuthUser:{id:'a'},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}});
  vm.runInContext(source('Storage'),ctx);
  const keys=ctx.getSortedMonthKeys({novo:{mes:'Janeiro',ano:'2027'},antigo:{mes:'Dezembro',ano:'2026'}});
  assert.equal(keys.at(-1),'novo');
  ctx.savePrefs({selectedMonthKeys:['antigo']});
  ctx.currentAuthUser.id='b';
  assert.equal(ctx.getPrefs().selectedMonthKeys,undefined);
});
test('prazo civil em Recife e conclusão por coluna ou tag',()=>{
  const card=vm.runInNewContext(source('Kanban/KanbanCard')+';KanbanCard',{KanbanStore:{findColumn:id=>({title:id})}});
  for(const time of ['02:58','02:59'])assert.equal(card.dueInfo('2027-01-01',Date.parse('2027-01-02T'+time+':00Z')).state,'today');
  assert.equal(card.dueInfo('2027-01-01',Date.parse('2027-01-02T03:00:00Z')).state,'overdue');
  assert.equal(card.dueInfo('2027-02-29'),null);
  for(const title of ['Entregue','Concluída','Finalizado','Arquivados']){
    assert.equal(card.isDone({columnId:title},[]),true);
    assert.equal(card.isDone({tagIds:['t']},[{id:'t',name:title}]),true);
  }
  assert.equal(card.isDone({columnId:'Entrega futura'},[]),false);
});
test('paginação de tarefas, perfis e metadados mantém 401 ids e totais',async()=>{
  const items=Array.from({length:401},(_,n)=>({id:String(n),title:'T'+n,username:'U'+n,file_count:n,links:[{tag_id:'x'}]}));
  const channel={on(){return this;},subscribe(){return this;}};
  const client={channel:()=>channel,from(table){
    return {select(){return this;},order(){return this;},range(a,b){
      return {data:['kanban_tasks','profiles','kanban_board_metadata_v1'].includes(table)?items.slice(a,b+1):[]};
    }};
  }};
  const store=vm.runInNewContext(source('Kanban/KanbanStore')+';KanbanStore',{getSupabaseClient:()=>client,window:{addEventListener(){}},console});
  await store.init(()=>{});
  assert.equal(store.assigneeNames().length,401);
  assert.equal(new Set(store.getData().tasks.map(t=>t.id)).size,401);
  assert.equal(store.findTask('400').attachments,400);
  assert.equal(store.findTask('400').tagIds[0],'x');
});
test('telemetria limita os três formatos e não grava texto, tokens ou URLs de usuário',async()=>{
  const handler=require('../api/log-error');
  const data={message:'user@example.invalid',source:'https://x/?token=private',stack:'private',page:'private'};
  const logs=[];
  for(const body of [data,{message:'a'.repeat(4200)},JSON.stringify({message:'a'.repeat(4200)}),Buffer.alloc(5000)]){
    const res={setHeader(){},end(){}};
    await handler({body,method:'POST',headers:{origin:'https://app.test',host:'app.test'}},res,{log:(...args)=>logs.push(args)});
    assert.equal(res.statusCode,body===data?204:400);
  }
  assert.equal(logs.length,1);
  assert.doesNotMatch(JSON.stringify(logs),/private|user@|token=/);
  assert.match(JSON.stringify(logs),/correlation/);
});

test('scripts internos das três páginas são válidos',()=>{
  for(const name of ['login','index','tarefas']){
    const html=fs.readFileSync(path.join(__dirname,'../public',name+'.html'),'utf8');
    for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)){
      assert.doesNotThrow(()=>new vm.Script(script,{filename:name+'.html'}));
    }
  }
});
