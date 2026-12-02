'use strict';
// ip.js — extração do IP do cliente e verificação contra a lista de redes permitidas (IPv4/IPv6, CIDR).

// Na Vercel os cabeçalhos de IP são definidos pela própria plataforma (não vêm do cliente).
// Fora dela (ex.: desenvolvimento local) eles seriam falsificáveis, então usa-se o socket.
function clientIp(req, env = process.env) {
  const h = (req && req.headers) || {};
  let raw;
  if (env.VERCEL) {
    raw = h['x-vercel-forwarded-for'] || h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0];
  } else {
    raw = req && req.socket && req.socket.remoteAddress;
  }
  return normalizeIp(String(raw || '').split(',')[0].trim());
}

function normalizeIp(ip) {
  let s = String(ip || '').trim().toLowerCase().replace(/%.*$/, ''); // remove zone (fe80::1%eth0)
  const mapped = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/); // IPv4 mapeado em IPv6
  if (mapped) s = mapped[1];
  return s;
}

function parseV4(s) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some(n => n > 255)) return null;
  return parts.reduce((acc, n) => (acc << 8n) | BigInt(n), 0n);
}

function parseV6(s) {
  if (!s.includes(':') || /[^0-9a-f:.]/.test(s)) return null;
  let tail = [];
  let str = s;
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(str);
  if (v4) {
    const n = parseV4(v4[1]);
    if (n === null) return null;
    tail = [Number((n >> 16n) & 0xffffn).toString(16), Number(n & 0xffffn).toString(16)];
    str = str.slice(0, -v4[1].length) + '0:0'; // placeholder p/ contagem; substituído abaixo
  }
  const halves = str.split('::');
  if (halves.length > 2) return null;
  const toGroups = part => (part === '' ? [] : part.split(':'));
  let head = toGroups(halves[0]);
  let rest = halves.length === 2 ? toGroups(halves[1]) : [];
  if (tail.length) { // troca o placeholder pelos dois grupos do IPv4 embutido
    if (halves.length === 2) rest = rest.slice(0, -2).concat(tail);
    else head = head.slice(0, -2).concat(tail);
  }
  let groups;
  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length;
    if (missing < 1) return null;
    groups = head.concat(Array(missing).fill('0'), rest);
  } else groups = head;
  if (groups.length !== 8) return null;
  let out = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out = (out << 16n) | BigInt(parseInt(g, 16));
  }
  return out;
}

function parseIp(s) {
  const v4 = parseV4(s);
  if (v4 !== null) return { v: 4, n: v4 };
  const v6 = parseV6(s);
  if (v6 !== null) return { v: 6, n: v6 };
  return null;
}

// Aceita "203.0.113.10", "198.51.100.0/24", "2001:db8::/32". Entradas inválidas são ignoradas
// (nunca viram "permitir tudo").
function parseAllowList(text) {
  return String(text || '').split(',').map(x => x.trim()).filter(Boolean).map(entry => {
    const [addr, bits] = entry.split('/');
    const ip = parseIp(normalizeIp(addr));
    if (!ip) return null;
    const max = ip.v === 4 ? 32 : 128;
    const len = bits === undefined ? max : Number(bits);
    if (!Number.isInteger(len) || len < 0 || len > max) return null;
    return { v: ip.v, n: ip.n, len, max };
  }).filter(Boolean);
}

function ipAllowed(ip, list) {
  const parsed = parseIp(normalizeIp(ip));
  if (!parsed || !list.length) return false;
  return list.some(r => {
    if (r.v !== parsed.v) return false;
    const shift = BigInt(r.max - r.len);
    return (parsed.n >> shift) === (r.n >> shift);
  });
}

module.exports = { clientIp, normalizeIp, parseIp, parseAllowList, ipAllowed };
