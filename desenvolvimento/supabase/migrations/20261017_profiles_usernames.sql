-- Usernames publicos para contas Supabase Auth.
-- O username inicial usa o UUID (nao o e-mail) e pode ser alterado pelo usuario.
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT profiles_username_format_check
    CHECK (
        char_length(username) BETWEEN 3 AND 60
        AND username ~ '^[[:alnum:]][[:alnum:] ._]*[[:alnum:]]$'
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key
    ON public.profiles (LOWER(username));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_authenticated_select ON public.profiles;
CREATE POLICY profiles_authenticated_select
  ON public.profiles FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT UPDATE (username) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.profiles_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_set_updated_at();

CREATE OR REPLACE FUNCTION public.profiles_protect_generated_username()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.username := REGEXP_REPLACE(BTRIM(NEW.username), '[[:space:]]+', ' ', 'g');
  IF LOWER(NEW.username) ~ '^user_[a-f0-9]{32}$'
     AND LOWER(NEW.username) <> 'user_' || REPLACE(NEW.id::TEXT, '-', '') THEN
    RAISE EXCEPTION 'Este username inicial e reservado.'
      USING ERRCODE = '23514', CONSTRAINT = 'profiles_generated_username_reserved';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_protect_generated_username() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_protect_generated_username ON public.profiles;
CREATE TRIGGER profiles_protect_generated_username
  BEFORE INSERT OR UPDATE OF username ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_protect_generated_username();

CREATE OR REPLACE FUNCTION public.profiles_create_for_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, 'user_' || REPLACE(NEW.id::TEXT, '-', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_create_for_auth_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_create_for_auth_user ON auth.users;
CREATE TRIGGER profiles_create_for_auth_user
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.profiles_create_for_auth_user();

-- Backfill existing accounts with a deterministic, non-email username.
INSERT INTO public.profiles (id, username)
SELECT u.id, 'user_' || REPLACE(u.id::TEXT, '-', '')
  FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;

-- The existing user_id UUID is the only safe author association. Leave comments
-- without one untouched rather than guessing from historical author_name values.
CREATE OR REPLACE FUNCTION public.kanban_comments_set_profile_author()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  profile_username TEXT;
BEGIN
  NEW.user_id := COALESCE(NEW.user_id, auth.uid());
  IF NEW.user_id IS NOT NULL THEN
    SELECT p.username INTO profile_username
      FROM public.profiles AS p
     WHERE p.id = NEW.user_id;
  END IF;
  IF profile_username IS NOT NULL THEN
    NEW.author_name := profile_username;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.kanban_comments_set_profile_author() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS kanban_comments_set_profile_author ON public.kanban_comments;
CREATE TRIGGER kanban_comments_set_profile_author
  BEFORE INSERT ON public.kanban_comments
  FOR EACH ROW EXECUTE FUNCTION public.kanban_comments_set_profile_author();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime'
       AND schemaname = 'public'
       AND tablename = 'profiles'
  ) THEN
    RETURN;
  END IF;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
END;
$$;
