import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { FACTORIES, FACTORY_CODES } from '@/utils/factories';
import { FACTORIES as SERVER_FACTORIES } from '../../supabase/functions/project-location/factories';
import {
  acceptCommune, acceptPrecise, cleanAddressQuery, communeQueries, firstFeature, lastPostcode, sameDepartment, AddressFeature,
} from '../../supabase/functions/project-location/geocode';
import {
  FactoryDistance, MapSite, MAX_POINT_RADIUS, MIN_POINT_RADIUS, POINT_SCALE_FLOOR,
  buildMapPoints, distancesNeedRefresh, factoryCodeOf, formatDistanceKm, formatDuration,
  getDeliveringFactoryCodes, hasAddressChanged, periodTruckCount, pointRadius, sortFactoryDistances, trucksLabel, unlocatedLabel,
} from '@/utils/location';
import { computeForecast } from '@/utils/forecast';
import { FACTORY_COLORS } from '@/utils/transportUtils';
import { PROJECT_INFO_COLUMNS, projectInfoFromRow, distanceFromRow } from '@/utils/rowMappers';

const dist = (factoryCode: string, distanceKm: number, durationMin = 60, computedAt = '2026-12-23T10:00:00Z'): FactoryDistance =>
  ({ factoryCode, distanceKm, durationMin, computedAt });
const codes = (rows: { factory: { code: string } }[]) => rows.map(r => r.factory.code);

describe('usines', () => {
  it('les 10 usines, chacune avec sa couleur et des coordonnées', () => {
    expect(FACTORY_CODES).toEqual(['COU', 'CSB', 'DSR', 'GUI', 'LPM', 'NER', 'THO', 'TOU', 'VER', 'VOR']);
    FACTORIES.forEach(f => {
      expect(FACTORY_COLORS[f.code]).toBeTruthy();
      expect(Number.isFinite(f.latitude) && Number.isFinite(f.longitude)).toBe(true);
    });
  });
  it('LPM (Italie) et NER (Belgique) sont saisies en dur, les autres en France métropolitaine', () => {
    const lpm = FACTORIES.find(f => f.code === 'LPM')!;
    expect(lpm.longitude).toBeGreaterThan(7.5);
    expect(lpm.latitude).toBeCloseTo(44.41, 1);
    FACTORIES.filter(f => !['LPM', 'NER'].includes(f.code)).forEach(f => {
      expect(f.latitude).toBeGreaterThan(42); expect(f.latitude).toBeLessThan(51.2);
      expect(f.longitude).toBeGreaterThan(-5); expect(f.longitude).toBeLessThan(7);
    });
  });
  it('NER est positionnée à Harelbeke d’après OpenStreetMap', () => {
    const ner = FACTORIES.find(f => f.code === 'NER')!;
    expect(ner.name).toBe('RECTOR Nerva');
    expect(ner.address).toBe('Kortrijksesteenweg 244, 8530 Harelbeke, Belgique');
    expect(ner.latitude).toBeCloseTo(50.8459809, 6);
    expect(ner.longitude).toBeCloseTo(3.2956552, 6);
  });
  it('la fonction serveur utilise exactement la même liste', () => {
    expect(SERVER_FACTORIES).toEqual(FACTORIES);
  });
});

describe('localisation au moment de l’enregistrement de l’adresse', () => {
  it('une adresse inchangée ne relance rien, y compris avec une position ajustée à la main', () => {
    expect(hasAddressChanged('12 rue de la Paix, 75001 Paris', '12 rue de la Paix, 75001 Paris')).toBe(false);
    expect(hasAddressChanged('12 rue de la Paix, 75001 Paris', '  12 rue de la Paix, 75001 Paris  ')).toBe(false);
  });
  it('une adresse différente, vidée ou renseignée pour la première fois doit être localisée', () => {
    expect(hasAddressChanged('12 rue de la Paix, 75001 Paris', '9 boulevard Marcel Paul, 31170 Tournefeuille')).toBe(true);
    expect(hasAddressChanged('12 rue de la Paix, 75001 Paris', '')).toBe(true);
    expect(hasAddressChanged('', '9 boulevard Marcel Paul, 31170 Tournefeuille')).toBe(true);
  });
});

