-- Suporte ao "acesso só com e-mail" (restrito à rede da empresa). Aditivo e reversível.
-- Nada daqui é acessível por anon/authenticated: só a chave de serviço, usada exclusivamente
-- pela função serverless api/auth/email-login.js.
-- Reversão: supabase/rollback/20261027_email_login_support_down.sql

-- 1) Consulta: o e-mail existe em Authentication → Users e está ativo? Devolve o id ou NULL.
CREATE OR REPLACE FUNCTION public.email_login_lookup(p_email text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
  SELECT u.id
  FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until < now())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.email_login_lookup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_login_lookup(text) TO service_role;

-- 2) Auditoria e base dos limites de tentativas.
CREATE TABLE IF NOT EXISTS public.email_login_audit (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  email      text        NOT NULL,
  ip         text,
  outcome    text        NOT NULL CHECK (outcome IN ('success','unknown_user','domain_blocked','rate_limited','error')),
  user_id    uuid
);

CREATE INDEX IF NOT EXISTS email_login_audit_created_idx ON public.email_login_audit (created_at);
CREATE INDEX IF NOT EXISTS email_login_audit_ip_idx      ON public.email_login_audit (ip, created_at);
CREATE INDEX IF NOT EXISTS email_login_audit_email_idx   ON public.email_login_audit (email, created_at);

-- RLS ligada e SEM políticas: ninguém além do service_role lê ou grava.
ALTER TABLE public.email_login_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_login_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.email_login_audit TO service_role;

COMMENT ON TABLE public.email_login_audit IS 'Tentativas de acesso só com e-mail (auditoria e limite de tentativas). Sugestão: apagar registros com mais de 90 dias.';
