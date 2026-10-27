# E2E da página de login (Playwright + Chromium)
Usa um Supabase **simulado** (stubs.py) e bloqueia os CDNs; testa o código real das páginas.
    pip install playwright && playwright install chromium
    python3 tests/e2e-login/run.py        # a partir da raiz do projeto
