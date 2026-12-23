import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import {
  LAST_SEEN_INTERVAL_MS, resetLastSeenMemory, shouldTouchLastSeen, sortAccountsByLastSeen, touchLastSeen,
  type UserAccount,
} from '@/utils/userActivity';
import { userAccountFromRow } from '@/utils/rowMappers';

const HOUR = 60 * 60 * 1000;

describe("dernière activité : au plus une fois par heure (application)", () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: true, error: null }); resetLastSeenMemory(); });

  it("l'intervalle est d'une heure", () => {
    expect(LAST_SEEN_INTERVAL_MS).toBe(HOUR);
    expect(shouldTouchLastSeen(null, 0)).toBe(true);
    expect(shouldTouchLastSeen(1000, 1000 + HOUR - 1)).toBe(false);
    expect(shouldTouchLastSeen(1000, 1000 + HOUR)).toBe(true);
  });

  it("n'appelle la base qu'une fois par heure et par utilisateur", async () => {
    const t0 = 1_700_000_000_000;
    expect(await touchLastSeen('u1', t0)).toBe(true);
    expect(await touchLastSeen('u1', t0 + 10 * 60 * 1000)).toBe(false);
    expect(await touchLastSeen('u1', t0 + HOUR - 1)).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('touch_last_seen');
    expect(await touchLastSeen('u2', t0 + 1)).toBe(true);
    expect(await touchLastSeen('u1', t0 + HOUR)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("un échec n'interrompt pas l'application et sera retenté", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'réseau' } });
    expect(await touchLastSeen('u1', 0)).toBe(false);
    rpc.mockRejectedValueOnce(new Error('hors ligne'));
    expect(await touchLastSeen('u1', 1)).toBe(false);
    expect(await touchLastSeen('u1', 2)).toBe(true);
  });

  it("le signalement ne bloque pas l'ouverture : il n'est jamais attendu", () => {
    const source = readFileSync('src/utils/userActivity.ts', 'utf8');
    const tracking = source.slice(source.indexOf('export function startLastSeenTracking'));
    expect(tracking).toContain('void touchLastSeen(userId)');
    expect(tracking).toContain('requestIdleCallback');
    expect(readFileSync('src/context/AuthContext.tsx', 'utf8')).not.toMatch(/await\s+(touchLastSeen|startLastSeenTracking)/);
  });
});

describe('tableau des comptes', () => {
  const account = (email: string, lastSeenAt: string | null, lastSignInAt: string | null = null): UserAccount =>
    ({ userId: email, email, createdAt: '2026-01-01T00:00:00Z', lastSeenAt, lastSignInAt });

  it('trie de la dernière activité la plus ancienne à la plus récente, sans activité en premier', () => {
    const sorted = sortAccountsByLastSeen([
      account('c@x', '2026-12-20T10:00:00Z'),
      account('a@x', null),
      account('b@x', '2026-11-01T10:00:00Z'),
      account('d@x', null, '2026-12-01T10:00:00Z'),
    ]);
    expect(sorted.map(a => a.email)).toEqual(['a@x', 'b@x', 'd@x', 'c@x']);
  });

  it('convertit une ligne de la base', () => {
    expect(userAccountFromRow({ user_id: 'u', email: 'a@x', created_at: 'c', last_sign_in_at: null, last_seen_at: 's' }))
      .toEqual({ userId: 'u', email: 'a@x', createdAt: 'c', lastSignInAt: null, lastSeenAt: 's' });
  });
});

