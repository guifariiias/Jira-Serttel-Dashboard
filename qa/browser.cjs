const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
function mockSupabase() {
 const id = 'aaaa1111-0000-4000-8000-000000000000';
 const user={id, email:'qa@example.invalid',last_sign_in_at:new Date().toISOString()};
 const issue={chave:'QA-1',resumo:'Teste <texto>',relator:'QA',setor:'TIC',prioridade:'Alta',resolucao:'Aberto',criado:'2026-01-01',atualizado:'2026-01-02'};
 const col={id,title:'Pendente',is_private:false,position:1,is_archived:false};
 const task={id,task_key:'QA-1',mobile_version:4,title:'Título de teste',column_id:id,sector:'TIC',priority:'Alta',kanban_task_tags:[],position:1};
 const tables={profiles:[{id,username:'QA'}],saved_months:[{month_key:'Janeiro_2026',ano:'2026',mes:'Janeiro',revision:id,issues:[issue],resolved_types:[],critical_priorities:[],active_sectors:['TIC']}],kanban_columns:[col],kanban_tasks:[task],kanban_board_metadata_v1:[{id,file_count:0,links:[]}]};
 const chan={on(){return this},subscribe(){return this}};
 window.calls=[];
 window.supabase={createClient:()=>({
  auth:{getSession:async()=>({data:{session:location.pathname==='/login.html'?null:{user}}}),onAuthStateChange:()=>{},getUser:async()=>({data:{user}})},
  channel:()=>chan,removeChannel:()=>{},from(name){
   let out=tables[name]||[];
   const proxy=new Proxy({}, {get(_,k){if(k==='then')return fn=>fn({data:out});return ()=>{if(['single','maybeSingle'].includes(k))out=out[0];return proxy}}});
   return proxy;
  },
  rpc:async (name,params)=>{
   window.calls.push({name,params});
   if(name==='dashboard_access_v1')return {data:location.search.includes('viewer')?'viewer':'editor'};
   if(name==='dashboard_save_v1' && window.disconnected) return {error:{code:'network'}};
   if(name==='dashboard_save_v1')return {data:{Janeiro_2026:'rev2'}};
   if(name==='web_task_save_v1') {
    if(window.conflict)return {error:{code:'PT409'}};
    return {data:{...task,...params.p_fields,mobile_version:5}};
   }
   return {data:[]};
  }
 })};
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='qa.local'){
    const file=path.join(process.cwd(),'public',u.pathname);
    if(file.endsWith('.html')&&fs.existsSync(file)) return route.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace(/ integrity="[^"]+"/g,'')});
    if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
  }
  let body='';
  if(u.pathname.includes('supabase-js'))body='('+mockSupabase.toString()+')()';
  if(u.pathname.includes('chart.'))body='window.Chart=class {static Tooltip={positioners:{}};static register(){} static defaults={font:{},animation:{},scale:{grid:{},border:{},ticks:{}},plugins:{tooltip:{},legend:{labels:{}}}};constructor(canvas,options){this.data=options?.type==="line"?options.data:{datasets:[]};} destroy(){} update(){} };';
  if(u.pathname.includes('Sortable'))body='window.Sortable=class{static create(){return new this()}destroy(){}};';
  return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'text/javascript',body});
 });
 page.setDefaultTimeout(12000);
 await page.goto('https://qa.local/login.html');
 await page.locator('#loginEmail').waitFor();
 assert.equal(await page.locator('#viewMagic').isVisible(),false);
 assert.equal(await page.locator('#goMagic').isVisible(),false);
 await page.locator('#loginEye').click();
 assert.equal(await page.locator('#loginPassword').getAttribute('type'),'text');
 await page.locator('#loginEye').click();
 assert.equal(await page.locator('#loginPassword').getAttribute('type'),'password');
 console.log('login password visibility OK');
 for(const role of ['viewer','editor']){
  await page.goto('https://qa.local/index.html?'+role);
  await page.locator('#tableBody tr').filter({hasText:'Teste <texto>'}).first().waitFor();
  console.log(role,await page.evaluate(()=>({rows:document.querySelectorAll('#tableBody tr').length,edit:document.querySelectorAll('.btn-row-edit').length,notice:document.querySelector('#monthSyncNotice')?.textContent})),errors);
  assert.equal(await page.locator('.btn-row-edit').count(),role==='editor'?1:0);
  assert.equal(await page.locator('#tableBody').textContent().then(s=>s.includes('Teste <texto>')),true);
  if(role==='editor'){
   await page.locator('.btn-row-edit').click();
   await page.locator('#edit_resumo').fill('Alteração local');
   await page.locator('#editSaveBtn').click();
   await page.waitForTimeout(300);
   const saved=await page.evaluate(()=>window.calls.find(c=>c.name==='dashboard_save_v1'));
   assert.equal(saved?.params.p_changes[0].row.issues[0].resumo,'Alteração local');
   await page.evaluate(async () => {
    window.disconnected=true;
    const old=getSavedMonths().Janeiro_2026;
    const saved=await saveMonth('Janeiro_2026',{...old,issues:[{...old.issues[0],resumo:'Rascunho offline'}]});
    if(saved || (await pendingMonths('getAll')).length!==1)throw Error('draft lost');
    window.disconnected=false;
    window.dispatchEvent(new Event('online'));
    await syncRun;
    if((await pendingMonths('getAll')).length)throw Error('draft not synchronized');
    const attempts=window.calls.filter(c=>c.name==='dashboard_save_v1');
    if(attempts[1].params.p_mutation!==attempts[2].params.p_mutation)throw Error('new mutation on retry');
   });
   console.log('dashboard save, offline and retry OK');
  }
 }
 const chartCheck = await page.evaluate(() => {
   config.chartMonths=chartMonths([{mes:'Janeiro',ano:'2026'},{mes:'Março',ano:'2026'}]);
   const rows=['2023-05-01','2025-01-03','2025-05-10','2026-01-10','2026-02-10','2026-03-10'].map(criado=>({criado,atualizado:'2026-03-12',setor:'TIC'}));
   activeSectors.set('TIC',true);
   renderTimeline(rows);
   renderSetorTimelineChart(rows);
   const result={daily:timelineChart.data.labels,counts:timelineChart.data.datasets[1].data,months:setorTimelineChart.data.labels};
   config.chartMonths=chartMonths([{mes:'Abril',ano:2026}]);
   renderTimeline(rows);
   renderSetorTimelineChart(rows);
   return {...result,cleared:timelineChart===null && setorTimelineChart===null};
 });
 assert.deepEqual(chartCheck,{daily:['10/01/2026','10/03/2026','12/03/2026'],counts:[0,0,6],months:['Jan/26','Mar/26'],cleared:true});
 console.log('chart periods and historical updates OK');
 await page.goto('https://qa.local/tarefas.html');
 await page.locator('#kbBoard').getByText('Título de teste',{exact:true}).first().waitFor();
 console.log('kanban',await page.locator('#kbBoard').innerText().then(t=>t.slice(0,98)),errors);
 await page.locator('#kbBoard').getByText('Título de teste',{exact:true}).first().click();
 await page.locator('#kbTaskSummary').fill('Rascunho de teste');
 await page.evaluate(()=>{window.conflict=true});
 await page.locator('#kbTaskSubmit').click();
 await page.locator('#kbTaskError details').waitFor();
 assert.equal(await page.locator('#kbTaskSummary').inputValue(),'Rascunho de teste');
 assert.equal(await page.evaluate(()=>window.calls.find(c=>c.name==='web_task_save_v1').params.p_version),4);
 await page.locator('#kbTaskError summary').click();
 await page.locator('#kbTaskError button').click();
 await page.evaluate(()=>{window.conflict=false});
 await page.locator('#kbTaskSubmit').click();
 await page.locator('#kbTaskModal.open').waitFor({state:'hidden'});
 await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
 await page.locator('#kbSyncWarning').waitFor();
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.locator('#kbSyncWarning').waitFor({state:'detached'});
 await page.locator('#kbCreateBtn').click();
 await page.locator('#kbTaskSummary').fill('Nova tarefa de teste');
 await page.locator('#kbTaskSubmit').click();
 await page.waitForTimeout(250);
 const calls=await page.evaluate(()=>window.calls.filter(c=>c.name==='web_task_save_v1'));
 assert.equal(calls.length,3);
 assert.equal(calls[2].params.p_version,null);
 assert.equal(calls[2].params.p_id,null);
 assert.deepEqual(errors,[]);
 console.log('kanban conflict, edit, create OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
