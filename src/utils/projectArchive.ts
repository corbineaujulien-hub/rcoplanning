import { parseLocalDate, writeExcelDateCell } from './dates';
import JSZip from 'jszip';
import { getISOWeekAndYear } from '@/utils/isoWeek';
import { getDefaultAdv } from '@/utils/adv';
import { remapTrackingRows } from '@/utils/cautionTracking';
import { buildFileName, chantierFileLabel, reimportFileName } from '@/utils/fileNames';
import { saveAs } from 'file-saver';
import XLSX from 'xlsx-js-style';
import { fetchAllRows } from './fetchAll';
import { elementFromRow, projectInfoFromRow, truckFromRow } from './rowMappers';
import { keepFirstTruckPerElement } from './truckElements';
import { requestProjectLocation } from './projectLocation';
import { supabase } from '@/integrations/supabase/client';
import { BeamElement, Truck, Team, TRANSPORT_CATEGORIES } from '@/types/delivery';
import { getEffectiveCategory } from '@/utils/transportUtils';
import { exportAllWeeksPdf } from '@/utils/pdfExportUtils';
import { exportWeeklyExcelStyled } from '@/utils/weeklyExcelExport';

const sb = supabase as any;

export const ARCHIVE_FORMAT_VERSION = 1;

export interface ProjectBundle {
  formatVersion: number;
  exportedAt: string;
  project: any;
  teams: any[];
  beam_elements: any[];
  trucks: any[];
  plans: any[];
  forecast_weeks: any[];
  forecast_slots: any[];
  forecast_history: any[];
  adv_status: any[];
  adv_cautions_custom: any[];
  adv_relances: any[];
  adv_historique: any[];
  adv_caution_tracking?: any[];
  /** Historique des modifications du planning (absent des archives antérieures à sa mise en place). */
  planning_history?: any[];
}

/** Toutes les lignes d'une table pour un chantier (lecture paginée commune, triée par identifiant). */
function fetchAll(table: string, projectId: string): Promise<any[]> {
  return fetchAllRows(table, '*', { filter: q => q.eq('project_id', projectId) });
}

export async function fetchProjectBundle(projectId: string): Promise<ProjectBundle> {
  const { data: project, error } = await sb.from('projects').select('*').eq('id', projectId).single();
  if (error) throw error;
  const [teams, beam_elements, trucks, plans, forecast_weeks, forecast_slots, forecast_history,
    adv_status, adv_cautions_custom, adv_relances, adv_historique, adv_caution_tracking, planning_history] = await Promise.all([
    fetchAll('teams', projectId),
    fetchAll('beam_elements', projectId),
    fetchAll('trucks', projectId),
    fetchAll('plans', projectId),
    fetchAll('forecast_weeks', projectId),
    fetchAll('forecast_slots', projectId),
    fetchAll('forecast_history', projectId),
    fetchAll('adv_status', projectId),
    fetchAll('adv_cautions_custom', projectId),
    fetchAll('adv_relances', projectId),
    fetchAll('adv_historique', projectId),
    fetchAll('adv_caution_tracking', projectId),
    fetchAll('planning_history', projectId),
  ]);
  return {
    formatVersion: ARCHIVE_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    project, teams, beam_elements, trucks, plans, forecast_weeks, forecast_slots,
    forecast_history, adv_status, adv_cautions_custom, adv_relances, adv_historique, adv_caution_tracking, planning_history,
  };
}

