-- Reverte 20261027_email_login_support.sql. Apaga a auditoria (exporte antes, se precisar guardá-la).
DROP TABLE IF EXISTS public.email_login_audit;
DROP FUNCTION IF EXISTS public.email_login_lookup(text);
