import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchIsBackupAdmin } from '@/utils/backups';

const ADMIN = 'julien.corbineau@rector.fr';
const MIGRATION = 'drizzle/migrations/0014_backup_admin_single_definition.sql';

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe('compte administrateur des sauvegardes', () => {
  it("est défini à un seul endroit : la fonction is_backup_admin de la base", () => {
    const code = [...filesUnder('src'), ...filesUnder('supabase/functions')]
      .filter(f => /\.(ts|tsx)$/.test(f) && !f.startsWith(join('src', 'test')));
    expect(code.filter(f => readFileSync(f, 'utf8').includes(ADMIN))).toEqual([]);
    expect(readFileSync(MIGRATION, 'utf8').split(ADMIN).length - 1).toBe(1);
  });

  describe('règle en base', () => {
    const asUser = async (db: PGlite, email: string | null) => {
      await db.exec(`select set_config('test.email', '${email ?? ''}', false)`);
      return (await db.query<{ ok: boolean }>('select public.is_backup_admin() as ok')).rows[0].ok;
    };
    let db: PGlite;
    beforeEach(async () => {
      if (db) return;
      db = new PGlite();
      await db.exec(`
        create role anon; create role authenticated; create role service_role;
        create schema auth; create schema storage;
        create table storage.objects (bucket_id text);
        alter table storage.objects enable row level security;
        create function auth.jwt() returns jsonb language sql stable as
          $$ select case when current_setting('test.email', true) in ('', null) then '{}'::jsonb
             else jsonb_build_object('email', current_setting('test.email', true)) end $$;
      `);
      await db.exec(readFileSync(MIGRATION, 'utf8'));
    }, 60_000);

    it("accepte l'administrateur, sans tenir compte de la casse ni des espaces", async () => {
      expect(await asUser(db, ADMIN)).toBe(true);
      expect(await asUser(db, '  JULIEN.CORBINEAU@RECTOR.FR ')).toBe(true);
    });

    it.each(['corbineau.julien@gmail.com', 'autre@rector.fr', 'julien.corbineau@rector.fr.evil.com', null])(
      'refuse le compte %s',
      async email => {
        expect(await asUser(db, email)).toBe(false);
      },
    );

    it('ne peut pas être interrogée sans connexion', async () => {
      const { rows } = await db.query<{ anon: boolean; auth: boolean }>(`
        select has_function_privilege('anon', 'public.is_backup_admin()', 'execute') as anon,
               has_function_privilege('authenticated', 'public.is_backup_admin()', 'execute') as auth`);
      expect(rows[0]).toEqual({ anon: false, auth: true });
    });
  });

  it("le bouton Sauvegardes n'est accordé que sur une réponse positive de la base", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await fetchIsBackupAdmin()).toBe(true);
    expect(rpc).toHaveBeenCalledWith('is_backup_admin');
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await fetchIsBackupAdmin()).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'permission denied' } });
    expect(await fetchIsBackupAdmin()).toBe(false);
  });
});

describe('fonctions serveur : contrôle de l\'appelant avant tout traitement', () => {
  it('weekly-backup : secret de planification ou administrateur, avant toute sauvegarde', () => {
    const source = readFileSync('supabase/functions/weekly-backup/index.ts', 'utf8');
    const serve = source.slice(source.indexOf('Deno.serve'));
    const run = /runBackup\(\)/g;
    const first = serve.search(run);
    expect(serve.indexOf('authenticateCronRequest(req)')).toBeGreaterThan(-1);
    expect(serve.indexOf('authenticateCronRequest(req)')).toBeLessThan(first);
    const manual = serve.slice(serve.indexOf('Déclenchement manuel'));
    expect(manual.indexOf('.auth.getUser(')).toBeLessThan(manual.indexOf('runBackup()'));
    expect(manual.indexOf('rpc("is_backup_admin")')).toBeLessThan(manual.indexOf('runBackup()'));
    expect(manual).toContain('401');
    expect(manual).toContain('403');
    // Aucun déclenchement hors requête contrôlée.
    expect(source).not.toContain('Deno.cron');
    expect(source.slice(0, source.indexOf('Deno.serve'))).not.toMatch(/^\s*(await\s+)?runBackup\(\)/m);
  });

  it('project-location : utilisateur connecté vérifié avant la lecture de la demande', () => {
    const source = readFileSync('supabase/functions/project-location/index.ts', 'utf8');
    const serve = source.slice(source.indexOf('Deno.serve'));
    expect(serve.indexOf('auth.getClaims(')).toBeGreaterThan(-1);
    expect(serve.indexOf('auth.getClaims(')).toBeLessThan(serve.indexOf('req.json()'));
    expect(serve).toContain("role !== 'authenticated'");
  });

  it('toute fonction serveur est couverte par ces contrôles', () => {
    const functions = readdirSync('supabase/functions').filter(n => !n.startsWith('_')).sort();
    expect(functions).toEqual(['project-location', 'weekly-backup']);
  });
});