export function buildDatabaseWorkbook(elements: BeamElement[], trucks: Truck[], teams: Team[]): XLSX.WorkBook {
  const elementTruck = new Map<string, Truck>();
  trucks.forEach(t => t.elementIds.forEach(id => elementTruck.set(id, t)));
  const elementById = new Map(elements.map(e => [e.id, e]));
  const showTeam = teams.length > 1;
  const rows = elements.map(el => {
    const truck = elementTruck.get(el.id);
    const truckEls = truck ? truck.elementIds.map(id => elementById.get(id)).filter(Boolean) as BeamElement[] : [];
    const row: Record<string, string | number> = {
      'N° Repère': el.repere,
      'Zone': el.zone,
      'Type de produit': el.productType,
      'Section': el.section,
      'Longueur (m)': el.length,
      'Poids (t)': el.weight,
      'Usine': el.factory,
      'Numéro camion': truck ? truck.number : '',
      'Date camion': '', // écrite ensuite comme vraie date Excel
      'Catégorie de transport': truck ? TRANSPORT_CATEGORIES[getEffectiveCategory(truck, truckEls)].label : '',
      'Transporteur': truck?.transporter?.trim() || '',
      'Moyen de manutention': truck?.handlingMeans?.[el.factory] || '',
    };
    if (showTeam) row['Équipe'] = truck?.teamId ? (teams.find(t => t.id === truck.teamId)?.name || '') : '';
    return row;
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const colDate = rows.length > 0 ? Object.keys(rows[0]).indexOf('Date camion') : -1;
  elements.forEach((el, i) => {
    const date = elementTruck.get(el.id)?.date;
    if (date && colDate >= 0) writeExcelDateCell(ws, XLSX.utils.encode_cell({ r: i + 1, c: colDate }), date);
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Base de données');
  return wb;
}

function buildDatabaseExcelBlob(elements: BeamElement[], trucks: Truck[], teams: Team[]): Blob {
  const wb = buildDatabaseWorkbook(elements, trucks, teams);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export interface ArchiveContentSummary {
  weeks: number;
  trucks: number;
  elements: number;
  plans: number;
}

export function summarizeBundle(b: ProjectBundle): ArchiveContentSummary {
  const weekKeys = new Set<string>();
  b.trucks.forEach(t => {
    if (!t.date) return;
    const d = parseLocalDate(t.date);
    weekKeys.add(`${getISOWeekAndYear(d).year}-${String(getISOWeekAndYear(d).week).padStart(2, '0')}`);
  });
  return { weeks: weekKeys.size, trucks: b.trucks.length, elements: b.beam_elements.length, plans: b.plans.length };
}

/** Build and download a full ZIP archive of a project. */
export async function exportProjectArchiveZip(projectId: string): Promise<void> {
  const bundle = await fetchProjectBundle(projectId);
  const projectInfo = projectInfoFromRow(bundle.project);
  const elements = bundle.beam_elements.map(elementFromRow);
  const trucks = bundle.trucks.map(truckFromRow);
  const teams: Team[] = bundle.teams
    .map(t => ({ id: t.id, projectId: t.project_id, name: t.name, sortOrder: t.sort_order }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const elementById = new Map(elements.map(e => [e.id, e]));
  const getTruckElements = (truckId: string): BeamElement[] => {
    const t = trucks.find(x => x.id === truckId);
    if (!t) return [];
    return t.elementIds.map(id => elementById.get(id)).filter(Boolean) as BeamElement[];
  };

  // Weeks present in the planning, chronological
  const weekMap = new Map<string, { weekNumber: number; year: number }>();
  trucks.forEach(t => {
    if (!t.date) return;
    const d = parseLocalDate(t.date);
    const wn = getISOWeekAndYear(d).week;
    const y = getISOWeekAndYear(d).year;
    weekMap.set(`${y}-${wn}`, { weekNumber: wn, year: y });
  });
  const weeklyTabs = Array.from(weekMap.values()).sort((a, b) => a.year - b.year || a.weekNumber - b.weekNumber);
  const totalSiteWeight = elements.reduce((s, e) => s + e.weight, 0);

  const zip = new JSZip();
  const chantier = chantierFileLabel(projectInfo);

  if (weeklyTabs.length > 0) {
    const pdfBlob = await exportAllWeeksPdf(
      weeklyTabs, trucks, getTruckElements, projectInfo, totalSiteWeight, trucks,
      elements, '', undefined, teams.map(t => ({ id: t.id, name: t.name })), true,
    );
    if (pdfBlob) zip.file(buildFileName({ type: 'planning_complet', chantier, extension: 'pdf' }), pdfBlob);

    const xlsxBlob = exportWeeklyExcelStyled({
      selectedWeeks: weeklyTabs, allowedTrucks: trucks, getTruckElements,
      projectInfo, teams, mode: 'all', asBlob: true,
    });
    if (xlsxBlob) zip.file(buildFileName({ type: 'planning_complet', chantier, extension: 'xlsx' }), xlsxBlob);
  }

  zip.file(buildFileName({ type: 'base_donnees', chantier, extension: 'xlsx' }), buildDatabaseExcelBlob(elements, trucks, teams));
  zip.file(reimportFileName(chantier), JSON.stringify(bundle, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  saveAs(blob, buildFileName({ type: 'archive', chantier, date: new Date(), extension: 'zip' }));
}

export { reimportFileName };

export interface BackupIndexEntry {
  otp: string;
  name: string;
  file: string;
  archived: boolean;
}

export interface BackupIndex {
  version: string;
  backup_date: string;
  total_projects: number;
  active_projects: number;
  archived_projects: number;
  projects: BackupIndexEntry[];
}

export interface GlobalBackupFile {
  index: BackupIndex;
  zip: JSZip;
}

/** Detect and read a global backup ZIP (contains index.json). Returns null if not one. */
export async function readGlobalBackupFile(file: File): Promise<GlobalBackupFile | null> {
  if (!file.name.toLowerCase().endsWith('.zip')) return null;
  const zip = await JSZip.loadAsync(file);
  const idx = zip.file('index.json');
  if (!idx) return null;
  const index = JSON.parse(await idx.async('string')) as BackupIndex;
  if (!Array.isArray(index?.projects)) return null;
  return { index, zip };
}

export interface BulkImportResult {
  imported: number;
  failed: { name: string; error: string }[];
}

/** Import every project contained in a global backup ZIP, sequentially. */
export async function importGlobalBackup(
  backup: GlobalBackupFile,
  onProgress?: (done: number, total: number, currentName: string) => void,
): Promise<BulkImportResult> {
  const total = backup.index.projects.length;
  const failed: { name: string; error: string }[] = [];
  let imported = 0;
  for (let i = 0; i < total; i++) {
    const entry = backup.index.projects[i];
    onProgress?.(i, total, entry.name || entry.otp || entry.file);
    try {
      const f = backup.zip.file(entry.file);
      if (!f) throw new Error('fichier manquant dans le ZIP');
      const bundle = JSON.parse(await f.async('string')) as ProjectBundle;
      if (!bundle?.project?.id) throw new Error('données du chantier manquantes');
      await importProjectBundle(bundle);
      imported++;
    } catch (err: any) {
      failed.push({ name: entry.name || entry.file, error: err?.message || String(err) });
    }
    onProgress?.(i + 1, total, entry.name || entry.file);
  }
  return { imported, failed };
}

/** Read a ZIP (or raw JSON) archive file and return its reimport bundle. */
export async function readArchiveFile(file: File): Promise<ProjectBundle> {
  let text: string;
  if (file.name.toLowerCase().endsWith('.json')) {
    text = await file.text();
  } else {
    const zip = await JSZip.loadAsync(file);
    const entry = zip.file('reimport.json')
      || zip.file(/Reimport_.*\.json$/i)[0]
      || zip.file(/reimport\.json$/i)[0];
    if (!entry) throw new Error("Le fichier ZIP ne contient pas de fichier de réimportation");
    text = await entry.async('string');
  }
  const bundle = JSON.parse(text) as ProjectBundle;
  if (!bundle?.project?.id) throw new Error('Archive invalide : données du chantier manquantes');
  return bundle;
}


/** Appelle une fonction de la base par lots de 500 lignes (au moins une fois si `always`). */
async function callBatched(fn: string, rows: any[], params: (batch: any[], last: boolean) => Record<string, unknown>, always = false) {
  const SIZE = 500;
  for (let i = 0; i < rows.length || (always && i === 0); i += SIZE) {
    const { error } = await sb.rpc(fn, params(rows.slice(i, i + SIZE), i + SIZE >= rows.length));
    if (error) throw error;
  }
}

/** Historique d'une archive rattaché au chantier recréé : nouveaux identifiants de camion et de lot. */
export function remapHistoryRows(rows: any[], truckIdMap: Map<string, string>): any[] {
  const batchIdMap = new Map<string, string>();
  const newBatch = (id: string) => batchIdMap.get(id) || (batchIdMap.set(id, crypto.randomUUID()), batchIdMap.get(id)!);
  return rows.map(r => ({
    truck_id: r.truck_id ? (truckIdMap.get(r.truck_id) || null) : null,
    truck_number: r.truck_number ?? '',
    action: r.action,
    old_value: r.old_value ?? null,
    new_value: r.new_value ?? null,
    batch_id: r.batch_id ? newBatch(r.batch_id) : null,
    user_email: r.user_email ?? '',
    created_at: r.created_at,
  }));
}

async function insertBatched(table: string, rows: any[]) {
  const SIZE = 500;
  for (let i = 0; i < rows.length; i += SIZE) {
    const { error } = await sb.from(table).insert(rows.slice(i, i + SIZE));
    if (error) throw error;
  }
}

export interface ImportResult {
  projectId: string;
  token: string;
}

/** Re-create a project (and all its data) from a bundle. Returns new id + access token. */
export async function importProjectBundle(bundle: ProjectBundle, otpNumber?: string): Promise<ImportResult> {
  const newProjectId = crypto.randomUUID();
  const { id: _id, created_at: _c, updated_at: _u, ...projRest } = bundle.project;
  const { error: pErr } = await sb.from('projects').insert({
    ...projRest,
    design_manager: projRest.design_manager ?? null,
    id: newProjectId,
    otp_number: otpNumber ?? projRest.otp_number,
    archived: true,
  });
  if (pErr) throw pErr;

  const teamIdMap = new Map<string, string>();
  const teamRows = bundle.teams.map(t => {
    const nid = crypto.randomUUID();
    teamIdMap.set(t.id, nid);
    return { id: nid, project_id: newProjectId, name: t.name, sort_order: t.sort_order };
  });
  await insertBatched('teams', teamRows);

  const elemIdMap = new Map<string, string>();
  const elemRows = bundle.beam_elements.map(e => {
    const nid = crypto.randomUUID();
    elemIdMap.set(e.id, nid);
    const { id: _i, created_at: _cc, project_id: _p, ...rest } = e;
    return { ...rest, id: nid, project_id: newProjectId };
  });
  await insertBatched('beam_elements', elemRows);

  // Un produit ne peut être que dans un seul camion (contrainte de la base) : dans une ancienne
  // archive qui en contiendrait un en double, il reste dans le premier camion.
  const truckElementIds = keepFirstTruckPerElement(bundle.trucks.map(t =>
    ((t.element_ids as string[]) || []).map(id => elemIdMap.get(id)).filter(Boolean) as string[]));
  const truckIdMap = new Map<string, string>();
  const truckRows = bundle.trucks.map((t, index) => {
    const { id: oldId, created_at: _cc, project_id: _p, team_id, element_ids: _e, ...rest } = t;
    const nid = crypto.randomUUID();
    truckIdMap.set(oldId, nid);
    return {
      ...rest,
      id: nid,
      project_id: newProjectId,
      team_id: team_id ? (teamIdMap.get(team_id) || null) : null,
      element_ids: truckElementIds[index],
    };
  });
  // Les camions recréés ne génèrent aucune ligne d'historique : l'historique de l'archive est restauré tel quel,
  // suivi d'une seule ligne « Réimportation du chantier ».
  await callBatched('import_trucks', truckRows, batch => ({ p_rows: batch }));
  await callBatched('import_planning_history', remapHistoryRows(bundle.planning_history || [], truckIdMap),
    (batch, last) => ({ p_project_id: newProjectId, p_rows: batch, p_done: last }), true);

  const simple = (rows: any[]) => rows.map(r => {
    const { id: _i, created_at: _c2, updated_at: _u2, project_id: _p, ...rest } = r;
    return { ...rest, project_id: newProjectId };
  });

  await insertBatched('plans', simple(bundle.plans));
  await insertBatched('forecast_weeks', simple(bundle.forecast_weeks));
  await insertBatched('forecast_slots', simple(bundle.forecast_slots));
  await insertBatched('forecast_history', simple(bundle.forecast_history));
  await insertBatched('adv_status', simple(bundle.adv_status?.length ? bundle.adv_status.map(a => ({ ...getDefaultAdv(!!projRest.supply_only), ...a })) : [getDefaultAdv(!!projRest.supply_only)]));

  const cautionIdMap = new Map<string, string>();
  const cautionRows = bundle.adv_cautions_custom.map(c => {
    const nid = crypto.randomUUID();
    cautionIdMap.set(c.id, nid);
    const { id: _i, created_at: _c2, updated_at: _u2, project_id: _p, ...rest } = c;
    return { ...rest, id: nid, project_id: newProjectId };
  });
  await insertBatched('adv_cautions_custom', cautionRows);
  await insertBatched('adv_caution_tracking', remapTrackingRows(bundle.adv_caution_tracking || [], newProjectId, cautionIdMap));

  const relanceRows = bundle.adv_relances.map(r => {
    const { id: _i, created_at: _c2, updated_at: _u2, project_id: _p, source_id, ...rest } = r;
    return {
      ...rest,
      project_id: newProjectId,
      source_id: source_id ? (cautionIdMap.get(source_id) || null) : null,
    };
  });
  await insertBatched('adv_relances', relanceRows);
  await insertBatched('adv_historique', simple(bundle.adv_historique));

  const { data: link, error: lErr } = await sb.from('project_access_links')
    .insert({ project_id: newProjectId, role: 'admin', label: 'Import' })
    .select('token').single();
  if (lErr) throw lErr;

  // Les distances ne sont pas dans l'archive : elles sont recalculées. Une archive sans position
  // (antérieure à la carte) est localisée d'après son adresse. Un échec n'empêche pas l'import :
  // le bloc « Localisation » du chantier propose alors « Recalculer ».
  try {
    await requestProjectLocation({ action: 'ensure', projectId: newProjectId });
  } catch { /* localisation reportée */ }

  return { projectId: newProjectId, token: link.token };
}
