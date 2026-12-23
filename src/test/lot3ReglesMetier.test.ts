import { describe, expect, it } from 'vitest';
import { addDays } from 'date-fns';
import { PRODUCT_TYPES, TRANSPORT_CATEGORIES, getForecastType, type ForecastedTransport, type TransportCategory } from '@/types/delivery';
import { getTransportCategory, getEffectiveCategory, EXTENDED_LENGTH_TYPES } from '@/utils/transportUtils';
import { getPlanningProgress, getProjectStartDate, getProjectStartInfo } from '@/utils/projectMetrics';
import { computeForecast, weekKey, UNASSIGNED_USINE, type ForecastElement, type ForecastTruck } from '@/utils/forecast';
import { getAdvAlertLevel, buildRelances, ADV_CONFORME_THRESHOLD, DEMARCHE_OPTIONS } from '@/utils/adv';
import { getHeaderLines, getDisplayCDT, getDisplayPoseur, SUPPLY_ONLY_LABEL, UNASSIGNED_CONDUCTOR } from '@/utils/supplyOnly';
import { normalizeProductType } from '@/utils/productTypes';
import { extractDepartement } from '@/utils/departement';
import { parseLocalDate as d, toLocalISODate as iso } from '@/utils/dates';
import { isoWeekMonday, getISOWeekAndYear } from '@/utils/isoWeek';

const load = (length: number, weight: number, productType = 'Poutre BP IC') => ({ length, weight, productType });

describe('Catégorie de transport', () => {
  const cases: [string, ReturnType<typeof load>[], TransportCategory][] = [
    ['13,5 m / 28 t', [load(13.5, 28)], 'standard'],
    ['13,6 m', [load(13.6, 5)], 'cat1'],
    ['poteau BA 14,5 m', [load(14.5, 5, 'Poteau BA')], 'standard'],
    ['potelet BA 14,6 m', [load(14.6, 5, 'Potelet BA')], 'cat1'],
    ['16,5 m / 28 t', [load(16.5, 28)], 'cat1'],
    ['28,1 t', [load(10, 20), load(10, 8.1)], 'cat2'],
    ['21,5 m / 42 t', [load(21.5, 42)], 'cat2'],
    ['21,6 m', [load(21.6, 5)], 'cat3'],
    ['42,1 t', [load(10, 42.1)], 'cat3'],
    ['camion vide', [], 'standard'],
  ];
  cases.forEach(([label, els, expected]) => {
    it(`${label} → ${TRANSPORT_CATEGORIES[expected].label}`, () => expect(getTransportCategory(els)).toBe(expected));
  });
  it('la catégorie forcée est prioritaire, sur une structure minimale', () => {
    expect(getEffectiveCategory({ forcedCategory: 'cat3' }, [load(5, 1)])).toBe('cat3');
    expect(getEffectiveCategory({ forcedCategory: null }, [load(21.6, 1)])).toBe('cat3');
    expect(getEffectiveCategory(null, [load(5, 1)])).toBe('standard');
  });
  it('une seule liste de produits à longueur étendue', () => {
    expect([...EXTENDED_LENGTH_TYPES]).toEqual(['Poteau BA', 'Potelet BA']);
  });
});

describe('Indicateurs du chantier', () => {
  it('% de planification = poids affecté / poids total', () => {
    const elements = [{ id: 'a', weight: 10 }, { id: 'b', weight: 30 }, { id: 'c', weight: 60 }];
    expect(getPlanningProgress(elements, [{ elementIds: ['a'] }, { elementIds: ['b', 'a'] }]).planningPct).toBe(40);
    expect(getPlanningProgress(elements, []).planningPct).toBe(0);
    expect(getPlanningProgress([], [{ elementIds: ['a'] }]).planningPct).toBe(0);
    expect(getPlanningProgress(elements, [{ elementIds: ['a', 'b', 'c', 'inconnu'] }]).planningPct).toBe(100);
  });

  const today = d('2026-12-23'); // mercredi, S52 2026
  it('au moins un camion : date du premier camion', () => {
    const start = getProjectStartInfo([{ date: '2027-02-10' }, { date: '2027-01-12' }], [{ year: 2026, weekNumber: 53 }], today);
    expect(start.source).toBe('truck');
    expect(iso(start.date!)).toBe('2027-01-12');
    expect(iso(getProjectStartDate([{ date: '2026-03-02' }], [], today)!)).toBe('2026-03-02');
  });
  it('sans camion : 1er jour ouvré de la première semaine prévisionnelle à venir, semaines passées ignorées', () => {
    const weeks = [{ year: 2026, weekNumber: 40 }, { year: 2027, weekNumber: 13 }, { year: 2027, weekNumber: 20 }];
    const start = getProjectStartInfo([], weeks, today);
    expect(start.source).toBe('forecast');
    // lundi 29/03/2027 = lundi de Pâques → mardi 30/03/2027
    expect(iso(start.date!)).toBe('2027-03-30');
  });
  it('la semaine courante compte', () => {
    expect(iso(getProjectStartDate([], [{ year: 2026, weekNumber: 52 }], today)!)).toBe('2026-12-21');
    expect(iso(getProjectStartDate([], [{ year: 2026, weekNumber: 53 }], today)!)).toBe('2026-12-28');
  });
  it('sans camion ni semaine à venir : aucune date', () => {
    expect(getProjectStartDate([], [{ year: 2026, weekNumber: 51 }], today)).toBeNull();
    expect(getProjectStartDate([], [], today)).toBeNull();
    expect(getProjectStartDate([{ date: '' }], [], today)).toBeNull();
  });
});

