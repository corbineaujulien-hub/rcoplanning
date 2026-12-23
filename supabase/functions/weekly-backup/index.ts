// Sauvegarde globale hebdomadaire : génère un ZIP (1 JSON de réimport par chantier)
// et le stocke dans le bucket "sauvegardes-rco" (rétention : 10 dernières sauvegardes).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import JSZip from "https://esm.sh/jszip@3.10.1";
import { z } from "npm:zod@3";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BUCKET = "sauvegardes-rco";
const KEEP = 10;
// Deux appelants seulement : la tâche planifiée du lundi (secret partagé) et l'administrateur des sauvegardes.
const ScheduledBodySchema = z.object({ scheduled: z.literal(true) }).strict();
const ManualBodySchema = z.object({ manual: z.literal(true) }).strict();

const CHILD_TABLES = [
  "teams",
  "beam_elements",
  "trucks",
  "plans",
  "forecast_weeks",
  "forecast_slots",
  "forecast_history",
  "adv_status",
  "adv_cautions_custom",
  "adv_relances",
  "adv_historique",
  "adv_caution_tracking",
  "planning_history",
] as const;

// Même règle de nettoyage que src/utils/fileNames.ts (cleanFileName) — à garder identique :
// majuscules, accents convertis (É → E), espaces → « _ », tout autre caractère supprimé (dont « / »).
function cleanFileName(text: string | null | undefined, fallback = ""): string {
  const cleaned = (text || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/Œ/g, "OE").replace(/Æ/g, "AE")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

// Date du jour AAAA-MM-JJ en heure de Paris (les sauvegardes gardent ce format pour le tri chronologique).
function todayInParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

function createAdminClient() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

async function fetchAll(supabase: any, table: string, projectId: string) {
  const PAGE = 1000;
  let all: any[] = [];
  let page = 0;
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("project_id", projectId)
      .order("id", { ascending: true })
      .range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < PAGE) break;
    page++;
  }
  return all;
}

/** Même format que l'archivage externe côté application. */
async function generateReimportJSON(supabase: any, project: any) {
  const bundle: Record<string, unknown> = {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    project,
  };
  for (const table of CHILD_TABLES) {
    bundle[table] = await fetchAll(supabase, table, project.id);
  }
  return bundle;
}

async function buildGlobalBackup() {
  const supabase = createAdminClient();
  const { data: projects, error } = await supabase
    .from("projects")
    .select("*")
    .order("site_name", { ascending: true });
  if (error) throw error;
  const list = projects ?? [];

  const zip = new JSZip();
  const index = {
    version: "1.0",
    backup_date: new Date().toISOString(),
    total_projects: list.length,
    active_projects: list.filter((p: any) => !p.archived).length,
    archived_projects: list.filter((p: any) => p.archived).length,
    projects: [] as { otp: string; name: string; file: string; archived: boolean }[],
  };

  const used = new Set<string>();
  for (const project of list) {
    const data = await generateReimportJSON(supabase, project);
    let fileName = `Reimport_${cleanFileName(project.site_name || project.otp_number, "CHANTIER")}.json`;
    if (used.has(fileName)) {
      let n = 2;
      while (used.has(fileName.replace(/\.json$/, `_${n}.json`))) n++;
      fileName = fileName.replace(/\.json$/, `_${n}.json`);
    }
    used.add(fileName);
    zip.file(fileName, JSON.stringify(data, null, 2));
    index.projects.push({
      otp: project.otp_number ?? "",
      name: project.site_name ?? "",
      file: fileName,
      archived: !!project.archived,
    });
  }

  zip.file("index.json", JSON.stringify(index, null, 2));
  const zipBuffer: Uint8Array = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });
  return { zipBuffer, index };
}

async function cleanOldBackups(supabase: any) {
  const { data: files, error } = await supabase.storage
    .from(BUCKET)
    .list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  if (error) {
    console.error("list backups failed", error.message);
    return;
  }
  const zips = (files ?? []).filter((f: any) => f.name.endsWith(".zip"));
  const toDelete = zips.slice(KEEP).map((f: any) => f.name);
  if (toDelete.length > 0) {
    const { error: delError } = await supabase.storage
      .from(BUCKET)
      .remove([...toDelete, ...toDelete.map((n: string) => `meta/${n}.json`)]);
    if (delError) console.error("cleanup failed", delError.message);
    else console.log("old backups removed", toDelete);
  }
}

async function runBackup() {
  const supabase = createAdminClient();
  const { zipBuffer, index } = await buildGlobalBackup();

  const fileName = `sauvegarde_RCO_${todayInParis()}.zip`;
  const { error } = await supabase.storage.from(BUCKET).upload(fileName, zipBuffer, {
    contentType: "application/zip",
    upsert: true,
  });
  if (error) throw new Error(`Erreur upload sauvegarde : ${error.message}`);
  console.log(`Sauvegarde ${fileName} stockée avec succès (${zipBuffer.length} octets)`);

  // Métadonnées légères pour l'affichage côté application
  await supabase.storage.from(BUCKET).upload(
    `meta/${fileName}.json`,
    new TextEncoder().encode(JSON.stringify({
      file: fileName,
      backup_date: index.backup_date,
      total_projects: index.total_projects,
      active_projects: index.active_projects,
      archived_projects: index.archived_projects,
      size: zipBuffer.length,
    })),
    { contentType: "application/json", upsert: true },
  );

  await cleanOldBackups(supabase);
  return { fileName, size: zipBuffer.length, index };
}


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => null);

    // 1. Tâche planifiée du lundi : authentifiée par le secret partagé de planification.
    if (authenticateCronRequest(req) === null) {
      if (!ScheduledBodySchema.safeParse(body).success) return json({ ok: false, error: "Requête invalide" }, 400);
      // La sauvegarde dure plus longtemps que l'attente de l'appel planifié : elle se poursuit après la réponse.
      // @ts-ignore EdgeRuntime est fourni par l'environnement d'exécution.
      EdgeRuntime.waitUntil(runBackup().catch((err) => console.error("weekly-backup planifiée en échec", err)));
      return json({ ok: true, scheduled: true }, 202);
    }

    // 2. Déclenchement manuel : utilisateur connecté, puis administrateur des sauvegardes uniquement.
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return json({ ok: false, error: "Non autorisé" }, 401);
    const { data: { user }, error: authError } = await createAdminClient().auth.getUser(authHeader.slice(7));
    if (authError || !user) return json({ ok: false, error: "Non autorisé" }, 401);

    // Le compte administrateur est défini uniquement par la fonction is_backup_admin de la base.
    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: isAdmin, error: adminError } = await asUser.rpc("is_backup_admin");
    if (adminError || isAdmin !== true) {
      return json({ ok: false, error: "Accès réservé à l'administrateur des sauvegardes" }, 403);
    }

    const parsed = ManualBodySchema.safeParse(body);
    if (!parsed.success) return json({ ok: false, error: parsed.error.flatten().fieldErrors }, 400);

    const result = await runBackup();
    return json({ ok: true, total_projects: result.index.total_projects, file: result.fileName, size: result.size });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: String((err as Error).message ?? err) }, 500);
  }
});
