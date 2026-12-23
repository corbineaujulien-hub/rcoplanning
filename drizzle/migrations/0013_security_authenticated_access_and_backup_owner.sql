-- Aucun accès anonyme aux tables métier, y compris celles qui avaient encore des droits inutiles.
REVOKE ALL ON TABLE public.adv_caution_tracking, public.adv_cautions_custom, public.adv_historique, public.adv_relances, public.adv_status, public.forecast_history, public.planning_history, public.project_factory_distances FROM anon;

-- Les agrégats d'avancement ne sont plus exécutables sans session.
REVOKE EXECUTE ON FUNCTION public.project_progress_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_progress_summary() TO authenticated, service_role;

-- Règles métier : contrôle explicite de la connexion, sans cloisonnement entre comptes connectés.
ALTER POLICY "Authenticated manage caution tracking" ON public.adv_caution_tracking TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read adv_cautions" ON public.adv_cautions_custom TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert adv_cautions" ON public.adv_cautions_custom TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update adv_cautions" ON public.adv_cautions_custom TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete adv_cautions" ON public.adv_cautions_custom TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read adv_historique" ON public.adv_historique TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert adv_historique" ON public.adv_historique TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update adv_historique" ON public.adv_historique TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete adv_historique" ON public.adv_historique TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read adv_relances" ON public.adv_relances TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert adv_relances" ON public.adv_relances TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update adv_relances" ON public.adv_relances TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete adv_relances" ON public.adv_relances TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read adv_status" ON public.adv_status TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert adv_status" ON public.adv_status TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update adv_status" ON public.adv_status TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete adv_status" ON public.adv_status TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read beam_elements" ON public.beam_elements TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert beam_elements" ON public.beam_elements TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update beam_elements" ON public.beam_elements TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete beam_elements" ON public.beam_elements TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read forecast_history" ON public.forecast_history TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert forecast_history" ON public.forecast_history TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update forecast_history" ON public.forecast_history TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete forecast_history" ON public.forecast_history TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read forecast_slots" ON public.forecast_slots TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert forecast_slots" ON public.forecast_slots TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update forecast_slots" ON public.forecast_slots TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete forecast_slots" ON public.forecast_slots TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read forecast_weeks" ON public.forecast_weeks TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert forecast_weeks" ON public.forecast_weeks TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update forecast_weeks" ON public.forecast_weeks TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete forecast_weeks" ON public.forecast_weeks TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read plans" ON public.plans TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert plans" ON public.plans TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update plans" ON public.plans TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete plans" ON public.plans TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read project_access_links" ON public.project_access_links TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert project_access_links" ON public.project_access_links TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update project_access_links" ON public.project_access_links TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete project_access_links" ON public.project_access_links TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read projects" ON public.projects TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert projects" ON public.projects TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update projects" ON public.projects TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete projects" ON public.projects TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read teams" ON public.teams TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert teams" ON public.teams TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update teams" ON public.teams TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete teams" ON public.teams TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read trucks" ON public.trucks TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated insert trucks" ON public.trucks TO authenticated WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated update trucks" ON public.trucks TO authenticated USING ((select auth.uid()) IS NOT NULL) WITH CHECK ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated delete trucks" ON public.trucks TO authenticated USING ((select auth.uid()) IS NOT NULL);

ALTER POLICY "Authenticated read planning_history" ON public.planning_history TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated read project_factory_distances" ON public.project_factory_distances TO authenticated USING ((select auth.uid()) IS NOT NULL);
ALTER POLICY "Authenticated read truck_elements" ON public.truck_elements TO authenticated USING ((select auth.uid()) IS NOT NULL);

-- Sauvegardes : lecture, écriture et suppression réservées au compte propriétaire.
DROP POLICY IF EXISTS "Authenticated can read RCO backups" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can upload RCO backups" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can delete RCO backups" ON storage.objects;

CREATE POLICY "Backup owner can read RCO backups" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'sauvegardes-rco' AND lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'julien.corbineau@rector.fr');
CREATE POLICY "Backup owner can upload RCO backups" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'sauvegardes-rco' AND lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'julien.corbineau@rector.fr');
CREATE POLICY "Backup owner can delete RCO backups" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'sauvegardes-rco' AND lower(coalesce((select auth.jwt() ->> 'email'), '')) = 'julien.corbineau@rector.fr');