describe('Prévisionnel', () => {
  const today = d('2026-06-03'); // mercredi, S23 2026
  const weeksFrom = (year: number, week: number, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const w = getISOWeekAndYear(addDays(isoWeekMonday(year, week), i * 7));
      return { year: w.year, weekNumber: w.week };
    });
  const visible = (refs: { year: number; weekNumber: number }[]) => refs.map(w => ({ key: weekKey(w.year, w.weekNumber) }));
  const line = (usine: string, counts: Partial<Record<TransportCategory, number>>, productType?: string): ForecastedTransport =>
    ({ usine, productType, standard: 0, cat1: 0, cat2: 0, cat3: 0, ...counts });
  const el = (id: string, factory: string, productType = 'Poutre BP IC'): ForecastElement => ({ id, weight: 1, length: 5, productType, factory });
  const truck = (date: string, elementIds: string[], extra: Partial<ForecastTruck> = {}): ForecastTruck => ({ date, elementIds, ...extra });
  const shown = (n: number) => Math.ceil(n); // arrondi affiché dans le Gantt et l'export
  const sum = (cell: { byUsineCat: Record<string, Record<string, number>> }) =>
    Object.values(cell.byUsineCat).reduce((s, c) => s + Object.values(c).reduce((a, b) => a + b, 0), 0);

  it('AMZ CASTIGNAC : 453 transports sur 16 semaines = 29 par semaine, quelle que soit la période affichée', () => {
    const fw = weeksFrom(2026, 24, 16);
    const transports = [line('COU', { standard: 300, cat1: 153 })];
    const project = { databaseComplete: false, elements: [] };
    const short = computeForecast(project, [], fw, transports, today, undefined, { visibleWeeks: visible(fw.slice(2, 6)) });
    const long = computeForecast(project, [], fw, transports, today, undefined, { visibleWeeks: visible(weeksFrom(2026, 20, 40)) });
    expect(Object.keys(short.weeks)).toHaveLength(4);
    Object.values(short.weeks).forEach(c => { expect(c.source).toBe('forecast'); expect(shown(c.count)).toBe(29); });
    const longForecast = Object.values(long.weeks).filter(c => c.source === 'forecast');
    expect(longForecast).toHaveLength(16);
    longForecast.forEach(c => expect(shown(c.count)).toBe(29));
    expect(longForecast.reduce((s, c) => s + sum(c), 0)).toBeCloseTo(453, 6);
    expect(short.forecastWeekCount).toBe(16);
  });

  it('ALTHO TK : (637 − 251) / 10 = 39 par semaine', () => {
    const elements = Array.from({ length: 300 }, (_, i) => el(`e${i}`, 'COU'));
    const trucks = Array.from({ length: 251 }, (_, i) => truck(iso(addDays(d('2026-03-02'), i % 60)), [`e${i}`]));
    const fw = weeksFrom(2026, 24, 10);
    const r = computeForecast({ databaseComplete: true, elements }, trucks, fw, [line('COU', { standard: 400, cat1: 237 })], today, undefined, { visibleWeeks: visible(fw) });
    expect(r.planningPct).toBe(84);
    Object.values(r.weeks).forEach(c => { expect(c.count).toBe(38.6); expect(shown(c.count)).toBe(39); });
  });

  it('aucune semaine passée ne reçoit de prévisionnel, ni ne compte dans la répartition', () => {
    const fw = [{ year: 2026, weekNumber: 20 }, { year: 2026, weekNumber: 22 }, { year: 2026, weekNumber: 23 }, { year: 2026, weekNumber: 30 }];
    const r = computeForecast({ databaseComplete: false, elements: [] }, [], fw, [line('COU', { standard: 100 })], today, undefined, { visibleWeeks: visible(fw) });
    expect(r.weeks['2026-W20'].source).toBe('none');
    expect(r.weeks['2026-W22'].source).toBe('none');
    expect(r.weeks['2026-W23'].count).toBe(50); // semaine courante conservée
    expect(r.weeks['2026-W30'].count).toBe(50);
  });

  it('une semaine avec camion réel ne reçoit pas de prévisionnel et le camion est déduit', () => {
    const fw = weeksFrom(2026, 24, 3);
    const r = computeForecast({ databaseComplete: false, elements: [el('a', 'COU'), el('b', 'COU')] }, [truck('2026-06-09', ['a'])], fw,
      [line('COU', { standard: 21 })], today, undefined, { visibleWeeks: visible(fw) });
    expect(r.weeks['2026-W24']).toMatchObject({ source: 'real', count: 1 });
    expect(r.weeks['2026-W25'].count).toBe(10);
    expect(r.weeks['2026-W26'].count).toBe(10);
  });

  it('deux lignes de la même usine sont additionnées', () => {
    const fw = weeksFrom(2026, 30, 1);
    const r = computeForecast({ databaseComplete: false, elements: [] }, [], fw,
      [line('COU', { standard: 10 }, 'Poteaux BA'), line('COU', { cat1: 20 }, 'Panneaux BA'), line('BER', { standard: 5 })], today, undefined, { visibleWeeks: visible(fw) });
    expect(r.weeks['2026-W30'].byUsineCat.COU).toEqual({ standard: 10, cat1: 20, cat2: 0, cat3: 0 });
    expect(r.weeks['2026-W30'].count).toBe(35);
    expect(r.recap.forecastByUsine.COU).toEqual({ standard: 10, cat1: 20, cat2: 0, cat3: 0 });
    expect(r.recap.forecastByProduct['Poteaux BA'].standard).toBe(10);
  });

  it('camion multi-usines : compté dans chaque usine, déduit de chacune, une seule fois dans le total du chantier', () => {
    const fw = [{ year: 2026, weekNumber: 30 }];
    const elements = [el('a', 'COU'), el('b', 'BER'), el('c', 'COU')];
    const r = computeForecast({ databaseComplete: false, elements }, [truck('2026-06-16', ['a', 'b'], { teamId: 't1' })], fw,
      [line('COU', { standard: 10 }), line('BER', { standard: 5 })], today, undefined,
      { visibleWeeks: [{ key: '2026-W25' }, { key: '2026-W30' }] });
    const real = r.weeks['2026-W25'];
    expect(real.count).toBe(1);
    expect(real.byUsineCat.COU.standard).toBe(1);
    expect(real.byUsineCat.BER.standard).toBe(1);
    expect(real.realTrucks).toEqual([{ usines: ['COU', 'BER'] }]);
    expect(r.recap.realByUsine.COU.total).toBe(1);
    expect(r.recap.realByUsine.BER.total).toBe(1);
    expect(r.weeks['2026-W30'].byUsineCat.COU.standard).toBe(9);
    expect(r.weeks['2026-W30'].byUsineCat.BER.standard).toBe(4);
    expect(r.weeks['2026-W30'].count).toBe(13);
  });

  it('filtre produit : un camion multi-produits avec 2 produits sélectionnés est compté une seule fois', () => {
    const elements = [el('a', 'COU', 'Poteau BA'), el('b', 'COU', 'Panneau BA'), el('c', 'COU', 'Prédalle')];
    const trucks = [truck('2026-06-16', ['a', 'b']), truck('2026-06-17', ['c'])];
    const opts = { visibleWeeks: [{ key: '2026-W25' }] };
    const both = computeForecast({ databaseComplete: false, elements }, trucks, [], [], today, new Set(['Poteaux BA', 'Panneaux BA']), opts);
    expect(both.weeks['2026-W25'].count).toBe(1);
    expect(both.recap.realByUsine.COU.total).toBe(1);
    const one = computeForecast({ databaseComplete: false, elements }, trucks, [], [], today, new Set(['Panneaux BA']), opts);
    expect(one.weeks['2026-W25'].count).toBe(1);
    const none = computeForecast({ databaseComplete: false, elements }, trucks, [], [], today, new Set(['Pannes BP']), opts);
    expect(none.weeks['2026-W25'].source).toBe('none');
    expect(computeForecast({ databaseComplete: false, elements }, trucks, [], [], today, undefined, opts).weeks['2026-W25'].count).toBe(2);
  });

  it('filtre produit : les lignes prévisionnelles sans type de produit sont toujours incluses', () => {
    const fw = [{ year: 2026, weekNumber: 30 }];
    const transports = [line('COU', { standard: 10 }), line('COU', { standard: 6 }, 'Prédalles'), line('COU', { standard: 4 }, 'Pannes BP')];
    const opts = { visibleWeeks: visible(fw) };
    const project = { databaseComplete: false, elements: [] };
    expect(computeForecast(project, [], fw, transports, today, new Set(['Prédalles']), opts).weeks['2026-W30'].count).toBe(16);
    expect(computeForecast(project, [], fw, transports, today, undefined, opts).weeks['2026-W30'].count).toBe(20);
  });

  it('100 % + BDD complète : aucun prévisionnel, même avec un filtre produit', () => {
    const fw = [{ year: 2026, weekNumber: 30 }];
    const elements = [el('a', 'COU', 'Poteau BA'), el('b', 'COU', 'Panneau BA')];
    const trucks = [truck('2026-06-16', ['a']), truck('2026-06-17', ['b'])];
    const transports = [line('COU', { standard: 50 })];
    const r = computeForecast({ databaseComplete: true, elements }, trucks, fw, transports, today, new Set(['Panneaux BA']), { visibleWeeks: visible(fw) });
    expect(r).toMatchObject({ planningPct: 100, isFullyComplete: true });
    expect(r.weeks['2026-W30'].source).toBe('none');
    const incomplete = computeForecast({ databaseComplete: false, elements }, trucks, fw, transports, today, new Set(['Panneaux BA']), { visibleWeeks: visible(fw) });
    expect(incomplete.weeks['2026-W30'].source).toBe('forecast');
  });

  it('camion sans usine : « Usine non précisée »', () => {
    const r = computeForecast({ databaseComplete: false, elements: [] }, [truck('2026-06-16', [])], [], [], today, undefined, { visibleWeeks: [{ key: '2026-W25' }] });
    expect(Object.keys(r.weeks['2026-W25'].byUsineCat)).toEqual([UNASSIGNED_USINE]);
  });
});

