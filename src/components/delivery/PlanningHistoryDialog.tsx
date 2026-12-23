import { useState } from 'react';
import { ChevronDown, ChevronRight, History as HistoryIcon, ListFilter, RefreshCw, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounce } from '@/hooks/useDebounce';
import { usePlanningHistory, usePlanningHistoryDetails } from '@/hooks/usePlanningHistory';
import {
  EMPTY_HISTORY_FILTERS, HISTORY_ACTIONS, HISTORY_ACTION_LABELS, HistoryAction, HistoryEntry, HistoryFilters,
  formatHistoryHeader, formatHistoryLine, hasActiveHistoryFilters, historyUserName, isExpandable,
} from '@/utils/planningHistory';

interface PlanningHistoryDialogProps {
  projectId: string;
  siteLabel?: string;
}

/** Filtre à cases à cocher, même présentation que les filtres du calendrier. */
function MultiFilter<T extends string>({ label, icon, options, selected, getLabel, onChange }: {
  label: string;
  icon: React.ReactNode;
  options: T[];
  selected: T[];
  getLabel: (value: T) => string;
  onChange: (next: T[]) => void;
}) {
  const toggle = (value: T) => onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={selected.length > 0 ? 'default' : 'outline'} size="sm">
          {icon} {selected.length > 0 ? `${label} (${selected.length})` : label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 max-h-80 overflow-auto p-2" align="start">
        <div className="space-y-1">
          {options.length === 0 && <p className="text-xs text-muted-foreground px-1">Aucune valeur</p>}
          {options.map(option => (
            <label key={option} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5">
              <Checkbox checked={selected.includes(option)} onCheckedChange={() => toggle(option)} />
              <span className="text-xs">{getLabel(option)}</span>
            </label>
          ))}
        </div>
        {selected.length > 0 && (
          <Button variant="default" size="sm" className="w-full text-xs h-6 mt-2" onClick={() => onChange([])}>
            <X className="h-3 w-3 mr-1" /> Réinitialiser
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

function EntryText({ entry }: { entry: HistoryEntry }) {
  return (
    <>
      <div className="text-xs text-muted-foreground tabular-nums">{formatHistoryHeader(entry)}</div>
      <div className="text-sm">{formatHistoryLine(entry)}</div>
    </>
  );
}

/** Synthèse d'une opération de masse : son détail n'est lu qu'au premier dépliage. */
function BulkEntry({ entry, projectId }: { entry: HistoryEntry; projectId: string }) {
  const [open, setOpen] = useState(false);
  const details = usePlanningHistoryDetails(projectId, entry.batchId, open);
  return (
    <div className="py-2">
      <div className="text-xs text-muted-foreground tabular-nums">{formatHistoryHeader(entry)}</div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        title={open ? 'Replier le détail' : 'Déplier pour le détail'}
        className="flex items-center gap-1 text-sm font-medium text-left hover:text-accent"
      >
        {open ? <ChevronDown className="h-4 w-4 flex-shrink-0" /> : <ChevronRight className="h-4 w-4 flex-shrink-0" />}
        {formatHistoryLine(entry)}
      </button>
      {open && (
        <div className="ml-5 mt-1 border-l pl-3 space-y-0.5 text-xs">
          {details.isLoading && <p className="text-muted-foreground">Chargement du détail…</p>}
          {details.isError && <p className="text-destructive">Le détail n'a pas pu être chargé.</p>}
          {details.data?.length === 0 && <p className="text-muted-foreground">Aucun détail enregistré.</p>}
          {details.data?.map(detail => <div key={detail.id}>{formatHistoryLine(detail)}</div>)}
        </div>
      )}
    </div>
  );
}

export default function PlanningHistoryDialog({ projectId, siteLabel }: PlanningHistoryDialogProps) {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS);
  // Les champs de saisie ne lancent une lecture qu'une fois la frappe terminée.
  const appliedFilters = useDebounce(filters, 300);
  const { pages, users, refresh } = usePlanningHistory(projectId, appliedFilters, open);
  const entries = pages.data?.pages.flat() ?? [];
  const set = (patch: Partial<HistoryFilters>) => setFilters(prev => ({ ...prev, ...patch }));

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <HistoryIcon className="h-4 w-4 mr-1" /> Historique
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-fit max-w-[95vw]">
          <DialogHeader>
            <DialogTitle>Historique des modifications{siteLabel ? ` — ${siteLabel}` : ''}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Du</span>
            <Input type="date" aria-label="Début de période" value={filters.from} onChange={e => set({ from: e.target.value })} className="h-8 w-36 text-sm" />
            <span className="text-xs text-muted-foreground">au</span>
            <Input type="date" aria-label="Fin de période" value={filters.to} onChange={e => set({ to: e.target.value })} className="h-8 w-36 text-sm" />
            <MultiFilter
              label="Utilisateur" icon={<User className="h-4 w-4 mr-1" />}
              options={users} selected={filters.users} getLabel={historyUserName}
              onChange={next => set({ users: next })}
            />
            <MultiFilter<HistoryAction>
              label="Type" icon={<ListFilter className="h-4 w-4 mr-1" />}
              options={HISTORY_ACTIONS} selected={filters.actions} getLabel={a => HISTORY_ACTION_LABELS[a]}
              onChange={next => set({ actions: next })}
            />
            <Input aria-label="Numéro de camion" placeholder="N° camion" value={filters.truckNumber} onChange={e => set({ truckNumber: e.target.value })} className="h-8 w-28 text-sm" />
            <Input aria-label="Repère" placeholder="Repère" value={filters.repere} onChange={e => set({ repere: e.target.value })} className="h-8 w-28 text-sm" />
            {hasActiveHistoryFilters(filters) && (
              <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_HISTORY_FILTERS)}>
                <X className="h-4 w-4 mr-1" /> Réinitialiser
              </Button>
            )}
            <Button variant="outline" size="sm" className="ml-auto" onClick={() => refresh()} disabled={pages.isFetching}>
              <RefreshCw className={`h-4 w-4 mr-1 ${pages.isFetching ? 'animate-spin' : ''}`} /> Actualiser
            </Button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto pr-2 min-w-[560px] divide-y">
            {pages.isLoading && <p className="text-sm text-muted-foreground py-4">Chargement de l'historique…</p>}
            {pages.isError && <p className="text-sm text-destructive py-4">L'historique n'a pas pu être chargé.</p>}
            {pages.isSuccess && entries.length === 0 && (
              <p className="text-sm text-muted-foreground py-4">
                {hasActiveHistoryFilters(appliedFilters) ? 'Aucune modification ne correspond à ces filtres.' : 'Aucune modification enregistrée pour ce chantier.'}
              </p>
            )}
            {entries.map(entry => isExpandable(entry)
              ? <BulkEntry key={entry.id} entry={entry} projectId={projectId} />
              : <div key={entry.id} className="py-2"><EntryText entry={entry} /></div>)}
            {pages.hasNextPage && (
              <div className="py-3 text-center">
                <Button variant="outline" size="sm" onClick={() => pages.fetchNextPage()} disabled={pages.isFetchingNextPage}>
                  {pages.isFetchingNextPage ? 'Chargement…' : 'Afficher plus'}
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
