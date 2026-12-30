'use strict';

const { timingSafeEqual } = require('node:crypto');
const buckets = ['kanban-task-attachments', 'kanban-comment-images'];
const uuid = '[0-9a-f-]{36}';
const pathPattern = new RegExp('^' + uuid + '/(?:' + uuid + '/(?:' + uuid + '/)?)?[a-zA-Z0-9_-]+[.][a-zA-Z0-9]+$');

module.exports = async function cleanup(req, res, { env = process.env, fetchImpl = fetch } = {}) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  function reply(code, data) {
    res.statusCode = code;
    res.end(JSON.stringify(data));
  }
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const actual = Buffer.from(String(req.headers.authorization || ''));
  const expected = Buffer.from('Bearer ' + env.KANBAN_DEADLINE_CRON_SECRET);
  if (!env.KANBAN_DEADLINE_CRON_SECRET || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return reply(401, { error: 'unauthorized' });
  }
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !env.SUPABASE_URL?.startsWith('https://')) return reply(503, { error: 'configuration' });
  async function request(path, body, method = 'POST') {
    const response = await fetchImpl(new URL(path, env.SUPABASE_URL), {
      method, redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error('media_service_failed');
    return response.json();
  }
  try {
    const jobs = await request('/rest/v1/rpc/claim_media_cleanup_v1', {});
    const tokens = [];
    for (const bucket of buckets) {
      const batch = jobs.filter(job => job.bucket_id === bucket && pathPattern.test(job.storage_path));
      if (!batch.length) continue;
      await request('/storage/v1/object/' + bucket, { prefixes: batch.map(job => job.storage_path) }, 'DELETE');
      tokens.push(...batch.map(job => job.claim));
    }
    const removed = tokens.length ? await request('/rest/v1/rpc/finish_media_cleanup_v1', {tokens}) : 0;
    return reply(removed === jobs.length ? 200 : 503, { claimed: jobs.length, removed });
  } catch {
    console.error('[media-cleanup] Falha na limpeza. A fila preservou a operação para nova tentativa.');
    return reply(503, { error: 'cleanup_pending' });
  }
};
