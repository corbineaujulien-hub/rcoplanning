import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Fausse base : chaque lecture enregistre ses appels et renvoie la page demandée.
const calls: { table: string; columns?: string; orders: [string, boolean][]; filters: string[]; ranges: [number, number][] }[] = [];
let tableRows: Record<string, any[]> = {};
function fakeQuery(table: string, columns?: string) {
  const call = { table, columns, orders: [] as [string, boolean][], filters: [] as string[], ranges: [] as [number, number][] };
  calls.push(call);
  const query: any = {
    eq(column: string, value: unknown) { call.filters.push(`${column}=${value}`); return query; },
    order(column: string, options?: { ascending?: boolean }) { call.orders.push([column, options?.ascending ?? true]); return query; },
    range(from: number, to: number) {
      call.ranges.push([from, to]);
      return Promise.resolve({ data: (tableRows[table] || []).slice(from, to + 1), error: null });
    },
  };
  return query;
}
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({ select: (columns: string) => fakeQuery(table, columns) }),
    rpc: (fn: string) => fakeQuery(fn),
  },
}));

import { fetchAllRows, fetchAllRpcRows, PAGE_SIZE } from '@/utils/fetchAll';
import { truckFromRow, elementFromRow, projectInfoFromRow, forecastWeekFromRow } from '@/utils/rowMappers';
import { linkTokensByProject } from '@/utils/accessLinks';
import { findElementsInOtherTrucks, splitAssignableElements, findMissingElementRefs } from '@/utils/truckElements';
import { ADV_STATUS, CAUTION_DATE_STATUSES, CAUTION_STATUSES, DEMARCHE_OPTIONS, RELANCE_STATUS, getDefaultAdv } from '@/utils/adv';
import { previewCautionTransition, emptyTracking } from '@/utils/cautionTracking';
import { UNKNOWN_FACTORY_COLOR, getFactoryColor } from '@/utils/transportUtils';
import { BRAND_LIGHT_BLUE, BRAND_NAVY, excelColor, rgbColor } from '@/utils/colors';
import { NO_VALUE, NO_TEAM_LABEL } from '@/utils/constants';
import { isUpcomingWeek } from '@/utils/projectMetrics';
import { FACTORIES } from '@/utils/factories';

beforeEach(() => { calls.length = 0; tableRows = {}; });

describe('Lecture paginée commune (fetchAllRows)', () => {
  it('lit toutes les pages et impose le tri par identifiant', async () => {
    tableRows.trucks = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, i) => ({ id: i }));
    const rows = await fetchAllRows('trucks', 'id');
    expect(rows).toHaveLength(2005);
    expect(new Set(rows.map(r => r.id)).size).toBe(2005);
    expect(calls).toHaveLength(3);
    calls.forEach(c => expect(c.orders).toEqual([['id', true]]));
    expect(calls.map(c => c.ranges[0])).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('une seule lecture quand la table tient dans une page', async () => {
    tableRows.teams = [{ id: 'a' }, { id: 'b' }];
    expect(await fetchAllRows('teams', 'id')).toHaveLength(2);
    expect(calls).toHaveLength(1);
  });

  it('applique le tri demandé puis l\'identifiant en dernier critère, et le filtre', async () => {
    await fetchAllRows('projects', 'id', { filter: q => q.eq('archived', false), orderBy: [{ column: 'created_at', ascending: false }] });
    expect(calls[0].orders).toEqual([['created_at', false], ['id', true]]);
    expect(calls[0].filters).toEqual(['archived=false']);
  });

  it('une fonction de la base est lue avec le même tri imposé', async () => {
    tableRows.project_progress_summary = [{ project_id: 'p1' }];
    expect(await fetchAllRpcRows('project_progress_summary', 'project_id')).toEqual([{ project_id: 'p1' }]);
    expect(calls[0].orders).toEqual([['project_id', true]]);
  });
});

