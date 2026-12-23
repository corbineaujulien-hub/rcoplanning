import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateFR, formatDateTimeFR } from '@/utils/dates';
import { ACCOUNTS_LABELS, fetchUserAccounts, type UserAccount } from '@/utils/userActivity';

/** Tableau des comptes, ouvert uniquement par l'administrateur des sauvegardes (la base refuse les autres). */
export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-fit max-w-[95vw]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-accent" />
            {ACCOUNTS_LABELS.title}{accounts.length > 0 ? ` (${accounts.length})` : ''}
          </DialogTitle>
          <DialogDescription>{ACCOUNTS_LABELS.description}</DialogDescription>
        </DialogHeader>
        {loading && accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ACCOUNTS_LABELS.loading}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{ACCOUNTS_LABELS.email}</TableHead>
                <TableHead>{ACCOUNTS_LABELS.createdAt}</TableHead>
                <TableHead>{ACCOUNTS_LABELS.lastSignIn}</TableHead>
                <TableHead>{ACCOUNTS_LABELS.lastSeen}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map(a => (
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
