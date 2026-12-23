import { beforeEach, expect, it, vi } from 'vitest';

const { inserts, from, rpcCalls, rpc } = vi.hoisted(() => {
  const rpcCalls: { fn: string; params: any }[] = [];
  const rpc = vi.fn(async (fn: string, params: any) => { rpcCalls.push({ fn, params }); return { error: null }; });
  const inserts: { table: string; rows: any }[] = [];
  const from = vi.fn((table: string) => ({
    insert: (rows: any) => {
      inserts.push({ table, rows });
      return { error: null, select: () => ({ single: async () => ({ data: { token: 'test' }, error: null }) }) };
    },
  }));
  return { inserts, from, rpcCalls, rpc };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from, rpc } }));
import { importProjectBundle, ProjectBundle } from '@/utils/projectArchive';

beforeEach(() => { inserts.length = 0; rpcCalls.length = 0; });
const bundle = (project: object): ProjectBundle => ({
  formatVersion: 1, exportedAt: '', project, teams: [], beam_elements: [], trucks: [], plans: [],
  forecast_weeks: [], forecast_slots: [], forecast_history: [], adv_status: [], adv_cautions_custom: [], adv_relances: [], adv_historique: [],
});
it('restaure le chargé d’études lors de la réimportation', async () => {
  await importProjectBundle(bundle({ design_manager: 'Taoufik ELKHATTABI' }));
  expect(inserts.find(i => i.table === 'projects')?.rows.design_manager).toBe('Taoufik ELKHATTABI');
});
it('importe les anciens fichiers sans chargé d’études avec une valeur nulle', async () => {
  await importProjectBundle(bundle({ site_name: 'Ancien chantier' }));
  expect(inserts.find(i => i.table === 'projects')?.rows.design_manager).toBeNull();
});it('ancienne archive sans historique : importable, avec une seule ligne « Réimportation du chantier »', async () => {
  await importProjectBundle({ ...bundle({ site_name: 'Ancien chantier' }), trucks: [{ id: 't1', project_id: 'old', number: '1', date: '2026-01-05', time: '08:00', element_ids: [] }] });
  const trucks = rpcCalls.filter(c => c.fn === 'import_trucks');
  expect(trucks).toHaveLength(1);
  expect(trucks[0].params.p_rows).toHaveLength(1);
  expect(inserts.some(i => i.table === 'trucks')).toBe(false); // les camions recréés ne passent plus par un ajout direct
  const history = rpcCalls.filter(c => c.fn === 'import_planning_history');
  expect(history).toHaveLength(1);
  expect(history[0].params).toMatchObject({ p_rows: [], p_done: true });
});
it('archive avec historique : restauré avec le nouveau camion, la ligne de réimportation part avec le dernier lot', async () => {
  await importProjectBundle({
    ...bundle({ site_name: 'Chantier' }),
    trucks: [{ id: 't1', project_id: 'old', number: '1', date: '2026-01-05', time: '08:00', element_ids: [] }],
    planning_history: [{ id: 'h', project_id: 'old', truck_id: 't1', truck_number: '1', action: 'truck_date', old_value: { date: '2026-01-04' }, new_value: { date: '2026-01-05' }, batch_id: null, user_email: 'a@rector.fr', created_at: '2026-01-04T08:00:00Z' }],
  });
  const newTruckId = rpcCalls.find(c => c.fn === 'import_trucks')!.params.p_rows[0].id;
  const history = rpcCalls.filter(c => c.fn === 'import_planning_history');
  expect(history).toHaveLength(1);
  expect(history[0].params.p_done).toBe(true);
  expect(history[0].params.p_rows[0]).toMatchObject({ truck_id: newTruckId, action: 'truck_date', user_email: 'a@rector.fr' });
});