describe('Conversion unique ligne de base → objet', () => {
  it('camion : toutes les colonnes, valeurs vides normalisées', () => {
    expect(truckFromRow({
      id: 't1', number: '12', date: '2026-06-16', time: '08:00', element_ids: ['e1'], comment: null,
      team_id: null, transporter: '', handling_means: null, forced_category: 'cat2', forced_category_reason: 'hauteur',
    })).toEqual({
      id: 't1', number: '12', date: '2026-06-16', time: '08:00', elementIds: ['e1'], comment: '',
      teamId: undefined, transporter: undefined, handlingMeans: {}, forcedCategory: 'cat2', forcedCategoryReason: 'hauteur',
    });
    expect(truckFromRow({ id: 't2' }).elementIds).toEqual([]);
  });

  it('produit, chantier et semaine prévisionnelle', () => {
    expect(elementFromRow({ id: 'e', repere: 'P1', length: '12.5', weight: '3.2', product_type: 'Poteau BA' }))
      .toMatchObject({ repere: 'P1', length: 12.5, weight: 3.2, productType: 'Poteau BA', factory: '' });
    expect(projectInfoFromRow({ site_name: 'CAMPUS', supply_only: null, design_manager: undefined }))
      .toMatchObject({ siteName: 'CAMPUS', supplyOnly: false, designManager: null, forecastedTransports: [] });
    expect(forecastWeekFromRow({ id: 'w', project_id: 'p', year: 2026, week_number: 53 }))
      .toEqual({ id: 'w', projectId: 'p', year: 2026, weekNumber: 53, teamIndex: 0 });
  });
});

describe('Lien d\'accès d\'un chantier', () => {
  it('un lien par chantier', () => {
    const map = linkTokensByProject([{ project_id: 'p1', token: 'a' }, { project_id: 'p2', token: 'b' }]);
    expect(map.get('p1')).toBe('a');
    expect(map.get('p2')).toBe('b');
    expect(map.get('p3')).toBeUndefined();
  });
});

describe('Un produit ne peut pas être dans deux camions', () => {
  const trucks = [
    { id: 't1', number: '1', elementIds: ['a', 'b'] },
    { id: 't2', number: '2', elementIds: ['c'] },
  ];
  it('refuse un produit déjà chargé dans un autre camion', () => {
    const { allowed, conflicts } = splitAssignableElements(trucks, 't2', ['a', 'd']);
    expect(allowed).toEqual(['d']);
    expect(conflicts.get('a')?.number).toBe('1');
  });
  it('accepte les produits déjà présents dans le même camion et les produits libres', () => {
    expect(splitAssignableElements(trucks, 't1', ['a', 'd']).allowed).toEqual(['a', 'd']);
    expect(findElementsInOtherTrucks(trucks, 't1', ['a', 'b']).size).toBe(0);
  });
  it('un nouveau camion ne peut pas reprendre un produit déjà chargé', () => {
    expect(splitAssignableElements(trucks, 'nouveau', ['c', 'e']).allowed).toEqual(['e']);
  });
  it('signale les références vers des produits supprimés sans les retirer', () => {
    const refs = findMissingElementRefs(trucks, ['a', 'c']);
    expect(refs.map(r => `${r.truck.number}:${r.elementId}`)).toEqual(['1:b']);
    expect(trucks[0].elementIds).toEqual(['a', 'b']);
  });
});

describe('Statuts ADV : application et déclencheurs de la base', () => {
  // Dernière définition du déclencheur dans les migrations appliquées à la base
  const dir = join(process.cwd(), 'drizzle', 'migrations');
  const definition = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(join(dir, f), 'utf8'))
    .filter(sql => /FUNCTION\s+public\.adv_sync_caution_transition\s*\(/i.test(sql))
    .pop() || '';
  const body = definition.slice(definition.search(/FUNCTION\s+public\.adv_sync_caution_transition/i));
  const inList = [...(body.match(/s IN \(([^)]*)\)/)?.[1] || '').matchAll(/'([^']+)'/g)].map(m => m[1]);
  const equals = [...body.matchAll(/ELSIF s = '([^']+)'/g)].map(m => m[1]);

  it('le déclencheur est trouvé dans les migrations', () => {
    expect(inList.length).toBeGreaterThan(0);
    expect(equals.length).toBeGreaterThan(0);
  });
  it('statuts qui effacent les dates : identiques au caractère près', () => {
    expect([...inList].sort()).toEqual([...CAUTION_DATE_STATUSES.reset].sort());
  });
  it('statuts qui renseignent une date : identiques au caractère près', () => {
    expect(equals).toEqual([CAUTION_DATE_STATUSES.requested, CAUTION_DATE_STATUSES.obtained]);
  });
  it('tous les statuts du déclencheur sont proposés pour une caution', () => {
    [...inList, ...equals].forEach(s => expect(CAUTION_STATUSES).toContain(s));
  });
  it('l\'aperçu de l\'application suit les mêmes statuts que le déclencheur', () => {
    const row = { ...emptyTracking('p', 'caution_rg'), date_demande: '2026-01-05', date_obtention: '2026-02-01', date_echeance: '2027-02-01' };
    inList.forEach(s => expect(previewCautionTransition(row, s).date_demande).toBeNull());
    expect(previewCautionTransition(emptyTracking('p', 'caution_rg'), equals[0], '2026-03-01').date_demande).toBe('2026-03-01');
    expect(previewCautionTransition(emptyTracking('p', 'caution_rg'), equals[1], '2026-03-01').date_obtention).toBe('2026-03-01');
  });
  it('chaque statut proposé ou attribué par défaut vient de la liste unique', () => {
    const known = new Set<string>(Object.values(ADV_STATUS));
    Object.values(DEMARCHE_OPTIONS).flat().forEach(s => expect(known.has(s)).toBe(true));
    [false, true].forEach(supplyOnly => Object.entries(getDefaultAdv(supplyOnly))
      .filter(([key]) => key !== 'commentaire').forEach(([, s]) => expect(known.has(s)).toBe(true)));
    expect(RELANCE_STATUS).toEqual({ EN_ATTENTE: 'En attente', ECHUE: 'Échue', TRAITEE: 'Traitée' });
  });
});

