import { describe, expect, it } from 'vitest';
import XLSX from 'xlsx-js-style';
import { accountsExportFileName, buildAccountsWorkbook } from '@/utils/accountsExport';
import {
  DEFAULT_ACCOUNT_SORT, nextAccountSort, sortAccountsByLastSeen, sortUserAccounts, type UserAccount,
} from '@/utils/userActivity';
import { EXCEL_DATE_TIME_FORMAT, excelDateSerial, excelDateTimeSerial } from '@/utils/dates';

const account = (
  email: string,
  createdAt: string,
  lastSignInAt: string | null,
  lastSeenAt: string | null,
): UserAccount => ({ userId: email, email, createdAt, lastSignInAt, lastSeenAt });

const rows = [
  account('b@rector.fr', '2026-02-01T08:00:00Z', '2026-02-02T08:00:00Z', '2026-02-03T08:00:00Z'),
  account('a@rector.fr', '2026-03-01T08:00:00Z', null, null),
  account('c@rector.fr', '2026-01-01T08:00:00Z', '2026-01-02T08:00:00Z', '2026-01-03T08:00:00Z'),
];

describe('tri des comptes utilisateurs', () => {
  it('conserve le tri initial, de la plus ancienne à la plus récente activité', () => {
    expect(sortAccountsByLastSeen(rows).map(row => row.email)).toEqual(['a@rector.fr', 'c@rector.fr', 'b@rector.fr']);
    expect(sortUserAccounts(rows).map(row => row.email)).toEqual(['a@rector.fr', 'c@rector.fr', 'b@rector.fr']);
  });

  it('trie chaque colonne en croissant puis en décroissant', () => {
    expect(sortUserAccounts(rows, { key: 'email', direction: 'asc' }).map(row => row.email))
      .toEqual(['a@rector.fr', 'b@rector.fr', 'c@rector.fr']);
    expect(sortUserAccounts(rows, { key: 'createdAt', direction: 'asc' }).map(row => row.email))
      .toEqual(['c@rector.fr', 'b@rector.fr', 'a@rector.fr']);
    expect(sortUserAccounts(rows, { key: 'createdAt', direction: 'desc' }).map(row => row.email))
      .toEqual(['a@rector.fr', 'b@rector.fr', 'c@rector.fr']);
    expect(sortUserAccounts(rows, { key: 'lastSignInAt', direction: 'asc' }).map(row => row.email))
      .toEqual(['a@rector.fr', 'c@rector.fr', 'b@rector.fr']);
    expect(nextAccountSort(DEFAULT_ACCOUNT_SORT, 'lastSeenAt')).toEqual({ key: 'lastSeenAt', direction: 'desc' });
    expect(nextAccountSort(DEFAULT_ACCOUNT_SORT, 'email')).toEqual({ key: 'email', direction: 'asc' });
  });
});

describe('export Excel des comptes utilisateurs', () => {
  it('écrit les colonnes affichées, les vraies dates, les filtres et les largeurs', () => {
    const sorted = sortUserAccounts(rows, { key: 'email', direction: 'asc' });
    const wb = buildAccountsWorkbook(sorted);
    const ws = wb.Sheets['Comptes utilisateurs'];

    expect(ws['!ref']).toBe('A1:D4');
    expect([ws.A1.v, ws.B1.v, ws.C1.v, ws.D1.v]).toEqual(['Compte', 'Création', 'Dernière connexion', 'Dernière activité']);
    expect([ws.A2.v, ws.A3.v, ws.A4.v]).toEqual(['a@rector.fr', 'b@rector.fr', 'c@rector.fr']);
    expect(ws.B2.t).toBe('n');
    expect(ws.B2.z).toBe(EXCEL_DATE_TIME_FORMAT);
    expect(ws.C2.v).toBe('');
    expect(ws.D2.v).toBe('');
    expect(ws.C3.t).toBe('n');
    expect(ws.D3.t).toBe('n');
    expect(ws['!autofilter']).toEqual({ ref: 'A1:D4' });
    expect(ws['!cols']).toHaveLength(4);
    expect(ws['!cols'].every((column: { wch: number }) => column.wch >= 12)).toBe(true);

    const written = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    expect(written.length).toBeGreaterThan(0);
    const reread = XLSX.read(written, { type: 'buffer' });
    expect(reread.Sheets['Comptes utilisateurs'].B2.t).toBe('n');
  });

  it('utilise le format JJ/MM/AAAA HH:MM et le nom de fichier partagé', () => {
    expect(excelDateTimeSerial(new Date(2026, 0, 15, 10, 30)))
      .toBe(excelDateSerial('2026-01-15') + 10.5 / 24);
    expect(accountsExportFileName(new Date(2026, 11, 23))).toBe('comptes_utilisateurs_23-12-2026.xlsx');
  });
});
