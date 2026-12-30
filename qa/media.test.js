'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cleanup = require('../api/cron/kanban-storage-cleanup');

const id = '10000000-0000-4000-8000-000000000000';
const job = { bucket_id:'kanban-comment-images', storage_path: id + '/' + id + '/' + id + '/0.pdf', claim:id };
async function invoke(fetchImpl, auth = 'Bearer local') {
  const res = { setHeader(){}, end(body) { this.body = JSON.parse(body); } };
  const env = { SUPABASE_URL:'https://qa.invalid', SUPABASE_SERVICE_ROLE_KEY:'dummy', KANBAN_DEADLINE_CRON_SECRET:'local' };
  await cleanup({ method:'POST', headers:{authorization:auth} }, res, {env, fetchImpl});
  return res;
}
test('limpeza exige autenticação do agendador',async () => {
  const res = await invoke(() => assert.fail(), 'Bearer outro');
  assert.equal(res.statusCode,401);
});
test('reserva, exclusão pela API e baixa somente após confirmação',async () => {
  const calls = [];
  const res = await invoke(async (url, options) => {
    calls.push([options.method, url.pathname, JSON.parse(options.body)]);
    return Response.json([[job], [], 1][calls.length-1]);
  });
  assert.deepEqual(calls[1], ['DELETE', '/storage/v1/object/kanban-comment-images', {prefixes:[job.storage_path]}]);
  assert.deepEqual(calls[2][2], {tokens:[id]});
  assert.equal(res.statusCode,200);
  assert.equal(res.body.removed,1);
});
test('trabalho malformado não alcança outro bucket',async () => {
  let count=0;
  const res=await invoke(async () => {
    count++;
    return Response.json([{...job,bucket_id:'mobile-updates'}]);
  });
  assert.equal(count,1);
  assert.equal(res.statusCode,503);
});
test('arquivo ainda presente conserva pendência',async () => {
  const res=await invoke(async (url, options) => {
    if (url.pathname.endsWith('claim_media_cleanup_v1')) return Response.json([job]);
    return Response.json(options.method==='DELETE'?[]:0);
  });
  assert.equal(res.statusCode,503);
});
