CREATE TABLE public.user_activity (
  user_id uuid PRIMARY KEY,
  last_seen_at timestamp with time zone NOT NULL DEFAULT now()
);
-- Aucun accès direct : la table n'est lue et écrite que par les deux fonctions ci-dessous.
REVOKE ALL ON public.user_activity FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_activity TO service_role;
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

-- Enregistre l'activité de l'utilisateur connecté, au plus une fois par heure. Renvoie true si la date a été écrite.
CREATE OR REPLACE FUNCTION public.touch_last_seen()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  n integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Non autorisé' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.user_activity AS a (user_id, last_seen_at) VALUES (uid, now())
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = now()
  WHERE a.last_seen_at <= now() - interval '1 hour';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;

-- Liste des comptes, réservée à l'administrateur des sauvegardes.
CREATE OR REPLACE FUNCTION public.list_user_accounts()
RETURNS TABLE(user_id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, last_seen_at timestamp with time zone)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT coalesce(public.is_backup_admin(), false) THEN
    RAISE EXCEPTION 'Accès réservé à l''administrateur' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.email::text, u.created_at, u.last_sign_in_at, a.last_seen_at
  FROM auth.users u
  LEFT JOIN public.user_activity a ON a.user_id = u.id
  ORDER BY lower(u.email), u.id;
END $$;

REVOKE ALL ON FUNCTION public.touch_last_seen() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_user_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_last_seen() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_user_accounts() TO authenticated;