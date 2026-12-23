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
