-- Historique des modifications du planning : une ligne par modification, écrite par des déclencheurs.
CREATE TABLE public.planning_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  truck_id uuid,
  truck_number text NOT NULL DEFAULT '',
  action text NOT NULL CHECK (action IN ('truck_created', 'truck_deleted', 'truck_date', 'truck_time', 'truck_number', 'product_added', 'product_removed', 'product_moved', 'bulk')),
  old_value jsonb,
  new_value jsonb,
  batch_id uuid,
  user_email text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX planning_history_project_created_idx ON public.planning_history (project_id, created_at DESC);
CREATE INDEX planning_history_batch_idx ON public.planning_history (batch_id);

GRANT SELECT ON public.planning_history TO authenticated;
GRANT ALL ON public.planning_history TO service_role;
ALTER TABLE public.planning_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read planning_history" ON public.planning_history
  FOR SELECT TO authenticated USING (true);

-- Repères (copiés dans l'historique) d'une liste de produits ; « ? » pour un produit qui n'existe plus.
CREATE FUNCTION public.planning_history_reperes(p_ids text[]) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(coalesce(be.repere, '?') ORDER BY be.repere, x.id), '[]'::jsonb)
  FROM unnest(p_ids) AS x(id)
  LEFT JOIN public.beam_elements be
    ON be.id = CASE WHEN x.id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN x.id::uuid END
$$;
REVOKE ALL ON FUNCTION public.planning_history_reperes(text[]) FROM PUBLIC, anon, authenticated;

-- Camions créés : une ligne par camion, avec ses produits.
CREATE FUNCTION public.planning_history_trucks_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('rco.history_skip', true) = 'on' THEN RETURN NULL; END IF;
  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, new_value, batch_id, user_email)
  SELECT n.project_id, n.id, n.number, 'truck_created',
    jsonb_build_object('date', n.date, 'time', n.time, 'products', public.planning_history_reperes(ARRAY(
      SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(n.element_ids) = 'array' THEN n.element_ids ELSE '[]'::jsonb END)))),
    nullif(current_setting('rco.history_batch', true), '')::uuid,
    coalesce(auth.jwt() ->> 'email', '')
  FROM new_rows n;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_trucks_created() FROM PUBLIC, anon, authenticated;

-- Camions supprimés : une seule ligne par camion, avec la liste de ses produits (rien si le chantier lui-même est supprimé).
CREATE FUNCTION public.planning_history_trucks_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('rco.history_skip', true) = 'on' THEN RETURN NULL; END IF;
  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, batch_id, user_email)
  SELECT o.project_id, o.id, o.number, 'truck_deleted',
    jsonb_build_object('date', o.date, 'time', o.time, 'products', public.planning_history_reperes(ARRAY(
      SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(o.element_ids) = 'array' THEN o.element_ids ELSE '[]'::jsonb END)))),
    nullif(current_setting('rco.history_batch', true), '')::uuid,
    coalesce(auth.jwt() ->> 'email', '')
  FROM old_rows o
  WHERE EXISTS (SELECT 1 FROM public.projects p WHERE p.id = o.project_id);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_trucks_deleted() FROM PUBLIC, anon, authenticated;

-- Date, heure et numéro d'un camion : une ligne par valeur réellement modifiée.
CREATE FUNCTION public.planning_history_truck_updated() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  batch uuid := nullif(current_setting('rco.history_batch', true), '')::uuid;
  email text := coalesce(auth.jwt() ->> 'email', '');
BEGIN
  IF current_setting('rco.history_skip', true) = 'on' THEN RETURN NULL; END IF;
  IF NEW.number IS DISTINCT FROM OLD.number THEN
    INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, new_value, batch_id, user_email)
    VALUES (NEW.project_id, NEW.id, NEW.number, 'truck_number',
      jsonb_build_object('truck_number', OLD.number), jsonb_build_object('truck_number', NEW.number), batch, email);
  END IF;
  IF NEW.date IS DISTINCT FROM OLD.date THEN
    INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, new_value, batch_id, user_email)
    VALUES (NEW.project_id, NEW.id, NEW.number, 'truck_date',
      jsonb_build_object('date', OLD.date), jsonb_build_object('date', NEW.date), batch, email);
  END IF;
  IF NEW.time IS DISTINCT FROM OLD.time THEN
    INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, new_value, batch_id, user_email)
    VALUES (NEW.project_id, NEW.id, NEW.number, 'truck_time',
      jsonb_build_object('time', OLD.time), jsonb_build_object('time', NEW.time), batch, email);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_truck_updated() FROM PUBLIC, anon, authenticated;

