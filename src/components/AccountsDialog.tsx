import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, FileSpreadsheet, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateFR, formatDateTimeFR } from '@/utils/dates';
import {
  ACCOUNT_COLUMNS, ACCOUNTS_LABELS, DEFAULT_ACCOUNT_SORT, fetchUserAccounts, nextAccountSort,
  sortUserAccounts, type AccountSortKey, type UserAccount,
} from '@/utils/userActivity';
import { exportUserAccounts } from '@/utils/accountsExport';

/** Tableau des comptes, ouvert uniquement par l'administrateur des sauvegardes (la base refuse les autres). */
export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [sort, setSort] = useState(DEFAULT_ACCOUNT_SORT);
  const sortedAccounts = useMemo(() => sortUserAccounts(accounts, sort), [accounts, sort]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetchUserAccounts()
      .then(rows => { if (active) setAccounts(rows); })
      .catch(() => { if (active) { setAccounts([]); toast.error(ACCOUNTS_LABELS.error); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open]);

  const handleExport = () => {
    try {
      exportUserAccounts(sortedAccounts);
      toast.success(ACCOUNTS_LABELS.exportSuccess);
    } catch {
      toast.error(ACCOUNTS_LABELS.exportError);
    }
  };

  const sortHeader = (key: AccountSortKey, label: string) => {
    const active = sort.key === key;
    const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <TableHead
        key={key}
        aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
        className="sticky top-0 z-10 h-10 bg-background p-0"
      >
        <button
          type="button"
          aria-label={`${ACCOUNTS_LABELS.sortBy} ${label}`}
          onClick={() => setSort(current => nextAccountSort(current, key))}
          className="flex h-10 w-full items-center gap-1.5 whitespace-nowrap px-3 text-left font-medium hover:text-foreground"
        >
          {label}
          <Icon className="h-3.5 w-3.5 shrink-0" />
        </button>
      </TableHead>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[95vw] max-w-[95vw] flex-col overflow-hidden sm:w-fit">
        <DialogHeader className="shrink-0">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-accent" />
              {ACCOUNTS_LABELS.title}{accounts.length > 0 ? ` (${accounts.length})` : ''}
            </DialogTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={loading || sortedAccounts.length === 0}
              className="shrink-0"
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {ACCOUNTS_LABELS.exportButton}
            </Button>
          </div>
          <DialogDescription>{ACCOUNTS_LABELS.description}</DialogDescription>
        </DialogHeader>
        {loading && accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ACCOUNTS_LABELS.loading}</p>
        ) : (
          <Table containerClassName="min-h-0 flex-1 overflow-auto" className="min-w-[620px]">
            <TableHeader className="bg-background">
              <TableRow className="hover:bg-transparent">
                {ACCOUNT_COLUMNS.map(column => sortHeader(column.key, column.label))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedAccounts.map(a => (
                <TableRow key={a.userId}>
                  <TableCell className="py-1.5 whitespace-nowrap font-medium">{a.email}</TableCell>
                  <TableCell className="py-1.5 whitespace-nowrap">{formatDateFR(a.createdAt)}</TableCell>
                  <TableCell className="py-1.5 whitespace-nowrap">
                    {a.lastSignInAt ? formatDateTimeFR(a.lastSignInAt) : ACCOUNTS_LABELS.never}
                  </TableCell>
                  <TableCell className="py-1.5 whitespace-nowrap">
                    {a.lastSeenAt ? formatDateTimeFR(a.lastSeenAt) : <span className="text-muted-foreground">{ACCOUNTS_LABELS.notRecorded}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  );
}
