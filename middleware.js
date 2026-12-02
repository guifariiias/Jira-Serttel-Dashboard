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
<title>Em manutenção</title>
<style>
  :root { color-scheme: light dark; --bg:#f4f6fa; --fg:#1b2333; --muted:#5b667a; --card:#fff; --accent:#1f6feb; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0f1420; --fg:#e8ecf4; --muted:#9aa6bd; --card:#171e2e; --accent:#58a6ff; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:24px;
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background:var(--bg); color:var(--fg); }
  main { max-width:460px; text-align:center; background:var(--card); padding:40px 32px; border-radius:16px;
         box-shadow:0 8px 30px rgba(0,0,0,.12); }
  img { max-width:160px; height:auto; margin-bottom:20px; }
  h1 { font-size:1.5rem; margin:0 0 12px; }
  p { margin:0 0 8px; line-height:1.55; color:var(--muted); }
  .bar { height:4px; width:64px; margin:20px auto 0; border-radius:2px; background:var(--accent); }
</style>
</head>
<body>
<main>
  <img src="/src/assets/images/serttel-logo.png" alt="Serttel" onerror="this.style.display='none'">
  <h1>Estamos em manutenção</h1>
  <p>Estamos fazendo melhorias no sistema.</p>
  <p>Volte em alguns minutos.</p>
  <div class="bar"></div>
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