describe('règles en base : last_seen_at et liste des comptes', () => {
  const ADMIN = '00000000-0000-0000-0000-0000000000a1';
  const OTHER = '00000000-0000-0000-0000-0000000000b2';
  let db: PGlite;
  const as = (id: string | null, email: string | null) =>
    db.exec(`select set_config('test.uid', '${id ?? ''}', false), set_config('test.email', '${email ?? ''}', false)`);
  const seen = async (id: string) =>
    (await db.query<{ t: string | null }>(`select last_seen_at::text as t from public.user_activity where user_id = '${id}'`)).rows[0]?.t ?? null;
  const touch = async () => (await db.query<{ ok: boolean }>('select public.touch_last_seen() as ok')).rows[0].ok;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema storage;
      create table storage.objects (bucket_id text);
      alter table storage.objects enable row level security;
      create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz);
      insert into auth.users (id, email) values ('${ADMIN}', 'julien.corbineau@rector.fr'), ('${OTHER}', 'corbineau.julien@gmail.com');
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select jsonb_build_object('email', nullif(current_setting('test.email', true), '')) $$;
    `);
    await db.exec(readFileSync('drizzle/migrations/0014_backup_admin_single_definition.sql', 'utf8'));
    await db.exec(readFileSync('drizzle/migrations/0015_user_last_seen.sql', 'utf8'));
  }, 60_000);

  it("n'écrit la date qu'une fois par heure et par utilisateur", async () => {
    await as(OTHER, 'corbineau.julien@gmail.com');
    expect(await touch()).toBe(true);
    const first = await seen(OTHER);
    expect(first).not.toBeNull();
    expect(await touch()).toBe(false);
    await db.exec(`update public.user_activity set last_seen_at = now() - interval '59 minutes' where user_id = '${OTHER}'`);
    const at59 = await seen(OTHER);
    expect(await touch()).toBe(false);
    expect(await seen(OTHER)).toBe(at59);
    await db.exec(`update public.user_activity set last_seen_at = now() - interval '61 minutes' where user_id = '${OTHER}'`);
    const at61 = await seen(OTHER);
    expect(await touch()).toBe(true);
    expect(await seen(OTHER)).not.toBe(at61);
  });

  it("chaque utilisateur n'écrit que sa propre ligne, et rien sans connexion", async () => {
    await as(ADMIN, 'julien.corbineau@rector.fr');
    const before = await seen(OTHER);
    expect(await touch()).toBe(true);
    expect(await seen(OTHER)).toBe(before);
    await as(null, null);
    await expect(touch()).rejects.toThrow(/Non autorisé/);
  });

  it("la liste des comptes est fournie à l'administrateur seulement", async () => {
    await as(ADMIN, 'julien.corbineau@rector.fr');
    const { rows } = await db.query<{ email: string; last_seen_at: string | null }>('select * from public.list_user_accounts()');
    expect(rows.map(r => r.email)).toEqual(['corbineau.julien@gmail.com', 'julien.corbineau@rector.fr']);
    expect(rows.every(r => r.last_seen_at !== null)).toBe(true);
    await as(OTHER, 'corbineau.julien@gmail.com');
    await expect(db.query('select * from public.list_user_accounts()')).rejects.toThrow(/réservé/);
    await as(null, null);
    await expect(db.query('select * from public.list_user_accounts()')).rejects.toThrow(/réservé/);
  });

  it("aucun accès direct à la table, ni aux fonctions sans connexion", async () => {
    const { rows } = await db.query<Record<string, boolean>>(`
      select has_table_privilege('authenticated', 'public.user_activity', 'select') as auth_select,
             has_table_privilege('authenticated', 'public.user_activity', 'insert') as auth_insert,
             has_table_privilege('authenticated', 'public.user_activity', 'update') as auth_update,
             has_table_privilege('authenticated', 'public.user_activity', 'delete') as auth_delete,
             has_table_privilege('anon', 'public.user_activity', 'select') as anon_select,
             has_function_privilege('anon', 'public.list_user_accounts()', 'execute') as anon_list,
             has_function_privilege('anon', 'public.touch_last_seen()', 'execute') as anon_touch,
             (select relrowsecurity from pg_class where oid = 'public.user_activity'::regclass) as rls`);
    expect(rows[0]).toEqual({
      auth_select: false, auth_insert: false, auth_update: false, auth_delete: false,
      anon_select: false, anon_list: false, anon_touch: false, rls: true,
    });
  });
});