describe('formats des distances et des temps', () => {
  it('distance arrondie au kilomètre', () => {
    expect(formatDistanceKm(128.4)).toBe('128 km');
    expect(formatDistanceKm(163.5)).toBe('164 km');
    expect(formatDistanceKm(0.3)).toBe('0 km');
    expect(formatDistanceKm(780.6)).toBe('781 km');
  });
  it('temps en heures et minutes', () => {
    expect(formatDuration(112)).toBe('1 h 52');
    expect(formatDuration(140)).toBe('2 h 20');
    expect(formatDuration(85)).toBe('1 h 25');
    expect(formatDuration(120)).toBe('2 h 00');
    expect(formatDuration(65)).toBe('1 h 05');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(59.6)).toBe('1 h 00');
    expect(formatDuration(0)).toBe('0 min');
  });
  it('sans valeur : tiret', () => {
    expect(formatDistanceKm(null)).toBe('—');
    expect(formatDuration(undefined)).toBe('—');
    expect(formatDuration(NaN)).toBe('—');
  });
});

describe('usines qui livrent', () => {
  it('présentes dans la base de données ou dans les transports prévisionnels', () => {
    expect([...getDeliveringFactoryCodes(['THO', 'THO', 'CSB'], ['GUI'])].sort()).toEqual(['CSB', 'GUI', 'THO']);
  });
  it('sans tenir compte de la casse ni des espaces ; nom complet accepté ; valeurs inconnues ou vides ignorées', () => {
    expect([...getDeliveringFactoryCodes([' tho ', '', null], ['Guimard', 'NER', 'Usine Nord', undefined])].sort()).toEqual(['GUI', 'NER', 'THO']);
    expect(factoryCodeOf('lpm')).toBe('LPM');
    expect(factoryCodeOf('ner')).toBe('NER');
    expect(factoryCodeOf('Usine Nord')).toBeNull();
  });
  it('aucune usine : ensemble vide', () => {
    expect(getDeliveringFactoryCodes([], []).size).toBe(0);
  });
});

describe('tri du tableau des distances', () => {
  const distances = [dist('THO', 128), dist('CSB', 164), dist('GUI', 98), dist('DSR', 150), dist('COU', 320),
    dist('VER', 400), dist('TOU', 510), dist('VOR', 600), dist('NER', 700), dist('LPM', 900)];
  it('usines qui livrent en tête, triées par distance, puis les autres de la plus proche à la plus éloignée', () => {
    const t = sortFactoryDistances(distances, new Set(['CSB', 'THO']));
    expect(codes(t.delivering)).toEqual(['THO', 'CSB']);
    expect(codes(t.others)).toEqual(['GUI', 'DSR', 'COU', 'VER', 'TOU', 'VOR', 'NER', 'LPM']);
  });
  it('une usine qui livre reste en tête même si elle est la plus éloignée', () => {
    const t = sortFactoryDistances(distances, new Set(['LPM']));
    expect(codes(t.delivering)).toEqual(['LPM']);
    expect(codes(t.others)[0]).toBe('GUI');
    expect(t.others).toHaveLength(9);
  });
  it('NER livrante est en tête, puis les autres usines sont triées par distance', () => {
    const t = sortFactoryDistances(distances, new Set(['NER']));
    expect(codes(t.delivering)).toEqual(['NER']);
    expect(codes(t.others)).toEqual(['GUI', 'THO', 'DSR', 'CSB', 'COU', 'VER', 'TOU', 'VOR', 'LPM']);
  });
  it('aucune usine ne livre encore : toutes les usines triées par distance', () => {
    const t = sortFactoryDistances(distances, new Set());
    expect(t.delivering).toEqual([]);
    expect(codes(t.others)).toEqual(['GUI', 'THO', 'DSR', 'CSB', 'COU', 'VER', 'TOU', 'VOR', 'NER', 'LPM']);
  });
  it('les 10 usines figurent toujours ; sans distance : en dernier de leur groupe, par code', () => {
    const t = sortFactoryDistances([dist('THO', 128), dist('GUI', 98)], new Set(['THO', 'CSB']));
    expect(codes(t.delivering)).toEqual(['THO', 'CSB']);
    expect(t.delivering[1].distanceKm).toBeNull();
    expect(codes(t.others)).toEqual(['GUI', 'COU', 'DSR', 'LPM', 'NER', 'TOU', 'VER', 'VOR']);
  });
  it('à distance égale : par code', () => {
    const t = sortFactoryDistances([dist('VOR', 100), dist('COU', 100)], new Set(['VOR', 'COU']));
    expect(codes(t.delivering)).toEqual(['COU', 'VOR']);
  });
});

