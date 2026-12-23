CREATE OR REPLACE FUNCTION public.planning_history_products_removed() RETURNS trigger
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
  WHERE EXISTS (SELECT 1 FROM public.projects p WHERE p.id = t.project_id)
  GROUP BY t.project_id, t.id, t.number;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.planning_history_products_removed() FROM PUBLIC, anon, authenticated;