function hueDegrees(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const delta = max - min;
  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

function hueDistance(a: string, b: string): number {
  const distance = Math.abs(hueDegrees(a) - hueDegrees(b));
  return Math.min(distance, 360 - distance);
}

describe('Couleurs', () => {
  it('couleur unique : les 10 usines ont des couleurs différentes et NER une teinte éloignée des 9 autres', () => {
    const colors = FACTORIES.map(factory => ({ code: factory.code, color: getFactoryColor(factory.code) }));
    expect(new Set(colors.map(({ color }) => color)).size).toBe(FACTORIES.length);
    const ner = colors.find(({ code }) => code === 'NER')!.color;
    colors.filter(({ code }) => code !== 'NER').forEach(({ code, color }) => {
      expect(hueDistance(ner, color), `écart de teinte NER/${code}`).toBeGreaterThanOrEqual(40);
    });
  });
  it('toutes les usines présentes en base ont une couleur', () => {
    ['COU', 'CSB', 'DSR', 'GUI', 'LPM', 'NER', 'THO', 'TOU', 'VER', 'VOR']
      .forEach(code => expect(getFactoryColor(code)).not.toBe(UNKNOWN_FACTORY_COLOR));
  });
  it('charte : mêmes couleurs à l\'écran, en Excel et en PDF', () => {
    expect(BRAND_NAVY).toBe('#1e3a5f');
    expect(BRAND_LIGHT_BLUE).toBe('#dbeafe');
    expect(excelColor(BRAND_NAVY)).toBe('1E3A5F');
    expect(excelColor(BRAND_LIGHT_BLUE)).toBe('DBEAFE');
    expect(rgbColor(BRAND_NAVY)).toEqual([30, 58, 95]);
  });
});

describe('Constantes partagées', () => {
  it('valeur « aucune valeur » et libellé « Sans équipe »', () => {
    expect(NO_VALUE).toBe('__none__');
    expect(NO_TEAM_LABEL).toBe('Sans équipe');
  });
});

describe('Semaines à venir (sélection par défaut des exports)', () => {
  const today = new Date(2026, 11, 23); // mercredi 23/12/2026, semaine 52
  it('la semaine en cours et les suivantes sont à venir, les précédentes non', () => {
    expect(isUpcomingWeek({ year: 2026, weekNumber: 52 }, today)).toBe(true);
    expect(isUpcomingWeek({ year: 2026, weekNumber: 53 }, today)).toBe(true);
    expect(isUpcomingWeek({ year: 2027, weekNumber: 1 }, today)).toBe(true);
    expect(isUpcomingWeek({ year: 2026, weekNumber: 51 }, today)).toBe(false);
  });
});

describe('Arrondi des nombres de camions', () => {
  it('le total ne dépend pas de l\'ordre d\'addition', async () => {
    const { ceilStable } = await import('@/utils/loadPlanningUtils');
    const parts = [0.1, 0.2, 0.7, 84]; // 85 exactement
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    expect(ceilStable(sum(parts))).toBe(85);
    expect(ceilStable(sum([...parts].reverse()))).toBe(85);
    expect(ceilStable(85.0000000001)).toBe(85);
    expect(ceilStable(85.2)).toBe(86);
    expect(ceilStable(0.4)).toBe(1);
  });
});