describe('bouton « Recalculer »', () => {
  const all = (at: string) => FACTORY_CODES.map(c => dist(c, 100, 60, at));
  it('distances à jour : pas de bouton', () => {
    expect(distancesNeedRefresh(all('2026-12-23T10:00:00Z'), '2026-12-23T10:00:00Z')).toBe(false);
    expect(distancesNeedRefresh(all('2026-12-23T10:00:00Z'), null)).toBe(false);
  });
  it('distances antérieures à la dernière position (calcul échoué, anciennes valeurs gardées) : bouton', () => {
    expect(distancesNeedRefresh(all('2026-12-20T10:00:00Z'), '2026-12-23T10:00:00Z')).toBe(true);
  });
  it('distances absentes ou incomplètes : bouton', () => {
    expect(distancesNeedRefresh([], '2026-12-23T10:00:00Z')).toBe(true);
    expect(distancesNeedRefresh(all('2026-12-23T10:00:00Z').slice(1), '2026-12-23T10:00:00Z')).toBe(true);
  });
});

describe('taille des points', () => {
  it('échelle en racine carrée : 4 fois plus de camions = 2 fois plus de rayon ajouté', () => {
    const max = 400;
    const span = MAX_POINT_RADIUS - MIN_POINT_RADIUS;
    expect(pointRadius(400, max)).toBe(MAX_POINT_RADIUS);
    expect(pointRadius(100, max)).toBeCloseTo(MIN_POINT_RADIUS + span / 2, 0);
    expect(pointRadius(25, max)).toBeCloseTo(MIN_POINT_RADIUS + span / 4, 0);
  });
  it('taille minimale et taille maximale', () => {
    expect(pointRadius(0, 400)).toBe(MIN_POINT_RADIUS);
    expect(pointRadius(-3, 400)).toBe(MIN_POINT_RADIUS);
    expect(pointRadius(900, 400)).toBe(MAX_POINT_RADIUS);
    expect(pointRadius(0, 0)).toBe(MIN_POINT_RADIUS);
  });
  it('un gros chantier n’écrase pas les autres : 10 camions face à 500 reste bien au-dessus du minimum', () => {
    expect(pointRadius(10, 500)).toBeGreaterThan(MIN_POINT_RADIUS + 2);
    expect(pointRadius(10, 500)).toBeLessThan(pointRadius(50, 500));
  });
  it('une carte de petits chantiers n’affiche pas que de gros points', () => {
    expect(pointRadius(3, 3)).toBeLessThan(MAX_POINT_RADIUS / 2);
    expect(pointRadius(POINT_SCALE_FLOOR, 3)).toBe(MAX_POINT_RADIUS);
  });
  it('croissante avec le nombre de camions', () => {
    const radii = [0, 1, 5, 20, 80, 200].map(n => pointRadius(n, 200));
    expect([...radii].sort((a, b) => a - b)).toEqual(radii);
  });
});

