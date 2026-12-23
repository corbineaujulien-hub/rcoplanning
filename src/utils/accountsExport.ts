import XLSX from 'xlsx-js-style';
import { ACCOUNT_COLUMNS, type UserAccount } from '@/utils/userActivity';
import { formatDateTimeFR, writeExcelDateTimeCell } from '@/utils/dates';
import { buildFileName } from '@/utils/fileNames';
import { BRAND_NAVY, WHITE, excelColor } from '@/utils/colors';

const SHEET_NAME = 'Comptes utilisateurs';

/** Nom du fichier des comptes : comptes_utilisateurs_JJ-MM-AAAA.xlsx. */
export function accountsExportFileName(date: Date = new Date()): string {
  return buildFileName({ type: 'comptes_utilisateurs', date, extension: 'xlsx' });
}

/** Classeur Excel des comptes, dans l'ordre exact des lignes reçues. */
export function buildAccountsWorkbook(accounts: UserAccount[]) {
  const headers = ACCOUNT_COLUMNS.map(column => column.label);
  const rows = accounts.map(account => [account.email, '', '', '']);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);

  accounts.forEach((account, rowIndex) => {
    [account.createdAt, account.lastSignInAt, account.lastSeenAt].forEach((value, dateIndex) => {
      if (!value) return;
      writeExcelDateTimeCell(ws, XLSX.utils.encode_cell({ r: rowIndex + 1, c: dateIndex + 1 }), value);
    });
  });

  const headerStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: excelColor(BRAND_NAVY) } },
    font: { bold: true, color: { rgb: excelColor(WHITE) } },
  };
  headers.forEach((_, columnIndex) => {
    const address = XLSX.utils.encode_cell({ r: 0, c: columnIndex });
    ws[address].s = headerStyle;
  });

  const lastCell = XLSX.utils.encode_cell({ r: accounts.length, c: headers.length - 1 });
  ws['!autofilter'] = { ref: `A1:${lastCell}` };

  const displayedRows = accounts.map(account => [
    account.email,
    formatDateTimeFR(account.createdAt),
    account.lastSignInAt ? formatDateTimeFR(account.lastSignInAt) : '',
    account.lastSeenAt ? formatDateTimeFR(account.lastSeenAt) : '',
  ]);
  ws['!cols'] = headers.map((header, columnIndex) => ({
    wch: Math.max(12, header.length, ...displayedRows.map(row => row[columnIndex].length)) + 2,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
  return wb;
}

/** Export déclenché directement par le bouton, pour conserver le téléchargement navigateur. */
export function exportUserAccounts(accounts: UserAccount[]): void {
  XLSX.writeFile(buildAccountsWorkbook(accounts), accountsExportFileName());
}
