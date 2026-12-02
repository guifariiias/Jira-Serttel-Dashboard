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
<title>Manutenção</title>
<style>
  * { box-sizing: border-box; }
  html, body { min-height: 100%; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: #f4f7f9;
    color: #334155;
    font-family: Inter, Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 32px 24px;
    text-align: center;
  }
  .illustration {
    width: min(320px, 72vw);
    height: auto;
    display: block;
    margin: 0 0 10px;
  }
  h1 {
    margin: 0;
    color: #334155;
    font-size: clamp(24px, 2.5vw, 32px);
    line-height: 1.15;
    letter-spacing: .04em;
    font-weight: 700;
  }
  .subtitle {
    margin: 16px 0 0;
    color: #64748b;
    font-size: 13px;
    line-height: 1.4;
    letter-spacing: .2em;
  }
  footer {
    width: 100%;
    padding: 0 0 22px;
    color: #64748b;
    font-size: 13px;
  }
  .contact {
    width: min(78%, 760px);
    margin: 0 auto;
    padding-top: 16px;
    border-top: 1px solid #d8e0e7;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 14px 28px;
  }
  .contact strong {
    color: #475569;
    font-weight: 600;
  }
  .contact a {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: inherit;
    text-decoration: none;
  }
  .contact a:hover, .contact a:focus-visible {
    color: #334155;
    text-decoration: underline;
  }
  .contact svg {
    width: 14px;
    height: 14px;
  }
  @media (max-width: 520px) {
    main { padding: 28px 20px; }
    footer { padding-bottom: 18px; }
    .contact {
      width: 84%;
      flex-direction: column;
      gap: 12px;
    }
  }
</style>
</head>
<body>
<main>
  <svg class="illustration" viewBox="0 0 300 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Profissional trabalhando ao lado de um servidor">
    <ellipse cx="151" cy="205" rx="112" ry="7" fill="#EDF0F3"/>
    <ellipse cx="53" cy="174" rx="19" ry="4" fill="#EEF0F2"/>
    <ellipse cx="230" cy="187" rx="27" ry="5" fill="#EEF0F2"/>
    <path d="M112 198H163" stroke="#26364F" stroke-width="9" stroke-linecap="round"/>
    <path d="M119 173L112 198M159 173L163 198" stroke="#26364F" stroke-width="7" stroke-linecap="round"/>
    <path d="M120 168L112 198" stroke="#4A5B78" stroke-width="4" stroke-linecap="round"/>
    <path d="M159 168L163 198" stroke="#4A5B78" stroke-width="4" stroke-linecap="round"/>

    <path d="M111 91C108 82 111 72 118 66C122 63 127 62 131 63L148 71C155 74 159 82 158 90L155 119H112L111 91Z" fill="#26364F"/>
    <path d="M121 66C119 56 126 48 136 48C146 48 152 55 150 65C149 74 143 79 136 79C128 79 123 74 121 66Z" fill="#FCC8B8"/>
    <path d="M123 57C123 48 131 42 139 44C145 45 149 50 149 56C145 53 141 51 136 52C132 53 128 57 123 57Z" fill="#26364F"/>
    <path d="M123 56C120 55 117 58 118 61C119 65 122 66 125 64" fill="#FCC8B8"/>
    <path d="M145 58C148 57 151 59 151 62C150 65 147 66 145 64" fill="#FCC8B8"/>
    <path d="M143 62C145 62 146 64 145 66" stroke="#26364F" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="141" cy="58" r="1" fill="#26364F"/>

    <path d="M112 88L101 122L127 127L131 92L112 88Z" fill="#26364F"/>
    <path d="M131 92L156 111L148 124L126 112L131 92Z" fill="#26364F"/>
    <path d="M101 122L112 165L126 164L127 127L101 122Z" fill="#26364F"/>
    <path d="M155 111L176 107L182 112L158 122L155 111Z" fill="#26364F"/>
    <path d="M173 106L183 111" stroke="#26364F" stroke-width="3" stroke-linecap="round"/>

    <rect x="171" y="106" width="48" height="7" rx="3.5" fill="#26364F"/>
    <rect x="176" y="111" width="38" height="31" rx="3" fill="#26364F"/>
    <rect x="181" y="116" width="28" height="20" rx="1.5" fill="#F8FAFB"/>
    <path d="M176 142H214" stroke="#26364F" stroke-width="6" stroke-linecap="round"/>

    <rect x="210" y="82" width="5" height="16" rx="2.5" transform="rotate(38 210 82)" fill="#26364F"/>
    <circle cx="210" cy="79" r="4" fill="#26364F"/>

    <path d="M112 165L104 177L91 175L89 181L110 185L126 164L112 165Z" fill="#26364F"/>
    <path d="M89 181L110 185" stroke="#26364F" stroke-width="5" stroke-linecap="round"/>
    <path d="M89 181L82 184" stroke="#26364F" stroke-width="5" stroke-linecap="round"/>
    <path d="M126 164L135 175L150 176L153 181L131 183L112 165Z" fill="#26364F"/>
    <path d="M131 183L153 181" stroke="#26364F" stroke-width="5" stroke-linecap="round"/>
    <path d="M153 181L162 184" stroke="#26364F" stroke-width="5" stroke-linecap="round"/>
    <path d="M91 175L105 177" stroke="#F05B50" stroke-width="3" stroke-linecap="round"/>

    <rect x="206" y="151" width="59" height="14" rx="2" fill="#26364F"/>
    <rect x="206" y="169" width="59" height="14" rx="2" fill="#26364F"/>
    <rect x="206" y="187" width="59" height="14" rx="2" fill="#26364F"/>
    <rect x="213" y="156" width="24" height="3" rx="1.5" fill="#F8FAFB"/>
    <rect x="213" y="174" width="24" height="3" rx="1.5" fill="#F8FAFB"/>
    <rect x="213" y="192" width="24" height="3" rx="1.5" fill="#F8FAFB"/>
    <circle cx="253" cy="158" r="2" fill="#26364F"/>
    <circle cx="259" cy="158" r="2" fill="#26364F"/>
    <circle cx="253" cy="176" r="2" fill="#26364F"/>
    <circle cx="259" cy="176" r="2" fill="#26364F"/>
    <circle cx="253" cy="194" r="2" fill="#26364F"/>
    <circle cx="259" cy="194" r="2" fill="#26364F"/>

    <path d="M72 188C72 184 75 181 79 181C82 181 85 183 86 186" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
  </svg>
  <h1>Site em Manutenção!</h1>
  <p class="subtitle">VOLTAREMOS EM BREVE</p>
</main>
<footer>
  <div class="contact">
    <strong>Você pode entrar em contato:</strong>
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