describe('camions sur la période (même calcul que le Gantt)', () => {
  it('somme des semaines affichées uniquement, arrondie comme le total du Gantt', () => {
    const cells = { '2026-W50': { count: 3 }, '2026-W51': { count: 2.4 }, '2027-W01': { count: 10 } };
    expect(periodTruckCount(cells, [{ key: '2026-W50' }, { key: '2026-W51' }])).toBe(6);
    expect(periodTruckCount(cells, [{ key: '2026-W52' }])).toBe(0);
    expect(periodTruckCount({ a: { count: 84.99999999999 + 0.00000000002 } }, [{ key: 'a' }])).toBe(85);
  });
  it('réels et prévisionnels, à partir de computeForecast', () => {
    const today = new Date(2026, 11, 21); // lundi 21/12/2026, semaine 52
    const weeks = [{ key: '2026-W52' }, { key: '2026-W53' }, { key: '2027-W01' }];
    const result = computeForecast(
      { databaseComplete: false, elements: [{ id: 'e1', weight: 5, length: 6, productType: 'Poteau BA', factory: 'THO' }] },
      [{ date: '2026-12-22', elementIds: ['e1'] }, { date: '2026-12-23', elementIds: [] }],
      [{ year: 2026, weekNumber: 53 }, { year: 2027, weekNumber: 1 }],
      [{ usine: 'THO', productType: 'Poteaux BA', standard: 7, cat1: 0, cat2: 0, cat3: 0 }],
      today, new Set(), { visibleWeeks: weeks },
    );
    const total = periodTruckCount(result.weeks, weeks);
    const ganttTotal = Math.ceil(Math.round(weeks.reduce((s, w) => s + (result.weeks[w.key]?.count || 0), 0) * 1e6) / 1e6);
    expect(total).toBe(ganttTotal);
    expect(total).toBeGreaterThanOrEqual(2); // les 2 camions réels de la semaine 52
    expect(periodTruckCount(result.weeks, [{ key: '2026-W52' }])).toBe(2);
  });
});

describe('points de la carte', () => {
  const site = (id: string, trucks: number, latitude: number | null = 47, longitude: number | null = 1): MapSite => ({
    id, name: `Chantier ${id}`, client: 'Client', address: '12 rue X, 79100 Thouars', cdt: 'CDT', poseur: 'MD', color: '#2563eb', trucks, latitude, longitude,
  });
  it('exactement les chantiers reçus du Gantt (filtres déjà appliqués) : un point par chantier localisé', () => {
    const ganttRows = [site('a', 10), site('b', 40), site('c', 0)];
    const { points, unlocated } = buildMapPoints(ganttRows);
    expect(points.map(p => p.id).sort()).toEqual(['a', 'b', 'c']);
    expect(unlocated).toEqual([]);
    // Un filtre qui retire « b » du Gantt le retire de la carte.
    expect(buildMapPoints(ganttRows.filter(r => r.id !== 'b')).points.map(p => p.id).sort()).toEqual(['a', 'c']);
    expect(buildMapPoints([]).points).toEqual([]);
  });
  it('les chantiers non localisés ne sont pas des points : ils sont listés à part', () => {
    const { points, unlocated } = buildMapPoints([site('a', 10), site('b', 5, null, null), site('c', 5, 47, null)]);
    expect(points.map(p => p.id)).toEqual(['a']);
    expect(unlocated.map(s => s.id)).toEqual(['b', 'c']);
  });
  it('taille selon les camions de la période filtrée (un filtre usine qui réduit les camions réduit le point)', () => {
    const full = buildMapPoints([site('a', 100), site('b', 100)]).points.find(p => p.id === 'a')!;
    const filtered = buildMapPoints([site('a', 20), site('b', 100)]).points.find(p => p.id === 'a')!;
    expect(filtered.radius).toBeLessThan(full.radius);
  });
  it('couleur du poseur, département et informations du survol conservés', () => {
    const p = buildMapPoints([{ ...site('a', 12), color: '#1e3a5f', address: 'Lieu-dit, 20200 Bastia' }]).points[0];
    expect(p).toMatchObject({ color: '#1e3a5f', departement: '2B', name: 'Chantier a', client: 'Client', cdt: 'CDT', poseur: 'MD', trucks: 12 });
  });
  it('les plus gros points sont tracés en premier (les petits restent cliquables au-dessus)', () => {
    expect(buildMapPoints([site('petit', 2), site('gros', 300), site('moyen', 40)]).points.map(p => p.id)).toEqual(['gros', 'moyen', 'petit']);
  });
  it('libellés', () => {
    expect(unlocatedLabel(1)).toBe('1 chantier non localisé');
    expect(unlocatedLabel(3)).toBe('3 chantiers non localisés');
    expect(trucksLabel(1)).toBe('1 camion sur la période');
    expect(trucksLabel(12)).toBe('12 camions sur la période');
  });
});

