import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  HISTORY_ACTION, HISTORY_ACTIONS, HISTORY_ACTION_LABELS, HISTORY_PAGE_SIZE, EMPTY_HISTORY_FILTERS, HistoryEntry,
  applyHistoryCursor, applyHistoryFilters, formatHistoryHeader, formatHistoryLine, historyUserName, isExpandable,
  isFlatHistoryView, moveSummary, nextHistoryCursor, shiftSummary, sortHistoryDetails,
} from '@/utils/planningHistory';
import { computeShiftedTrucks } from '@/utils/truckShift';
import { localDayStartISO } from '@/utils/dates';
import { TRUCK_COLUMNS, historyEntryFromRow } from '@/utils/rowMappers';
import { remapHistoryRows } from '@/utils/projectArchive';
import { formatUserName } from '@/utils/userName';

const entry = (patch: Partial<HistoryEntry>): HistoryEntry => ({
  id: 'h1', truckNumber: '205', action: HISTORY_ACTION.truckDate, oldValue: null, newValue: null,
  batchId: null, userEmail: 'nicolas.gonelle@rector.fr', createdAt: '2026-12-23T13:32:00.000Z', ...patch,
});

describe('Historique du planning — mise en forme des lignes', () => {
  it('en-tête : date, heure (heure de Paris) et nom de l\'utilisateur', () => {
    expect(formatHistoryHeader(entry({}))).toBe('23/12/2026 14:32 — Nicolas Gonelle');
    expect(formatUserName('julien.corbineau@rector.fr')).toBe('Julien Corbineau');
    expect(historyUserName('')).toBe('Utilisateur inconnu');
  });
  it('date', () => {
    expect(formatHistoryLine(entry({ oldValue: { date: '2026-09-21' }, newValue: { date: '2026-09-22' } })))
      .toBe('Camion 205 : date 21/09/2026 → 22/09/2026');
    expect(formatHistoryLine(entry({ oldValue: { date: '' }, newValue: { date: '2026-09-22' } })))
      .toBe('Camion 205 : date sans date → 22/09/2026');
  });
  it('heure', () => {
    expect(formatHistoryLine(entry({ action: 'truck_time', oldValue: { time: '08:00' }, newValue: { time: '09:30' } })))
      .toBe('Camion 205 : heure 08:00 → 09:30');
  });
  it('numéro', () => {
    expect(formatHistoryLine(entry({ action: 'truck_number', oldValue: { truck_number: '204' }, newValue: { truck_number: '205' } })))
      .toBe('Camion 205 : numéro 204 → 205');
  });
  it('création', () => {
    expect(formatHistoryLine(entry({ action: 'truck_created', truckNumber: '14', newValue: { date: '2026-09-22', time: '08:00', products: [] } })))
      .toBe('Camion 14 créé le 22/09/2026 à 08:00');
    expect(formatHistoryLine(entry({ action: 'truck_created', truckNumber: '14', newValue: { date: '2026-09-22', time: '08:00', products: ['Pa13.1', 'Po4'] } })))
      .toBe('Camion 14 créé le 22/09/2026 à 08:00 (2 produits : Pa13.1, Po4)');
  });
  it('suppression : une ligne avec la liste des produits', () => {
    expect(formatHistoryLine(entry({ action: 'truck_deleted', truckNumber: '14', oldValue: { products: ['Pa13.1', 'Pa13.2', 'Po4'] } })))
      .toBe('Camion 14 supprimé (3 produits : Pa13.1, Pa13.2, Po4)');
    expect(formatHistoryLine(entry({ action: 'truck_deleted', truckNumber: '14', oldValue: { products: ['Po4'] } })))
      .toBe('Camion 14 supprimé (1 produit : Po4)');
    expect(formatHistoryLine(entry({ action: 'truck_deleted', truckNumber: '14', oldValue: { products: [] } })))
      .toBe('Camion 14 supprimé (aucun produit)');
  });
  it('ajout de produits', () => {
    expect(formatHistoryLine(entry({ action: 'product_added', truckNumber: '14', newValue: { products: ['Pa13.1'] } })))
      .toBe('Repère Pa13.1 ajouté au camion 14');
    expect(formatHistoryLine(entry({ action: 'product_added', truckNumber: '14', newValue: { products: ['Pa13.1', 'Po4'] } })))
      .toBe('2 repères ajoutés au camion 14 (Pa13.1, Po4)');
  });
  it('retrait de produits', () => {
    expect(formatHistoryLine(entry({ action: 'product_removed', truckNumber: '14', oldValue: { products: ['Pa13.1'] } })))
      .toBe('Repère Pa13.1 retiré du camion 14');
    expect(formatHistoryLine(entry({ action: 'product_removed', truckNumber: '14', oldValue: { products: ['Pa13.1', 'Po4'] } })))
      .toBe('2 repères retirés du camion 14 (Pa13.1, Po4)');
  });
  it('déplacement : une seule ligne', () => {
    expect(formatHistoryLine(entry({ action: 'product_moved', truckNumber: '14', oldValue: { truck_number: '12' }, newValue: { truck_number: '14', products: ['Pa13.1'] } })))
      .toBe('Repère Pa13.1 déplacé du camion 12 au camion 14');
  });
  it('synthèses des opérations de masse', () => {
    const bulk = (newValue: Record<string, unknown>) => formatHistoryLine(entry({ action: 'bulk', truckNumber: '', batchId: 'b', newValue }));
    expect(bulk({ ...shiftSummary('days', 2), count: 30 })).toBe('Décalage de 30 camions de +2 jours ouvrés');
    expect(bulk({ ...shiftSummary('days', -1), count: 1 })).toBe('Décalage de 1 camion de −1 jour ouvré');
    expect(bulk({ ...shiftSummary('weeks', 1), count: 12 })).toBe('Décalage de 12 camions de +1 semaine');
    expect(bulk({ ...shiftSummary('hours', -3), count: 2 })).toBe('Décalage de 2 camions de −3 heures');
    expect(bulk({ ...moveSummary('2026-09-22'), count: 3 })).toBe('Déplacement de 3 camions au 22/09/2026');
    expect(bulk({ kind: 'delete_all', count: 45 })).toBe('Suppression de tous les camions (45)');
    expect(bulk({ kind: 'reimport' })).toBe('Réimportation du chantier');
  });
  it('seule une synthèse avec détail se déplie', () => {
    expect(isExpandable(entry({ action: 'bulk', batchId: 'b' }))).toBe(true);
    expect(isExpandable(entry({ action: 'bulk', batchId: null }))).toBe(false); // réimportation
    expect(isExpandable(entry({ action: 'truck_date', batchId: 'b' }))).toBe(false);
  });
  it('détail d\'une opération de masse trié par numéro de camion', () => {
    const sorted = sortHistoryDetails(['10', '2', '1'].map(n => entry({ id: n, truckNumber: n })));
    expect(sorted.map(e => e.truckNumber)).toEqual(['1', '2', '10']);
  });
  it('chaque type d\'action a un libellé de filtre', () => {
    HISTORY_ACTIONS.forEach(a => expect(HISTORY_ACTION_LABELS[a]).toBeTruthy());
  });
});

