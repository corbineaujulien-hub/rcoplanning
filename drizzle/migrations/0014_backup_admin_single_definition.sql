-- Seule définition du compte administrateur des sauvegardes : l'application, la fonction de sauvegarde
-- et les règles du stockage passent toutes par cette fonction.
CREATE OR REPLACE FUNCTION public.is_backup_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT lower(btrim(coalesce(auth.jwt() ->> 'email', ''))) = 'julien.corbineau@rector.fr'
$$;

REVOKE ALL ON FUNCTION public.is_backup_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_backup_admin() TO authenticated, service_role;

DROP POLICY IF EXISTS "Backup owner can read RCO backups" ON storage.objects;
DROP POLICY IF EXISTS "Backup owner can upload RCO backups" ON storage.objects;
DROP POLICY IF EXISTS "Backup owner can delete RCO backups" ON storage.objects;

CREATE POLICY "Backup admin can read RCO backups" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'sauvegardes-rco' AND (select public.is_backup_admin()));
CREATE POLICY "Backup admin can upload RCO backups" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'sauvegardes-rco' AND (select public.is_backup_admin()));
CREATE POLICY "Backup admin can delete RCO backups" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'sauvegardes-rco' AND (select public.is_backup_admin()));