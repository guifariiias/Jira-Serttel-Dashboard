-- Normalize usernames submitted directly to PostgreSQL as well as through the app.
CREATE OR REPLACE FUNCTION public.profiles_protect_generated_username()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.username := LOWER(BTRIM(NEW.username));
  IF NEW.username ~ '^user_[a-f0-9]{32}$'
     AND NEW.username <> 'user_' || REPLACE(NEW.id::TEXT, '-', '') THEN
    RAISE EXCEPTION 'Este username inicial e reservado.'
      USING ERRCODE = '23514', CONSTRAINT = 'profiles_generated_username_reserved';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_protect_generated_username() FROM PUBLIC, anon, authenticated;
