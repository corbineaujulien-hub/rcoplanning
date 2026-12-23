import { supabase } from '@/integrations/supabase/client';

/** Taille d'une page : la base ne renvoie jamais plus de 1 000 lignes par lecture. */
export const PAGE_SIZE = 1000;

export interface OrderBy { column: string; ascending?: boolean }

export interface FetchAllOptions {
  /** Restrictions de la lecture, par exemple q => q.eq('project_id', id). */
  filter?: (query: any) => any;
  /** Tri voulu à l'écran ; l'identifiant est toujours ajouté en dernier critère. */
  orderBy?: OrderBy[];
  /** Colonne unique qui départage les lignes (identifiant par défaut). */
  uniqueColumn?: string;
}

type PageResult = { data: unknown; error: unknown };

/** Lit toutes les pages d'une lecture déjà triée, jusqu'à une page incomplète. */
async function readAllPages<T>(readPage: (from: number, to: number) => PromiseLike<PageResult>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data || []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function applyOrder(query: any, options: FetchAllOptions): any {
  const unique = options.uniqueColumn ?? 'id';
  let q = query;
  (options.orderBy || []).forEach(o => {
    if (o.column !== unique) q = q.order(o.column, { ascending: o.ascending ?? true });
  });
  // Tri imposé sur une colonne unique : sans lui, une ligne peut être sautée ou lue deux fois entre deux pages.
  const own = (options.orderBy || []).find(o => o.column === unique);
  return q.order(unique, { ascending: own?.ascending ?? true });
}

/**
 * Seule fonction de lecture paginée de l'application : lit toutes les lignes d'une table,
 * par pages de 1 000, toujours triées (tri demandé puis identifiant).
 */
export function fetchAllRows<T = any>(table: string, columns: string, options: FetchAllOptions = {}): Promise<T[]> {
  return readAllPages<T>((from, to) => {
    let query = (supabase.from as any)(table).select(columns);
    if (options.filter) query = options.filter(query);
    return applyOrder(query, options).range(from, to);
  });
}

/** Même lecture paginée et triée pour une fonction de la base qui renvoie des lignes. */
export function fetchAllRpcRows<T = any>(fn: string, uniqueColumn: string): Promise<T[]> {
  return readAllPages<T>((from, to) =>
    applyOrder((supabase as any).rpc(fn), { uniqueColumn }).range(from, to));
}
