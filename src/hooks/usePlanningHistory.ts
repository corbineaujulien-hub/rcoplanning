import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/utils/fetchAll';
import { HISTORY_COLUMNS, historyEntryFromRow } from '@/utils/rowMappers';
import {
  HISTORY_ACTION, HISTORY_PAGE_SIZE, HistoryCursor, HistoryEntry, HistoryFilters,
  applyHistoryCursor, applyHistoryFilters, nextHistoryCursor, sortHistoryDetails,
} from '@/utils/planningHistory';

const KEY = 'planning-history';

/** Une page de 50 lignes, de la plus récente à la plus ancienne, filtres appliqués par la base. */
async function fetchHistoryPage(projectId: string, filters: HistoryFilters, cursor: HistoryCursor | null): Promise<HistoryEntry[]> {
  let query = applyHistoryFilters((supabase.from as any)('planning_history').select(HISTORY_COLUMNS), projectId, filters);
  query = applyHistoryCursor(query, cursor);
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(HISTORY_PAGE_SIZE);
  if (error) throw error;
  return (data || []).map(historyEntryFromRow);
}

/**
 * Historique du planning d'un chantier : lu uniquement quand le panneau est ouvert,
 * par pages de 50, sans abonnement en direct (bouton « Actualiser »).
 */
export function usePlanningHistory(projectId: string, filters: HistoryFilters, enabled: boolean) {
  const queryClient = useQueryClient();
  const pages = useInfiniteQuery({
    queryKey: [KEY, projectId, 'pages', filters],
    enabled,
    initialPageParam: null as HistoryCursor | null,
    queryFn: ({ pageParam }) => fetchHistoryPage(projectId, filters, pageParam),
    getNextPageParam: (last: HistoryEntry[]) => nextHistoryCursor(last),
    staleTime: 0,
    gcTime: 0,
  });
  const users = useQuery({
    queryKey: [KEY, projectId, 'users'],
    enabled,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('planning_history_users', { p_project_id: projectId });
      if (error) throw error;
      return ((data || []) as { user_email: string }[]).map(r => r.user_email || '');
    },
    staleTime: 0,
    gcTime: 0,
  });
  /** Relit l'historique depuis la première page (les détails dépliés sont relus aussi). */
  const refresh = () => queryClient.resetQueries({ queryKey: [KEY, projectId] });
  return { pages, users: users.data || [], refresh };
}

/** Détail d'une opération de masse : chargé seulement quand sa synthèse est dépliée. */
export function usePlanningHistoryDetails(projectId: string, batchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [KEY, projectId, 'details', batchId],
    enabled: enabled && !!batchId,
    queryFn: async () => {
      const rows = await fetchAllRows('planning_history', HISTORY_COLUMNS, {
        filter: q => q.eq('project_id', projectId).eq('batch_id', batchId).neq('action', HISTORY_ACTION.bulk),
      });
      return sortHistoryDetails(rows.map(historyEntryFromRow));
    },
    staleTime: 0,
    gcTime: 0,
  });
}