/** Fausse lecture : enregistre les filtres demandés à la base. */
function fakeQuery() {
  const calls: string[] = [];
  const q: any = new Proxy({}, {
    get: (_t, name: string) => name === 'calls' ? calls : (...args: unknown[]) => { calls.push(`${name}(${args.map(a => JSON.stringify(a)).join(',')})`); return q; },
  });
  return q;
}

describe('Historique du planning — filtres appliqués par la base', () => {
  it('sans filtre : lignes hors lot et synthèses seulement (détails repliés)', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', EMPTY_HISTORY_FILTERS);
    expect(q.calls).toEqual(['eq("project_id","p1")', 'or("batch_id.is.null,action.eq.bulk")']);
    expect(isFlatHistoryView(EMPTY_HISTORY_FILTERS)).toBe(false);
  });
  it('période : du début du premier jour au début du lendemain du dernier jour (heure locale)', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', { ...EMPTY_HISTORY_FILTERS, from: '2026-12-22', to: '2026-12-23' });
    expect(q.calls).toContain('gte("created_at","2026-12-21T23:00:00.000Z")');
    expect(q.calls).toContain('lt("created_at","2026-12-23T23:00:00.000Z")');
    expect(localDayStartISO('2026-07-01')).toBe('2026-06-30T22:00:00.000Z');
  });
  it('utilisateur : OU entre les cases, y compris « utilisateur inconnu »', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', { ...EMPTY_HISTORY_FILTERS, users: ['a@rector.fr', ''] });
    expect(q.calls).toContain('filter("user_email","in","(\\"a@rector.fr\\",\\"\\")")');
  });
  it('type : les lignes de détail des opérations de masse sont listées', () => {
    const f = { ...EMPTY_HISTORY_FILTERS, actions: [HISTORY_ACTION.truckDate, HISTORY_ACTION.truckTime] };
    const q = applyHistoryFilters(fakeQuery(), 'p1', f);
    expect(isFlatHistoryView(f)).toBe(true);
    expect(q.calls).toContain('in("action",["truck_date","truck_time"])');
    expect(q.calls.some((c: string) => c.includes('batch_id.is.null'))).toBe(false);
  });
  it('numéro de camion : camion concerné ou camion d\'origine d\'un déplacement, sans les synthèses', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', { ...EMPTY_HISTORY_FILTERS, truckNumber: ' 12 ' });
    expect(q.calls).toContain('neq("action","bulk")');
    expect(q.calls).toContain('or("truck_number.ilike.\\"12\\",old_value->>truck_number.ilike.\\"12\\"")');
  });
  it('repère : recherché dans les produits avant et après ; les caractères spéciaux sont pris tels quels', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', { ...EMPTY_HISTORY_FILTERS, repere: 'Pa13.1' });
    expect(q.calls).toContain('or("old_value->>products.ilike.\\"*Pa13.1*\\",new_value->>products.ilike.\\"*Pa13.1*\\"")');
    const special = applyHistoryFilters(fakeQuery(), 'p1', { ...EMPTY_HISTORY_FILTERS, repere: 'A_1%' });
    expect(special.calls.join()).toContain('*A\\\\\\\\_1\\\\\\\\%*');
  });
  it('les filtres se cumulent (ET)', () => {
    const q = applyHistoryFilters(fakeQuery(), 'p1', { from: '2026-12-01', to: '', users: ['a@rector.fr'], actions: [HISTORY_ACTION.productMoved], truckNumber: '14', repere: 'Po4' });
    expect(q.calls).toHaveLength(6);
  });
  it('pages de 50 : la suivante reprend après la dernière ligne reçue', () => {
    expect(HISTORY_PAGE_SIZE).toBe(50);
    const page = Array.from({ length: 50 }, (_, i) => entry({ id: `id${i}`, createdAt: '2026-12-23T13:32:00.123456+00:00' }));
    expect(nextHistoryCursor(page)).toEqual({ createdAt: '2026-12-23T13:32:00.123456+00:00', id: 'id49' });
    expect(nextHistoryCursor(page.slice(0, 49))).toBeUndefined();
    const q = applyHistoryCursor(fakeQuery(), nextHistoryCursor(page)!);
    expect(q.calls).toEqual(['or("created_at.lt.\\"2026-12-23T13:32:00.123456+00:00\\",and(created_at.eq.\\"2026-12-23T13:32:00.123456+00:00\\",id.lt.id49)")']);
    expect(applyHistoryCursor(fakeQuery(), null).calls).toEqual([]);
  });
});