describe('localisation d’une adresse (règles de la fonction serveur)', () => {
  const feature = (over: Partial<AddressFeature>): AddressFeature =>
    ({ score: 0.9, type: 'housenumber', postcode: '31170', label: 'x', latitude: 43.59, longitude: 1.3, ...over });
  it('code postal : dernier groupe de 5 chiffres', () => {
    expect(lastPostcode('ZAC 95572 ERAGNY - 95310 ST OUEN L’AUMONE')).toBe('95310');
    expect(lastPostcode('sans code')).toBeNull();
    expect(lastPostcode('13 700 MARIGNANE')).toBeNull();
  });
  it('même département (3 chiffres outre-mer)', () => {
    expect(sameDepartment('77146', '77183')).toBe(true);
    expect(sameDepartment('77390', '13015')).toBe(false);
    expect(sameDepartment('97400', '97100')).toBe(false);
    expect(sameDepartment('97400', '97490')).toBe(true);
    expect(sameDepartment(null, '31000')).toBe(false);
  });
  it('recherche nettoyée, 200 caractères au plus, vide si trop courte', () => {
    expect(cleanAddressQuery('  - 12   rue X\n31000 Toulouse ')).toBe('12 rue X 31000 Toulouse');
    expect(cleanAddressQuery('a'.repeat(300))).toHaveLength(200);
    expect(cleanAddressQuery('  ')).toBe('');
    expect(cleanAddressQuery(null)).toBe('');
  });
  it('adresse retenue si le résultat est fiable et dans le département du code postal', () => {
    expect(acceptPrecise('9 bd Marcel Paul, 31170 Tournefeuille', feature({}))).toMatchObject({ precision: 'adresse', latitude: 43.59, longitude: 1.3 });
    expect(acceptPrecise('31170 Tournefeuille', feature({ type: 'municipality' }))?.precision).toBe('commune');
  });
  it('résultat peu fiable ou dans un autre département : refusé', () => {
    expect(acceptPrecise('Rue du Champ de l’Ormeau, 79100 Thouars', feature({ score: 0.58, postcode: '79100' }))).toBeNull();
    expect(acceptPrecise('LES BORDES - A5 SORTIE 15 - 77390 FOUJU', feature({ score: 0.9, postcode: '13015' }))).toBeNull();
    expect(acceptPrecise('x', null)).toBeNull();
  });
  it('sans code postal dans l’adresse : seul le score compte', () => {
    expect(acceptPrecise('9 boulevard Marcel Paul Tournefeuille', feature({ score: 0.7 }))?.precision).toBe('adresse');
  });
  it('repli sur la commune : code postal + texte qui suit, puis code postal seul', () => {
    expect(communeQueries('ZA LA JUSTICE 37800 NOYANT-DE-TOURAINE')).toEqual(['37800 NOYANT-DE-TOURAINE', '37800']);
    expect(communeQueries('La Hutte Saint-Pierre. LA VRAIE-CROIX. 56250')).toEqual(['56250']);
    expect(communeQueries('sans code postal')).toEqual([]);
    expect(communeQueries('83550 VIDAUBAN  contact; RIYAD 07.66.66.47.65')[1]).toBe('83550');
  });
  it('commune retenue seulement avec exactement le code postal saisi', () => {
    expect(acceptCommune('ZA 37800 NOYANT', feature({ type: 'municipality', postcode: '37800', score: 0.3 }))?.precision).toBe('commune');
    expect(acceptCommune('13000 MARSEILLE', feature({ type: 'municipality', postcode: '11800' }))).toBeNull();
    expect(acceptCommune('sans code', feature({}))).toBeNull();
  });
  it('lecture de la réponse de l’API Adresse', () => {
    expect(firstFeature({ features: [{ geometry: { coordinates: [1.3, 43.59] }, properties: { score: 0.96, type: 'housenumber', postcode: '31170', label: 'L' } }] }))
      .toEqual({ score: 0.96, type: 'housenumber', postcode: '31170', label: 'L', longitude: 1.3, latitude: 43.59 });
    expect(firstFeature({ features: [] })).toBeNull();
    expect(firstFeature(null)).toBeNull();
  });
});