describe('ADV', () => {
  const today = d('2026-06-03'); // mercredi
  it('seuil « conforme » unique', () => {
    expect(ADV_CONFORME_THRESHOLD).toBe(99);
    expect(getAdvAlertLevel(99, d('2026-06-01'), today)).toBe('Conforme');
    expect(getAdvAlertLevel(100, null, today)).toBe('Conforme');
  });
  it('chantier démarré et dossier incomplet = Critique', () => {
    expect(getAdvAlertLevel(98, d('2026-06-01'), today)).toBe('Critique');
    expect(getAdvAlertLevel(0, today, today)).toBe('Critique');
  });
  it('≤ 5 jours ouvrés = Critique ; ≤ 10 = Important ; au-delà = À compléter', () => {
    expect(getAdvAlertLevel(50, d('2026-06-10'), today)).toBe('Critique');   // 5 jours ouvrés
    expect(getAdvAlertLevel(50, d('2026-06-11'), today)).toBe('Important');  // 6
    expect(getAdvAlertLevel(50, d('2026-06-17'), today)).toBe('Important');  // 10
    expect(getAdvAlertLevel(50, d('2026-06-18'), today)).toBe('À compléter'); // 11
    expect(getAdvAlertLevel(50, null, today)).toBe('À compléter');
  });
  it('les jours fériés ne comptent pas : veille de l’Ascension', () => {
    // du lundi 11/05 au mardi 19/05/2026 : 12, 13, 15, 18, 19 = 5 jours ouvrés (jeudi 14 férié)
    expect(getAdvAlertLevel(50, d('2026-05-19'), d('2026-05-11'))).toBe('Critique');
    expect(getAdvAlertLevel(50, d('2026-05-20'), d('2026-05-11'))).toBe('Important');
  });
  it('relances créées par une seule fonction', () => {
    expect(buildRelances('contrat_client', 'Non reçu', 'Contrat client', today, d('2026-09-15')))
      .toEqual([{ type: "Contrat client — Relance chargé d'affaires", echeance: '2026-07-15' }]);
    expect(buildRelances('contrat_client', 'Non reçu', 'Contrat client', today, null)).toEqual([]);
    expect(buildRelances('contrat_st', 'En attente devis poseur', 'Contrat sous-traitant', today, d('2026-09-15')))
      .toEqual([{ type: 'Contrat sous-traitant — Relance conducteur de travaux', echeance: '2026-08-15' }]);
    expect(buildRelances('contrat_client', 'Envoyé', 'Contrat client', today, null)[0].echeance).toBe('2026-06-18');
    expect(buildRelances('caution_custom', 'Demandée', 'Caution "X"', today, null)[0].echeance).toBe('2026-06-10');
    expect(buildRelances('dast', 'Envoyée', 'DAST', today, null)).toEqual([]);
  });
  it('statuts des démarches : une seule liste', () => {
    expect(DEMARCHE_OPTIONS.caution_rg).toEqual(['Non nécessaire', 'À demander', 'Demandée', 'Obtenue', 'Levée']);
  });
});

