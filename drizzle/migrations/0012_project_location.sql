-- Localisation des chantiers : position enregistrée une fois (jamais calculée à l'affichage).
ALTER TABLE public.projects
  ADD COLUMN latitude double precision,
  ADD COLUMN longitude double precision,
  ADD COLUMN geocode_source text,
  ADD COLUMN geocoded_at timestamp with time zone;
ALTER TABLE public.projects
  ADD CONSTRAINT projects_geocode_source_check CHECK (geocode_source IS NULL OR geocode_source IN ('auto', 'manuel')),
  ADD CONSTRAINT projects_position_check CHECK ((latitude IS NULL) = (longitude IS NULL));

-- Distances routières (poids lourd) et temps de trajet entre chaque usine et le chantier.
-- Écrites uniquement par la fonction serveur de localisation ; l'application ne fait que les lire.
CREATE TABLE public.project_factory_distances (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  factory_code text NOT NULL,
  distance_km numeric NOT NULL,
  duration_min numeric NOT NULL,
  computed_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, factory_code)
);

GRANT SELECT ON public.project_factory_distances TO authenticated;
GRANT ALL ON public.project_factory_distances TO service_role;
ALTER TABLE public.project_factory_distances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read project_factory_distances" ON public.project_factory_distances
  FOR SELECT TO authenticated USING (true);