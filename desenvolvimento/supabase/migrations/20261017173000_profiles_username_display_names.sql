-- Permit human-readable usernames with spaces and a larger length limit.
CREATE OR REPLACE FUNCTION public.profiles_protect_generated_username()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.username := LOWER(REGEXP_REPLACE(BTRIM(NEW.username), '[[:space:]]+', ' ', 'g'));
  IF NEW.username ~ '^user_[a-f0-9]{32}$'
     AND NEW.username <> 'user_' || REPLACE(NEW.id::TEXT, '-', '') THEN
    RAISE EXCEPTION 'Este username inicial e reservado.'
      USING ERRCODE = '23514', CONSTRAINT = 'profiles_generated_username_reserved';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_protect_generated_username() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_username_format_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format_check
  CHECK (
    username = LOWER(username)
    AND char_length(username) BETWEEN 3 AND 60
    AND username ~ '^[a-z0-9][a-z0-9 ._]*[a-z0-9]$'
  );
