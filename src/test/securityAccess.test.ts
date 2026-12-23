import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_OWNER_EMAIL, isBackupOwner } from '@/utils/backups';

describe('accès aux sauvegardes globales', () => {
  it('reconnaît le compte propriétaire sans tenir compte de la casse ni des espaces', () => {
    expect(isBackupOwner(BACKUP_OWNER_EMAIL)).toBe(true);
    expect(isBackupOwner('  JULIEN.CORBINEAU@RECTOR.FR  ')).toBe(true);
  });

  it.each([undefined, null, '', 'autre@rector.fr', 'julien.corbineau@rector.fr.evil.com'])(
    'refuse le compte %s',
    email => {
      expect(isBackupOwner(email)).toBe(false);
    },
  );

  it('utilise le même compte propriétaire dans la fonction de sauvegarde', () => {
    const source = readFileSync('supabase/functions/weekly-backup/index.ts', 'utf8');
    expect(source).toContain(`const BACKUP_OWNER_EMAIL = "${BACKUP_OWNER_EMAIL}"`);
    expect(source).toContain('await admin.auth.getUser(');
  });

  it('contrôle le compte avant tout déclenchement manuel', () => {
    const source = readFileSync('supabase/functions/weekly-backup/index.ts', 'utf8');
    const serve = source.slice(source.indexOf('Deno.serve'));
    expect(serve.indexOf('await admin.auth.getUser(')).toBeLessThan(serve.indexOf('await runBackup()'));
    expect(serve).toContain('status: 401');
    expect(serve).toContain('status: 403');
    expect(serve).toContain('ManualBodySchema.safeParse');
  });
});
