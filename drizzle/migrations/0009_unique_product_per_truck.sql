LOCK TABLE public.trucks IN SHARE ROW EXCLUSIVE MODE;

-- Rattachement produit → camion : la clé primaire garantit qu'un produit n'est que dans un seul camion.
CREATE TABLE public.truck_elements (
  element_id text PRIMARY KEY,
  truck_id uuid NOT NULL REFERENCES public.trucks(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX truck_elements_truck_id_idx ON public.truck_elements (truck_id);
CREATE INDEX truck_elements_project_id_idx ON public.truck_elements (project_id);

ALTER TABLE public.truck_elements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.truck_elements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.truck_elements TO authenticated;
GRANT ALL ON public.truck_elements TO service_role;
CREATE POLICY "Authenticated read truck_elements" ON public.truck_elements
  FOR SELECT TO authenticated USING (true);

-- Tenue à jour depuis trucks.element_ids ; refuse un produit déjà chargé dans un autre camion.
CREATE FUNCTION public.sync_truck_elements() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ids text[];
  conflicts jsonb;
BEGIN
  SELECT coalesce(array_agg(DISTINCT v), '{}') INTO ids
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(NEW.element_ids) = 'array' THEN NEW.element_ids ELSE '[]'::jsonb END
  ) AS v;

  DELETE FROM public.truck_elements WHERE truck_id = NEW.id AND element_id <> ALL (ids);

  BEGIN
    INSERT INTO public.truck_elements (element_id, truck_id, project_id)
    SELECT e, NEW.id, NEW.project_id
    FROM unnest(ids) AS e
    WHERE NOT EXISTS (
      SELECT 1 FROM public.truck_elements te WHERE te.element_id = e AND te.truck_id = NEW.id
    );
  EXCEPTION WHEN unique_violation THEN
    SELECT jsonb_agg(jsonb_build_object('element_id', te.element_id, 'truck_id', te.truck_id, 'truck_number', t.number))
    INTO conflicts
    FROM public.truck_elements te
    JOIN public.trucks t ON t.id = te.truck_id
    WHERE te.element_id = ANY (ids) AND te.truck_id <> NEW.id;
    RAISE EXCEPTION 'PRODUCT_ALREADY_LOADED'
      USING ERRCODE = 'unique_violation', DETAIL = coalesce(conflicts, '[]'::jsonb)::text;
  END;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_truck_elements() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trucks_sync_elements_insert
  AFTER INSERT ON public.trucks
  FOR EACH ROW EXECUTE FUNCTION public.sync_truck_elements();

CREATE TRIGGER trucks_sync_elements_update
  AFTER UPDATE ON public.trucks
  FOR EACH ROW WHEN (OLD.element_ids IS DISTINCT FROM NEW.element_ids)
  EXECUTE FUNCTION public.sync_truck_elements();

-- Reprise des rattachements existants.
INSERT INTO public.truck_elements (element_id, truck_id, project_id)
SELECT DISTINCT e.value, t.id, t.project_id
FROM public.trucks t, jsonb_array_elements_text(coalesce(t.element_ids, '[]'::jsonb)) AS e(value);