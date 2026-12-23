// Usines qui livrent les chantiers, avec leurs coordonnées (calculées une fois à partir de l'adresse,
// jamais à l'affichage). LPM (Italie), NER (Belgique) et THO (rue absente de la base d'adresses de l'État)
// sont saisies en dur d'après OpenStreetMap. Copie identique : supabase/functions/project-location/factories.ts.
export interface Factory { code: string; name: string; address: string; latitude: number; longitude: number }

export const FACTORIES: Factory[] = [
  { code: 'COU', name: 'RECTOR Courcelles', address: 'Voie Jean-Luc Recher, 27940 Courcelles-sur-Seine', latitude: 49.187195, longitude: 1.366978 },
  { code: 'CSB', name: 'RECTOR Celles-sur-Belle', address: 'Route des Chaillettes, 79370 Celles-sur-Belle', latitude: 46.2409, longitude: -0.191075 },
  { code: 'DSR', name: 'RECTOR Dangé-Saint-Romain', address: '94 Rte de Piolant, 86220 Dangé-Saint-Romain', latitude: 46.915457, longitude: 0.592865 },
  { code: 'GUI', name: 'GUIMARD', address: 'Le Puits Garnier, 49123 Champtocé-sur-Loire', latitude: 47.411439, longitude: -0.880443 },
  { code: 'LPM', name: 'LPM', address: 'C.so Inghilterra 13/A, 12084 Mondovì, Italie', latitude: 44.4148742, longitude: 7.8174438 },
  { code: 'NER', name: 'RECTOR Nerva', address: 'Kortrijksesteenweg 244, 8530 Harelbeke, Belgique', latitude: 50.8459809, longitude: 3.2956552 },
  { code: 'THO', name: 'TECHNI PREFA Thouars', address: "Rue du Champ de l'Ormeau, 79100 Thouars", latitude: 46.9990988, longitude: -0.2575994 },
  { code: 'TOU', name: 'RECTOR Tournefeuille', address: '9 boulevard Marcel Paul, 31170 Tournefeuille', latitude: 43.594429, longitude: 1.30867 },
  { code: 'VER', name: 'RECTOR Verberie', address: '670 Rue Bief, 60126 Longueil-Sainte-Marie', latitude: 49.320686, longitude: 2.71836 },
  { code: 'VOR', name: 'RECTOR Voreppe', address: '220 Rte de Voiron, 38340 Voreppe', latitude: 45.310282, longitude: 5.622699 },
];

export const FACTORY_CODES: string[] = FACTORIES.map(f => f.code);