-- Produits ajoutés à un camion existant : une ligne par camion (rien pour un camion créé dans la même opération).
CREATE FUNCTION public.planning_history_products_added() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('rco.history_skip', true) = 'on' THEN RETURN NULL; END IF;
  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, new_value, batch_id, user_email)
  SELECT t.project_id, t.id, t.number, 'product_added',
    jsonb_build_object('products', public.planning_history_reperes(array_agg(n.element_id))),
    nullif(current_setting('rco.history_batch', true), '')::uuid,
    coalesce(auth.jwt() ->> 'email', '')
  FROM new_rows n
  JOIN public.trucks t ON t.id = n.truck_id
  WHERE t.created_at IS DISTINCT FROM now()
  GROUP BY t.project_id, t.id, t.number;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_products_added() FROM PUBLIC, anon, authenticated;

-- Produits retirés d'un camion : une ligne par camion (rien si le camion lui-même est supprimé).
CREATE FUNCTION public.planning_history_products_removed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('rco.history_skip', true) = 'on' THEN RETURN NULL; END IF;
  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, batch_id, user_email)
  SELECT t.project_id, t.id, t.number, 'product_removed',
    jsonb_build_object('products', public.planning_history_reperes(array_agg(o.element_id))),
    nullif(current_setting('rco.history_batch', true), '')::uuid,
    coalesce(auth.jwt() ->> 'email', '')
  FROM old_rows o
  JOIN public.trucks t ON t.id = o.truck_id
  GROUP BY t.project_id, t.id, t.number;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_products_removed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER planning_history_trucks_insert
  AFTER INSERT ON public.trucks
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.planning_history_trucks_created();

CREATE TRIGGER planning_history_trucks_delete
  AFTER DELETE ON public.trucks
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.planning_history_trucks_deleted();

CREATE TRIGGER planning_history_trucks_update
  AFTER UPDATE ON public.trucks
  FOR EACH ROW
  WHEN (OLD.number IS DISTINCT FROM NEW.number OR OLD.date IS DISTINCT FROM NEW.date OR OLD.time IS DISTINCT FROM NEW.time)
  EXECUTE FUNCTION public.planning_history_truck_updated();

CREATE TRIGGER planning_history_truck_elements_insert
  AFTER INSERT ON public.truck_elements
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.planning_history_products_added();

CREATE TRIGGER planning_history_truck_elements_delete
  AFTER DELETE ON public.truck_elements
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.planning_history_products_removed();

-- Déplacement d'un produit d'un camion à un autre, en une seule opération : une seule ligne « déplacé ».
CREATE FUNCTION public.move_truck_element(p_element_id text, p_from uuid, p_to uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  src public.trucks;
  dst public.trucks;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Non autorisé' USING ERRCODE = '42501'; END IF;
  IF p_from = p_to THEN RETURN; END IF;
  PERFORM 1 FROM public.trucks WHERE id IN (p_from, p_to) ORDER BY id FOR UPDATE;
  SELECT * INTO src FROM public.trucks WHERE id = p_from;
  SELECT * INTO dst FROM public.trucks WHERE id = p_to;
  IF dst.id IS NULL THEN RETURN; END IF;

  IF src.id IS NULL OR src.project_id <> dst.project_id
     OR NOT (coalesce(src.element_ids, '[]'::jsonb) ? p_element_id) THEN
    -- Le produit n'est pas dans le camion d'origine : simple ajout, enregistré comme tel.
    UPDATE public.trucks
    SET element_ids = (coalesce(element_ids, '[]'::jsonb) - p_element_id) || to_jsonb(p_element_id),
        forced_category = NULL, forced_category_reason = NULL
    WHERE id = p_to;
    RETURN;
  END IF;

  PERFORM set_config('rco.history_skip', 'on', true);
  UPDATE public.trucks
  SET element_ids = element_ids - p_element_id, forced_category = NULL, forced_category_reason = NULL
  WHERE id = p_from;
  UPDATE public.trucks
  SET element_ids = (coalesce(element_ids, '[]'::jsonb) - p_element_id) || to_jsonb(p_element_id),
      forced_category = NULL, forced_category_reason = NULL
  WHERE id = p_to;
  PERFORM set_config('rco.history_skip', 'off', true);

  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, new_value, batch_id, user_email)
  VALUES (dst.project_id, dst.id, dst.number, 'product_moved',
    jsonb_build_object('truck_id', src.id, 'truck_number', src.number),
    jsonb_build_object('truck_number', dst.number, 'products', public.planning_history_reperes(ARRAY[p_element_id])),
    nullif(current_setting('rco.history_batch', true), '')::uuid,
    coalesce(auth.jwt() ->> 'email', ''));
