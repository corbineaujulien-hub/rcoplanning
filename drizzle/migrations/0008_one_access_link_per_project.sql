-- Un seul lien d'accès par chantier : on garde le lien administrateur (à défaut le plus ancien).
DELETE FROM public.project_access_links l
USING (
  SELECT id, row_number() OVER (
    PARTITION BY project_id
    ORDER BY (role = 'admin') DESC, created_at ASC, id ASC
  ) AS rn
  FROM public.project_access_links
) ranked
WHERE l.id = ranked.id AND ranked.rn > 1;

ALTER TABLE public.project_access_links
  ADD CONSTRAINT project_access_links_project_id_key UNIQUE (project_id);