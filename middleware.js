// Modo de manutenção (Vercel Routing Middleware).
//
// COMO USAR (Vercel -> Project Settings -> Environment Variables):
//   MAINTENANCE_MODE=1             liga a manutenção (qualquer outro valor/ausente = site normal)
//   MAINTENANCE_BYPASS_TOKEN=...   opcional: segredo para a equipe continuar acessando.
//                                  Abra  https://seu-site/?bypass=SEGREDO  uma vez (grava um cookie de 12h).
// Depois de alterar a variável, faça um novo deploy (Redeploy) para valer.
import { next } from '@vercel/functions';

const COOKIE = 'maintenance_bypass';

const isOn = () => ['1', 'true', 'on', 'yes'].includes(String(process.env.MAINTENANCE_MODE || '').trim().toLowerCase());

function getCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

const PAGE = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Em manutenção · Serttel</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f7fb; --card: #ffffff; --fg: #111827; --muted: #6b7280;
    --line: #e5e7eb; --accent: #00703c; --accent-soft: #e6f4ec;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b1020; --card: #131a2e; --fg: #f3f4f6; --muted: #9ca3af;
      --line: #232c45; --accent: #34d399; --accent-soft: #11291f;
    }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; display: grid; place-items: center; padding: 24px;
    background: var(--bg); color: var(--fg);
    font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  main {
    width: 100%; max-width: 440px; text-align: center;
    background: var(--card); border: 1px solid var(--line); border-radius: 20px;
    padding: 44px 32px 36px; box-shadow: 0 10px 40px rgba(15, 23, 42, .08);
  }
  .logo { max-width: 110px; height: auto; border-radius: 16px; margin: 0 auto 28px; display: block; }
  .icon {
    width: 64px; height: 64px; margin: 0 auto 20px; border-radius: 18px;
    display: grid; place-items: center; background: var(--accent-soft); color: var(--accent);
  }
  .icon svg { width: 30px; height: 30px; }
  h1 { margin: 0 0 10px; font-size: 1.5rem; font-weight: 700; letter-spacing: -.01em; }
  p { margin: 0; color: var(--muted); font-size: 1rem; line-height: 1.6; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px; margin-top: 26px;
    padding: 7px 14px; border-radius: 999px; font-size: .8125rem; font-weight: 500;
    color: var(--accent); background: var(--accent-soft);
  }
  .pill i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
</style>
</head>
<body>
<main>
  <img class="logo" src="/src/assets/images/serttel-logo.png" alt="Serttel" onerror="this.style.display='none'">
  <div class="icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>
    </svg>
  </div>
  <h1>Estamos em manutenção</h1>
  <p>Estamos fazendo melhorias no sistema para você. Voltamos em instantes.</p>
  <span class="pill"><i></i>Volte em alguns minutos</span>
</main>
</body>
</html>`;

const BASE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'Retry-After': '3600',
  'X-Robots-Tag': 'noindex, nofollow',
};

export default function middleware(request) {
  if (!isOn()) return next();

  const url = new URL(request.url);
  const token = process.env.MAINTENANCE_BYPASS_TOKEN;

  if (token) {
    // Link de bypass: ?bypass=TOKEN grava cookie e remove o parâmetro da URL.
    if (url.searchParams.get('bypass') === token) {
      url.searchParams.delete('bypass');
      return new Response(null, {
        status: 302,
        headers: {
          Location: url.pathname + url.search,
          'Set-Cookie': `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=43200; HttpOnly; Secure; SameSite=Lax`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if (getCookie(request, COOKIE) === token) return next();
  }

  // Chamadas de API recebem JSON 503; páginas recebem o HTML de manutenção.
  if (url.pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'maintenance', message: 'Sistema em manutenção. Tente novamente em instantes.' }), {
      status: 503,
      headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  return new Response(PAGE, {
    status: 503,
    headers: { ...BASE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

// Deixa a logo passar para aparecer na página de manutenção.
export const config = {
  matcher: ['/((?!src/assets/images/).*)'],
};