describe('Règle « Décaler »', () => {
  const trucks = [{ id: 'a', date: '2026-12-23', time: '16:00' }, { id: 'b', date: '2026-12-31', time: '08:00' }];
  it('jours ouvrés : saute week-ends et jours fériés', () => {
    // 23/12 (mer) + 2 jours ouvrés : 24/12, puis 28/12 (25 férié, 26-27 week-end) ; 31/12 + 2 : 04/01 (1er férié) puis 05/01
    expect(computeShiftedTrucks(trucks, 'days', 2)).toEqual([{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2027-01-05' }]);
    expect(computeShiftedTrucks(trucks, 'days', -1)).toEqual([{ id: 'a', date: '2026-12-22' }, { id: 'b', date: '2026-12-30' }]);
  });
  it('semaines : 5 jours ouvrés', () => {
    expect(computeShiftedTrucks([trucks[0]], 'weeks', 1)).toEqual([{ id: 'a', date: '2026-12-31' }]);
  });
  it('samedis travaillés du chantier pris en compte', () => {
    expect(computeShiftedTrucks([{ id: 'c', date: '2026-12-18', time: '08:00' }], 'days', 1, { showSaturdays: true }))
      .toEqual([{ id: 'c', date: '2026-12-19' }]);
  });
  it('heures : change l\'heure, et le jour s\'il est dépassé (reporté au jour travaillé suivant)', () => {
    expect(computeShiftedTrucks([trucks[0]], 'hours', 2)).toEqual([{ id: 'a', date: '2026-12-23', time: '18:00' }]);
    expect(computeShiftedTrucks([{ id: 'd', date: '2026-12-24', time: '20:00' }], 'hours', 6))
      .toEqual([{ id: 'd', date: '2026-12-28', time: '02:00' }]);
  });
});

describe('Historique du planning — base, archives et sauvegardes', () => {
  const dir = join(process.cwd(), 'drizzle/migrations');
  const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(join(dir, f), 'utf8')).join('\n');

  it('les types d\'action sont ceux de la contrainte de la table', () => {
    const check = sql.match(/CREATE TABLE public\.planning_history[\s\S]*?CHECK \(action IN \(([^)]*)\)\)/);
    const inDb = check![1].split(',').map(s => s.trim().replace(/'/g, ''));
    expect([...inDb].sort()).toEqual([...HISTORY_ACTIONS].sort());
  });
  it('la réimportation des camions reprend toutes les colonnes lues par l\'application', () => {
    const insert = sql.match(/CREATE FUNCTION public\.import_trucks[\s\S]*?INSERT INTO public\.trucks \(([^)]*)\)/);
    const inDb = insert![1].split(',').map(s => s.trim().replace(/"/g, ''));
    expect([...inDb].sort()).toEqual([...TRUCK_COLUMNS.split(',').map(s => s.trim()), 'project_id'].sort());
  });
  it('pas d\'abonnement en direct sur l\'historique', () => {
    expect(sql).not.toMatch(/supabase_realtime[^;]*planning_history/);
  });
  it('la sauvegarde hebdomadaire inclut l\'historique', () => {
    const backup = readFileSync(join(process.cwd(), 'supabase/functions/weekly-backup/index.ts'), 'utf8');
    expect(backup).toContain('"planning_history"');
  });
  it('conversion d\'une ligne de la base', () => {
    expect(historyEntryFromRow({ id: 'x', truck_number: null, action: 'bulk', old_value: null, new_value: { kind: 'reimport' }, batch_id: null, user_email: null, created_at: 't' }))
      .toEqual({ id: 'x', truckNumber: '', action: 'bulk', oldValue: null, newValue: { kind: 'reimport' }, batchId: null, userEmail: '', createdAt: 't' });
  });
  it('réimportation : l\'historique est rattaché aux nouveaux camions, les lots restent groupés', () => {
    const rows = remapHistoryRows([
      { id: 'h1', project_id: 'old', truck_id: 't1', truck_number: '12', action: 'truck_date', old_value: { date: '2026-01-01' }, new_value: { date: '2026-01-02' }, batch_id: 'b1', user_email: 'a@rector.fr', created_at: '2026-01-05T10:00:00Z' },
      { id: 'h2', project_id: 'old', truck_id: null, truck_number: '', action: 'bulk', old_value: null, new_value: { kind: 'shift', count: 1 }, batch_id: 'b1', user_email: 'a@rector.fr', created_at: '2026-01-05T10:00:00Z' },
      { id: 'h3', project_id: 'old', truck_id: 'supprimé', truck_number: '9', action: 'truck_deleted', old_value: { products: [] }, new_value: null, batch_id: null, user_email: '', created_at: '2026-01-06T10:00:00Z' },
    ], new Map([['t1', 'n1']]));
    expect(rows[0]).toMatchObject({ truck_id: 'n1', truck_number: '12', action: 'truck_date', user_email: 'a@rector.fr', created_at: '2026-01-05T10:00:00Z' });
    expect(rows[0]).not.toHaveProperty('id');
    expect(rows[0]).not.toHaveProperty('project_id');
    expect(rows[0].batch_id).toBeTruthy();
    expect(rows[0].batch_id).not.toBe('b1');
    expect(rows[1].batch_id).toBe(rows[0].batch_id);
    expect(rows[2]).toMatchObject({ truck_id: null, batch_id: null });
    expect(remapHistoryRows([], new Map())).toEqual([]); // ancienne archive sans historique
  });
});
