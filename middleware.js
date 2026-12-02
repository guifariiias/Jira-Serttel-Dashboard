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
<meta name="theme-color" content="#0b1120">
<title>Manutenção</title>
<style>
  :root {
    --bg: #0b1120;
    --surface: #111a2e;
    --border: #1e293b;
    --text: #e2e8f0;
    --muted: #64748b;
    --accent: #f59e0b;
    --accent-soft: rgba(245, 158, 11, 0.14);
    --accent-line: rgba(245, 158, 11, 0.35);
  }

  * { box-sizing: border-box; }
  html, body { min-height: 100%; }

  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background:
      radial-gradient(ellipse 80% 50% at 50% 0%, rgba(245,158,11,0.07), transparent 60%),
      radial-gradient(ellipse 60% 40% at 50% 100%, rgba(56,189,248,0.05), transparent 60%),
      var(--bg);
    color: var(--text);
    font-family: Inter, Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
    position: relative;
    overflow-x: hidden;
  }

  /* Grade técnica sutil de fundo */
  body::before {
    content: "";
    position: fixed;
    inset: 0;
    background-image:
      linear-gradient(rgba(148,163,184,0.045) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148,163,184,0.045) 1px, transparent 1px);
    background-size: 44px 44px;
    -webkit-mask-image: radial-gradient(ellipse at center, black 25%, transparent 75%);
            mask-image: radial-gradient(ellipse at center, black 25%, transparent 75%);
    pointer-events: none;
    z-index: 0;
  }

  /* Faixa de perigo no topo */
  .hazard-strip {
    display: none;
    position: relative;
    z-index: 2;
    height: 8px;
    background: repeating-linear-gradient(
      -45deg,
      var(--accent) 0 12px,
      transparent 12px 24px
    );
    opacity: 0.9;
  }

  main {
    position: relative;
    z-index: 1;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 32px 24px 20px;
    text-align: center;
  }

  /* Badge de status pulsante */
  .badge {
    display: none !important;
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 7px 15px;
    margin-bottom: 22px;
    background: var(--accent-soft);
    border: 1px solid var(--accent-line);
    border-radius: 999px;
    color: var(--accent);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }
  .badge .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 0 rgba(245,158,11,0.55);
    animation: pulse 1.8s ease-out infinite;
  }
  @keyframes pulse {
    0%   { box-shadow: 0 0 0 0 rgba(245,158,11,0.55); }
    100% { box-shadow: 0 0 0 12px rgba(245,158,11,0); }
  }

  /* Ilustração */
  .illustration {
    width: min(280px, 66vw);
    height: auto;
    display: block;
    margin: 0 0 6px;
    filter: drop-shadow(0 0 36px rgba(245,158,11,0.18));
  }
  .gear {
    transform-box: fill-box;
    transform-origin: center;
    animation: spin 26s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  h1 {
    margin: 0;
    font-size: clamp(26px, 3.2vw, 38px);
    line-height: 1.15;
    letter-spacing: -0.01em;
    font-weight: 700;
    background: linear-gradient(180deg, #f8fafc 0%, #94a3b8 100%);
    -webkit-background-clip: text;
            background-clip: text;
    color: transparent;
  }
  .subtitle {
    margin: 14px 0 0;
    max-width: 460px;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.65;
    letter-spacing: 0.01em;
  }

  /* Barra de progresso indeterminada */
  .progress {
    display: none !important;
    margin-top: 30px;
    width: min(300px, 70vw);
    height: 4px;
    border-radius: 999px;
    background: var(--surface);
    overflow: hidden;
    position: relative;
    box-shadow: inset 0 0 0 1px var(--border);
  }
  .progress-bar {
    display: none !important;
    position: absolute;
    top: 0;
    bottom: 0;
    width: 42%;
    border-radius: inherit;
    background: linear-gradient(90deg, transparent, var(--accent), transparent);
    animation: slide 2s ease-in-out infinite;
  }
  @keyframes slide {
    0%   { left: -42%; }
    100% { left: 100%; }
  }

  footer {
    position: relative;
    z-index: 1;
    width: 100%;
    padding: 0 0 22px;
    color: var(--muted);
    font-size: 13px;
  }
  .contact {
    display: none !important;
    width: min(78%, 760px);
    margin: 0 auto;
    padding-top: 16px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 14px 28px;
  }
  .contact strong {
    color: var(--text);
    font-weight: 600;
  }
  .contact a {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    text-decoration: none;
    transition: color .15s ease;
  }
  .contact a:hover, .contact a:focus-visible {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .contact svg {
    width: 14px;
    height: 14px;
  }

  @media (max-width: 520px) {
    main { padding: 26px 20px 16px; }
    footer { padding-bottom: 18px; }
    .contact {
      width: 84%;
      flex-direction: column;
      gap: 12px;
      text-align: center;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .gear, .badge .dot, .progress-bar { animation: none; }
  }
</style>
</head>
<body>
<div class="hazard-strip" aria-hidden="true"></div>
<main>
  <span class="badge"><span class="dot" aria-hidden="true"></span>Manutenção em andamento</span>

  <svg class="illustration" viewBox="0 0 280 240" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Engrenagem com chave inglesa em manutenção">
    <defs>
      <radialGradient id="glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <circle cx="140" cy="120" r="118" fill="url(#glow)"/>

    <!-- Engrenagem -->
    <g transform="translate(140 120)">
      <g class="gear">
        <g fill="#1e293b">
          <rect x="-9" y="-72" width="18" height="24" rx="3"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(45)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(90)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(135)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(180)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(225)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(270)"/>
          <rect x="-9" y="-72" width="18" height="24" rx="3" transform="rotate(315)"/>
          <circle r="56"/>
        </g>
        <circle r="42" fill="none" stroke="#334155" stroke-width="1.5"/>
        <circle r="16" fill="#0b1120" stroke="#f59e0b" stroke-width="2"/>
        <circle r="5" fill="#f59e0b"/>
      </g>
    </g>

    <!-- Chave inglesa -->
    <g transform="translate(140 120) rotate(-35) translate(-78 -78)">
      <g transform="scale(6.5)">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
              fill="#0f172a" stroke="#f59e0b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </g>
  </svg>

  <h1>Site em manutenção</h1>
  <p class="subtitle">Estamos realizando uma manutenção programada para melhorar sua experiência. Voltamos em breve.</p>

  <div class="progress" role="progressbar" aria-label="Manutenção em andamento">
    <div class="progress-bar"></div>
  </div>
</main>
<footer>
  <div class="contact">
    <strong>Precisa de ajuda? Fale com a gente:</strong>
    <a href="tel:+551112345678">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.78.63 2.63a2 2 0 0 1-.45 2.11L8 9.73a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.85.3 1.73.51 2.63.63A2 2 0 0 1 22 16.92z"/></svg>
      +55 11 1234-5678
    </a>
    <a href="mailto:contato@exemplo.com">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
      contato@exemplo.com
    </a>
  </div>
</footer>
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
  matcher: ['/((?!assets/images/).*)'],
};