describe('lecture en base, sauvegardes et réimportation', () => {
  it('la position se lit avec le chantier (aucune lecture supplémentaire à l’ouverture)', () => {
    ['latitude', 'longitude', 'geocode_source', 'geocoded_at'].forEach(c => expect(PROJECT_INFO_COLUMNS.split(', ')).toContain(c));
    expect(projectInfoFromRow({ latitude: 46.1, longitude: 0.5, geocode_source: 'manuel', geocoded_at: '2026-12-23T10:00:00Z' }))
      .toMatchObject({ latitude: 46.1, longitude: 0.5, geocodeSource: 'manuel', geocodedAt: '2026-12-23T10:00:00Z' });
    expect(projectInfoFromRow({})).toMatchObject({ latitude: null, longitude: null, geocodeSource: null });
  });
  it('distance lue en base', () => {
    expect(distanceFromRow({ factory_code: 'THO', distance_km: '128.4', duration_min: '112', computed_at: 'd' }))
      .toEqual({ factoryCode: 'THO', distanceKm: 128.4, durationMin: 112, computedAt: 'd' });
  });
  it('archivage et sauvegarde globale exportent toutes les colonnes du chantier (dont la position), jamais les distances', () => {
    const archive = readFileSync('src/utils/projectArchive.ts', 'utf8');
    const backup = readFileSync('supabase/functions/weekly-backup/index.ts', 'utf8');
    expect(archive).toMatch(/from\('projects'\)\.select\('\*'\)/);
    expect(backup).toMatch(/\.from\("projects"\)\s*\.select\("\*"\)/);
    expect(archive).not.toContain("fetchAll('project_factory_distances'");
    expect(backup).not.toContain('project_factory_distances');
  });
  it('le contrôle de la base accepte uniquement « auto » et « manuel »', () => {
    const sql = readFileSync('drizzle/migrations/0012_project_location.sql', 'utf8');
    expect(sql).toContain("geocode_source IN ('auto', 'manuel')");
  });
});

describe('réimportation', () => {
  it('la position de l’archive est restaurée et les distances sont recalculées ; ancien fichier : localisé d’après l’adresse', async () => {
    vi.resetModules();
    const inserts: { table: string; rows: any }[] = [];
    const invoke = vi.fn(async () => ({ data: { status: 'located' }, error: null }));
    vi.doMock('@/integrations/supabase/client', () => ({
      supabase: {
        from: (table: string) => ({
          insert: (rows: any) => {
            inserts.push({ table, rows });
            return { error: null, select: () => ({ single: async () => ({ data: { token: 't' }, error: null }) }) };
          },
        }),
        rpc: async () => ({ error: null }),
        functions: { invoke },
      },
    }));
    const { importProjectBundle } = await import('@/utils/projectArchive');
    const bundle = (project: object) => ({
      formatVersion: 1, exportedAt: '', project, teams: [], beam_elements: [], trucks: [], plans: [], forecast_weeks: [],
      forecast_slots: [], forecast_history: [], adv_status: [], adv_cautions_custom: [], adv_relances: [], adv_historique: [],
    });
    const res = await importProjectBundle(bundle({ site_name: 'A', latitude: 46.1, longitude: 0.5, geocode_source: 'manuel' }));
    const row = inserts.find(i => i.table === 'projects')!.rows;
    expect(row).toMatchObject({ latitude: 46.1, longitude: 0.5, geocode_source: 'manuel' });
    expect(invoke).toHaveBeenCalledWith('project-location', { body: { action: 'ensure', project_id: res.projectId } });
    expect(inserts.some(i => i.table === 'project_factory_distances')).toBe(false);

    // Ancien fichier, sans position : importable, et la même demande localise le chantier d'après son adresse.
    inserts.length = 0; invoke.mockClear();
    const old = await importProjectBundle(bundle({ site_name: 'Ancien', site_address: '31170 Tournefeuille' }));
    expect(inserts.find(i => i.table === 'projects')!.rows.latitude).toBeUndefined();
    expect(invoke).toHaveBeenCalledWith('project-location', { body: { action: 'ensure', project_id: old.projectId } });

    // Service indisponible : l'import aboutit quand même.
    invoke.mockRejectedValueOnce(new Error('indisponible'));
    await expect(importProjectBundle(bundle({ site_name: 'B' }))).resolves.toBeTruthy();
    vi.doUnmock('@/integrations/supabase/client');
  }, 15000);
});