END $$;
REVOKE ALL ON FUNCTION public.move_truck_element(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_truck_element(text, uuid, uuid) TO authenticated, service_role;

-- Modification de la date et de l'heure de plusieurs camions en une seule opération :
-- une ligne de synthèse, les lignes de détail portent le même identifiant de lot.
CREATE FUNCTION public.bulk_update_trucks(p_project_id uuid, p_changes jsonb, p_summary jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  batch uuid := gen_random_uuid();
  n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Non autorisé' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('rco.history_batch', batch::text, true);
  UPDATE public.trucks t
  SET date = coalesce(c.date, t.date), "time" = coalesce(c."time", t."time")
  FROM jsonb_to_recordset(coalesce(p_changes, '[]'::jsonb)) AS c(id uuid, date text, "time" text)
  WHERE t.id = c.id AND t.project_id = p_project_id
    AND (coalesce(c.date, t.date), coalesce(c."time", t."time")) IS DISTINCT FROM (t.date, t."time");
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('rco.history_batch', '', true);
  IF n > 0 THEN
    INSERT INTO public.planning_history (project_id, action, new_value, batch_id, user_email)
    VALUES (p_project_id, 'bulk', coalesce(p_summary, '{}'::jsonb) || jsonb_build_object('count', n), batch,
      coalesce(auth.jwt() ->> 'email', ''));
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.bulk_update_trucks(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulk_update_trucks(uuid, jsonb, jsonb) TO authenticated, service_role;

-- Suppression de tous les camions d'un chantier en une seule opération, avec une ligne de synthèse.
CREATE FUNCTION public.delete_all_trucks(p_project_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  batch uuid := gen_random_uuid();
  n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Non autorisé' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('rco.history_batch', batch::text, true);
  DELETE FROM public.trucks WHERE project_id = p_project_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('rco.history_batch', '', true);
  IF n > 0 THEN
    INSERT INTO public.planning_history (project_id, action, new_value, batch_id, user_email)
    VALUES (p_project_id, 'bulk', jsonb_build_object('kind', 'delete_all', 'count', n), batch,
      coalesce(auth.jwt() ->> 'email', ''));
  END IF;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.delete_all_trucks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_all_trucks(uuid) TO authenticated, service_role;

-- Réimportation : camions recréés sans lignes d'historique (droits de l'utilisateur connecté).
CREATE FUNCTION public.import_trucks(p_rows jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM set_config('rco.history_skip', 'on', true);
  INSERT INTO public.trucks (id, project_id, number, date, "time", element_ids, comment, team_id, transporter, handling_means, forced_category, forced_category_reason)
  SELECT r.id, r.project_id, coalesce(r.number, ''), coalesce(r.date, ''), coalesce(r."time", ''),
    coalesce(r.element_ids, '[]'::jsonb), coalesce(r.comment, ''), r.team_id, coalesce(r.transporter, ''),
    coalesce(r.handling_means, '{}'::jsonb), r.forced_category, r.forced_category_reason
  FROM jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) AS r(id uuid, project_id uuid, number text, date text, "time" text,
    element_ids jsonb, comment text, team_id uuid, transporter text, handling_means jsonb, forced_category text, forced_category_reason text);
  PERFORM set_config('rco.history_skip', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.import_trucks(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_trucks(jsonb) TO authenticated, service_role;

-- Réimportation : historique restauré puis une seule ligne « Réimportation du chantier ».
-- Réservée à un chantier qui vient d'être créé (moins d'une heure).
CREATE FUNCTION public.import_planning_history(p_project_id uuid, p_rows jsonb, p_done boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Non autorisé' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = p_project_id AND p.created_at > now() - interval '1 hour') THEN
    RAISE EXCEPTION 'Historique non restauré : ce chantier ne vient pas d''être réimporté' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.planning_history (project_id, truck_id, truck_number, action, old_value, new_value, batch_id, user_email, created_at)
  SELECT p_project_id, r.truck_id, coalesce(r.truck_number, ''), r.action, r.old_value, r.new_value, r.batch_id,
    coalesce(r.user_email, ''), coalesce(r.created_at, now())
  FROM jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) AS r(truck_id uuid, truck_number text, action text,
    old_value jsonb, new_value jsonb, batch_id uuid, user_email text, created_at timestamp with time zone)
  WHERE r.action IN ('truck_created', 'truck_deleted', 'truck_date', 'truck_time', 'truck_number', 'product_added', 'product_removed', 'product_moved', 'bulk');
  IF p_done THEN
    INSERT INTO public.planning_history (project_id, action, new_value, user_email)
    VALUES (p_project_id, 'bulk', jsonb_build_object('kind', 'reimport'), coalesce(auth.jwt() ->> 'email', ''));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.import_planning_history(uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_planning_history(uuid, jsonb, boolean) TO authenticated, service_role;

-- Utilisateurs présents dans l'historique d'un chantier (liste du filtre « Utilisateur »).
CREATE FUNCTION public.planning_history_users(p_project_id uuid) RETURNS TABLE (user_email text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT DISTINCT h.user_email FROM public.planning_history h WHERE h.project_id = p_project_id ORDER BY 1
$$;
REVOKE ALL ON FUNCTION public.planning_history_users(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.planning_history_users(uuid) TO authenticated, service_role;