describe('Affichage conducteur et poseur', () => {
  const base = { clientName: 'GSE', conductor: 'Benjamin PRUNIER – 06 60 46 05 39', subcontractor: 'MPI', contactPhone: '06 00 00 00 00' };
  it('en-tête écran / PDF', () => {
    expect(getHeaderLines(base)).toEqual({ conducteur: 'Benjamin PRUNIER – 06 60 46 05 39', poseur: 'MPI' });
    expect(getHeaderLines({ ...base, conductor: '', subcontractor: '' })).toEqual({ conducteur: null, poseur: null });
  });
  it('en-tête Excel hebdomadaire : téléphone conservé', () => {
    expect(getHeaderLines(base, { withContactPhone: true }).conducteur).toBe('Benjamin PRUNIER – 06 60 46 05 39 – 06 00 00 00 00');
  });
  it('fourniture seule : chargé d’études (ou client) et « Fourniture seule »', () => {
    expect(getHeaderLines({ ...base, supplyOnly: true, designManager: 'Bruno BARDET' }, { withContactPhone: true }))
      .toEqual({ conducteur: 'Bruno BARDET', poseur: SUPPLY_ONLY_LABEL });
    expect(getHeaderLines({ ...base, supplyOnly: true }).conducteur).toBe('GSE');
  });
  it('un seul libellé pour l’absence de conducteur', () => {
    expect(UNASSIGNED_CONDUCTOR).toBe('Conducteur à désigner');
    expect(getDisplayCDT({ conductor: '' })).toBe('Conducteur à désigner');
    expect(getDisplayPoseur({ subcontractor: '' })).toBe('Poseur à désigner');
    expect(getDisplayPoseur({ supply_only: true, subcontractor: 'MPI' })).toBe('Fourniture seule');
  });
});

