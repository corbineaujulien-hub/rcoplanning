import { describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn() } }));

import { getFrenchHolidays, isHoliday } from '@/utils/frenchHolidays';
import { getISOWeekAndYear, isoWeekMonday } from '@/utils/isoWeek';
import { getWeekKeyForDate } from '@/utils/loadPlanningUtils';
import { computePlanningStatus } from '@/utils/projectMetrics';
import { truckMatchesProductFilter } from '@/utils/forecast';
import { getTruckCategoryLabel } from '@/utils/transportUtils';
import { buildDatabaseWorkbook } from '@/utils/projectArchive';
import { excelDateSerial } from '@/utils/dates';
import { TRANSPORT_CATEGORIES, type BeamElement, type Truck } from '@/types/delivery';

const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const local = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

it('s’exécute dans le fuseau Europe/Paris', () => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/Paris');
});

describe('Jours fériés français', () => {
  const expected: Record<number, string[]> = {
    2026: ['01/01', '06/04', '01/05', '08/05', '14/05', '25/05', '14/07', '15/08', '01/11', '11/11', '25/12'],
    2027: ['01/01', '29/03', '01/05', '06/05', '08/05', '17/05', '14/07', '15/08', '01/11', '11/11', '25/12'],
  };
  Object.entries(expected).forEach(([year, days]) => {
    it(`donne exactement les 11 jours fériés ${year}`, () => {
      expect([...getFrenchHolidays(Number(year))].sort().map(fr)).toEqual(days);
    });
    days.forEach(day => {
      it(`${day}/${year} est férié`, () => {
        expect(isHoliday(`${year}-${day.slice(3)}-${day.slice(0, 2)}`)).toBe(true);
      });
    });
  });
  it('le mercredi 13/05/2026 n’est plus férié', () => {
    expect(isHoliday('2026-05-13')).toBe(false);
    expect(isHoliday('2026-04-05')).toBe(false);
    expect(isHoliday('2026-05-24')).toBe(false);
  });
});

describe('Semaine ISO rattachée à l’année ISO', () => {
  const cases: [string, number, number][] = [
    ['2025-12-29', 1, 2026],
    ['2026-12-28', 53, 2026],
    ['2027-01-01', 53, 2026],
    ['2027-01-03', 53, 2026],
    ['2027-01-04', 1, 2027],
    ['2029-12-31', 1, 2030],
  ];
  cases.forEach(([iso, week, year]) => {
    it(`${iso} → S${String(week).padStart(2, '0')} ${year}`, () => {
      expect(getISOWeekAndYear(local(iso))).toEqual({ week, year });
      expect(getWeekKeyForDate(iso)).toBe(`${year}-W${String(week).padStart(2, '0')}`);
    });
  });
  it('les camions du 28 au 31/12/2026 restent en S53 2026', () => {
    ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].forEach(iso => {
      expect(getISOWeekAndYear(local(iso))).toEqual({ week: 53, year: 2026 });
    });
  });
  it('isoWeekMonday donne le lundi local de la semaine', () => {
    expect(format(isoWeekMonday(2026, 1), 'yyyy-MM-dd')).toBe('2025-12-29');
    expect(format(isoWeekMonday(2026, 53), 'yyyy-MM-dd')).toBe('2026-12-28');
    expect(format(isoWeekMonday(2027, 1), 'yyyy-MM-dd')).toBe('2027-01-04');
    expect(format(isoWeekMonday(2030, 1), 'yyyy-MM-dd')).toBe('2029-12-31');
    // semaines encadrant les changements d'heure
    expect(format(isoWeekMonday(2026, 14), 'yyyy-MM-dd HH:mm')).toBe('2026-03-30 00:00');
    expect(format(isoWeekMonday(2026, 44), 'yyyy-MM-dd HH:mm')).toBe('2026-10-26 00:00');
  });
});

describe('Catégorie forcée dans l’export de la Base de données', () => {
  const el = (id: string, over: Partial<BeamElement> = {}): BeamElement => ({
    id, repere: id, zone: 'A', productType: 'Poutre BP IC', section: '', length: 10, weight: 5, factory: 'COU', ...over,
  } as BeamElement);
  const truck = (over: Partial<Truck>): Truck => ({
    id: 't1', number: 'C1', date: '2026-12-29', time: '08:00', elementIds: ['e1'], comment: '', handlingMeans: {}, ...over,
  } as Truck);

  it('la catégorie forcée est prioritaire sur la catégorie calculée', () => {
    expect(getTruckCategoryLabel(truck({}), [el('e1')])).toBe(TRANSPORT_CATEGORIES.standard.label);
    expect(getTruckCategoryLabel(truck({ forcedCategory: 'cat2' }), [el('e1')])).toBe(TRANSPORT_CATEGORIES.cat2.label);
    expect(getTruckCategoryLabel(truck({ forcedCategory: 'standard' }), [el('e1', { length: 20 })])).toBe(TRANSPORT_CATEGORIES.standard.label);
  });

  it('l’Excel de l’archive ZIP affiche la catégorie forcée et une vraie date Excel', () => {
    const wb = buildDatabaseWorkbook([el('e1'), el('e2')], [truck({ forcedCategory: 'cat3' })], []);
    const ws = wb.Sheets['Base de données'];
    expect(ws.J1.v).toBe('Catégorie de transport');
    expect(ws.J2.v).toBe(TRANSPORT_CATEGORIES.cat3.label);
    expect(ws.I1.v).toBe('Date camion');
    expect(ws.I2.t).toBe('n');
    expect(ws.I2.v).toBe(excelDateSerial('2026-12-29'));
    expect(ws.I2.z).toBe('DD/MM/YYYY');
    expect(ws.I3.v).toBe(''); // produit sans camion
  });
});

describe('% de planification avec un filtre produit actif', () => {
  const elements = [
    { id: 'p1', weight: 10, product_type: 'Poutre BP IC' },
    { id: 'p2', weight: 10, product_type: 'Panneau BA' },
  ];
  const trucks = [{ elementIds: ['p1'] }, { elementIds: ['p2'] }];
  const filter = new Set(['Panneaux BA']);
  const types = (t: { elementIds: string[] }) => t.elementIds.map(id => elements.find(e => e.id === id)?.product_type);

  it('le filtre produit ne retient que les camions du type choisi', () => {
    const filtered = trucks.filter(t => truckMatchesProductFilter(types(t), filter));
    expect(filtered).toEqual([{ elementIds: ['p2'] }]);
    expect(trucks.filter(t => truckMatchesProductFilter(types(t), new Set()))).toHaveLength(2);
  });

  it('un chantier à 100 % reste à 100 % et sans prévisionnel quand le % est calculé sur tous les camions', () => {
    const filtered = trucks.filter(t => truckMatchesProductFilter(types(t), filter));
    // ancien comportement (camions filtrés) : 50 %, le prévisionnel réapparaissait
    expect(computePlanningStatus(elements, filtered, true).planningPct).toBe(50);
    // règle : tous les camions du chantier
    expect(computePlanningStatus(elements, trucks, true)).toMatchObject({ planningPct: 100, isFullyComplete: true });
    expect(computePlanningStatus(elements, trucks, false).isFullyComplete).toBe(false);
    expect(computePlanningStatus(elements, [trucks[0]], true)).toMatchObject({ planningPct: 50, isFullyComplete: false });
  });
});
