// Règle : un produit ne peut être chargé que dans un seul camion.

interface TruckRef { id: string; number?: string; elementIds: string[] }

/** Produits de la liste déjà chargés dans un autre camion que `truckId` : produit → camion qui le porte. */
export function findElementsInOtherTrucks<T extends TruckRef>(trucks: T[], truckId: string | null, elementIds: string[]): Map<string, T> {
  const wanted = new Set(elementIds);
  const conflicts = new Map<string, T>();
  trucks.forEach(t => {
    if (t.id === truckId) return;
    t.elementIds.forEach(id => { if (wanted.has(id) && !conflicts.has(id)) conflicts.set(id, t); });
  });
  return conflicts;
}

/** Sépare les produits qui peuvent être chargés dans `truckId` de ceux déjà pris par un autre camion. */
export function splitAssignableElements<T extends TruckRef>(trucks: T[], truckId: string | null, elementIds: string[]): { allowed: string[]; conflicts: Map<string, T> } {
  const conflicts = findElementsInOtherTrucks(trucks, truckId, elementIds);
  return { allowed: [...new Set(elementIds)].filter(id => !conflicts.has(id)), conflicts };
}

/** Références de camions vers des produits qui n'existent plus (signalées, jamais supprimées). */
export function findMissingElementRefs<T extends TruckRef>(trucks: T[], existingElementIds: Iterable<string>): { truck: T; elementId: string }[] {
  const existing = new Set(existingElementIds);
  const out: { truck: T; elementId: string }[] = [];
  trucks.forEach(truck => truck.elementIds.forEach(elementId => { if (!existing.has(elementId)) out.push({ truck, elementId }); }));
  return out;
}

/** Message unique affiché quand un produit est déjà chargé ailleurs (contrôle de l'application ou refus de la base). */
export function alreadyLoadedMessage(count: number, truckNumbers: string[]): string {
  const numbers = [...new Set(truckNumbers.filter(Boolean))].join(', ');
  if (count <= 1) return numbers
    ? `Produit non ajouté : il est déjà chargé dans le camion ${numbers}`
    : 'Produit non ajouté : il est déjà chargé dans un autre camion';
  return `${count} produits non ajoutés : ils sont déjà chargés dans un autre camion${numbers ? ` (${numbers})` : ''}`;
}

/** Marqueur renvoyé par la base quand la contrainte « un produit dans un seul camion » refuse un enregistrement. */
export const PRODUCT_ALREADY_LOADED = 'PRODUCT_ALREADY_LOADED';

/** Lit le refus de la base : nombre de produits refusés et numéros des camions qui les portent ; null pour toute autre erreur. */
export function parseAlreadyLoadedError(error: { message?: string; details?: string | null } | null | undefined): { count: number; truckNumbers: string[] } | null {
  if (!error || !String(error.message ?? '').includes(PRODUCT_ALREADY_LOADED)) return null;
  let rows: { element_id?: string; truck_number?: string }[] = [];
  try {
    const parsed = JSON.parse(error.details || '[]');
    if (Array.isArray(parsed)) rows = parsed;
  } catch { /* détail illisible : message sans numéro de camion */ }
  return {
    count: Math.max(1, new Set(rows.map(r => r.element_id)).size),
    truckNumbers: [...new Set(rows.map(r => r.truck_number || '').filter(Boolean))],
  };
}

/** Listes de produits par camion sans doublon : un produit présent dans plusieurs camions ne reste que dans le premier. */
export function keepFirstTruckPerElement(lists: string[][]): string[][] {
  const seen = new Set<string>();
  return lists.map(ids => ids.filter(id => !seen.has(id) && !!seen.add(id)));
}