describe('Types de produits', () => {
  it('chaque type réel a un type prévisionnel', () => {
    PRODUCT_TYPES.forEach(t => expect(getForecastType(t), t).not.toBeNull());
  });
  it('nettoyage à l’import : espaces et casse', () => {
    expect(normalizeProductType('  poteau   ba ')).toBe('Poteau BA');
    expect(normalizeProductType('PANNEAU BA')).toBe('Panneau BA');
    expect(normalizeProductType('predalle')).toBe('Prédalle');
    expect(normalizeProductType('Dalle alvéolaire')).toBe('Dalle Alvéolaire');
    expect(normalizeProductType(' Escalier  droit ')).toBe('Escalier droit');
    expect(normalizeProductType(null)).toBe('');
    PRODUCT_TYPES.forEach(t => expect(getForecastType(normalizeProductType(` ${t.toUpperCase()} `))).not.toBeNull());
  });
});

describe('Département', () => {
  it('dernier groupe de 5 chiffres de l’adresse', () => {
    expect(extractDepartement('ZA du Parc, 56300 PONTIVY')).toBe('56');
    expect(extractDepartement('ZAC 95572 ERAGNY - 69310 PIERRE BENITE')).toBe('69');
    expect(extractDepartement('12345 rue 75008 Paris')).toBe('75');
    expect(extractDepartement('97400 Saint-Denis')).toBe('974');
    expect(extractDepartement('')).toBe('');
    expect(extractDepartement(null)).toBe('');
    expect(extractDepartement('Tél 0612345678')).toBe('');
  });
  it('Corse : 200xx et 201xx → 2A, 202xx à 206xx → 2B', () => {
    expect(extractDepartement('20000 Ajaccio')).toBe('2A');
    expect(extractDepartement('20137 Porto-Vecchio')).toBe('2A');
    expect(extractDepartement('20200 Bastia')).toBe('2B');
    expect(extractDepartement('20620 Biguglia')).toBe('2B');
  });
});
