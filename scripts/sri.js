'use strict';
// Calcula/verifica o SRI (Subresource Integrity) dos scripts e estilos de CDN das páginas HTML.
//
//   npm run sri        -> baixa cada recurso de CDN com versão fixa e grava integrity + crossorigin
//   npm run sri:check  -> baixa de novo e falha se algum hash não confere (use após atualizar uma lib)
//
// Precisa de internet (acessa cdn.jsdelivr.net / cdnjs.cloudflare.com), por isso NÃO roda no CI.
// Ignora URLs sem versão fixa e a folha de estilo do Google Fonts (o conteúdo varia por navegador).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', 'public'); // páginas servidas ao navegador
const PAGES = ['index.html', 'tarefas.html', 'login.html'];
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\//;
const PINNED = /@\d+\.\d+\.\d+|\/\d+\.\d+\.\d+(-[\w.]+)?\//; // @1.2.3 (jsDelivr) ou /1.2.3/ (cdnjs)

const TAG = /<(script|link)\b[^>]*>/gi;

function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
  return m ? m[1] : null;
}

async function hashOf(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return 'sha384-' + crypto.createHash('sha384').update(bytes).digest('base64');
}

async function main() {
  const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--check') ? 'check' : null;
  if (!mode) { console.error('Use --write ou --check'); process.exit(2); }
  let failures = 0;

  for (const page of PAGES) {
    const file = path.join(ROOT, page);
    let html = fs.readFileSync(file, 'utf8');
    const tags = [...new Set(html.match(TAG) || [])];
    for (const tag of tags) {
      const url = attr(tag, tag.toLowerCase().startsWith('<script') ? 'src' : 'href');
      const isStyle = /rel\s*=\s*"stylesheet"/i.test(tag);
      if (!url || !CDN.test(url) || !PINNED.test(url) || (tag.toLowerCase().startsWith('<link') && !isStyle)) continue;
      const current = attr(tag, 'integrity');
      const actual = await hashOf(url);
      if (mode === 'check') {
        if (current !== actual) { failures += 1; console.error(`✗ ${page}: ${url}\n   esperado ${actual}\n   no HTML   ${current}`); }
        else console.log(`✓ ${page}: ${url}`);
        continue;
      }
      let next = tag.replace(/\sintegrity="[^"]*"/i, '').replace(/\scrossorigin(="[^"]*")?/i, '');
      next = next.replace(/\s*\/?>$/, (end) => ` integrity="${actual}" crossorigin="anonymous"${end.trim() === '/>' ? ' />' : '>'}`);
      html = html.split(tag).join(next);
      console.log(`+ ${page}: ${url}`);
    }
    if (mode === 'write') fs.writeFileSync(file, html);
  }
  if (failures) process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
