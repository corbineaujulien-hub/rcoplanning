import { parseLocalDate, formatDateFR, formatDayMonthFR } from '@/utils/dates';
import { FILE_SUFFIXES, fileSuffix } from '@/utils/fileNames';
import { useState, useMemo, useEffect } from 'react';
import { getISOWeekAndYear, isoWeekMonday } from '@/utils/isoWeek';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Factory, Truck as TruckIcon, Users } from 'lucide-react';
import { format, startOfISOWeek, endOfISOWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { Truck, BeamElement, Team } from '@/types/delivery';

interface WeekTab { weekNumber: number; year: number; }

interface ExportResult {
  selectedWeeks: WeekTab[];
  filteredTrucks: Truck[];
  filenameSuffix: string;
  teamLabel?: string;
}

interface ExportWeeksModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weeklyTabs: WeekTab[];
  trucks: Truck[];
  getTruckElements: (id: string) => BeamElement[];
  onExport: (result: ExportResult) => void | Promise<void>;
  title: string;
  teams?: Team[];
}

const NO_TRANSPORTER = '__none__';
const NO_TEAM = '__none__';

export default function ExportWeeksModal({ open, onOpenChange, weeklyTabs, trucks, getTruckElements, onExport, title, teams = [] }: ExportWeeksModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [factorySet, setFactorySet] = useState<Set<string>>(new Set());
  const [transporterSet, setTransporterSet] = useState<Set<string>>(new Set());
  const [teamSet, setTeamSet] = useState<Set<string>>(new Set());
  const [exportMode, setExportMode] = useState<'single' | 'perTeam'>('single');

  const showTeamFilter = teams.length > 1;

  const availableWeeks = useMemo(() => {
    const weeks = weeklyTabs.filter(w =>
      trucks.some(t => {
        const d = parseLocalDate(t.date);
        return getISOWeekAndYear(d).week === w.weekNumber && getISOWeekAndYear(d).year === w.year;
      })
    ).map(w => {
      const firstTruck = trucks.find(t => {
        const d = parseLocalDate(t.date);
        return getISOWeekAndYear(d).week === w.weekNumber && getISOWeekAndYear(d).year === w.year;
      });
      const refDate = firstTruck ? parseLocalDate(firstTruck.date) : isoWeekMonday(w.year, w.weekNumber);
      const weekStart = startOfISOWeek(refDate);
      const weekEnd = endOfISOWeek(refDate);
      return {
        ...w,
        key: `${w.year}-${w.weekNumber}`,
        label: `Semaine ${w.weekNumber} — du ${formatDayMonthFR(weekStart)} au ${formatDateFR(weekEnd)}`,
      };
    });
    // Sort descending: most recent first
    weeks.sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.weekNumber - a.weekNumber;
    });
    return weeks;
  }, [weeklyTabs, trucks]);

  const handleOpenChange = (o: boolean) => {
    if (o) {
      const now = new Date();
      const currentYear = getISOWeekAndYear(now).year;
      const currentWeekNumber = getISOWeekAndYear(now).week;
      setSelected(new Set(
        availableWeeks
          .filter(w => {
            if (w.year > currentYear) return true;
            if (w.year < currentYear) return false;
            return w.weekNumber >= currentWeekNumber;
          })
          .map(w => w.key)
      ));
    }
    onOpenChange(o);
  };

  // When the modal opens, select current + future weeks by default.
  useEffect(() => {
    if (open) {
      const now = new Date();
      const currentYear = getISOWeekAndYear(now).year;
      const currentWeekNumber = getISOWeekAndYear(now).week;
      const defaultSelected = availableWeeks
        .filter(w => {
          if (w.year > currentYear) return true;
          if (w.year < currentYear) return false;
          return w.weekNumber >= currentWeekNumber;
        })
        .map(w => w.key);
      setSelected(new Set(defaultSelected));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, availableWeeks.length]);

  // Trucks across ALL available weeks (used to populate filter options).
  const weekTrucks = useMemo(() => {
    const availableKeys = new Set(availableWeeks.map(w => w.key));
    return trucks.filter(t => {
      const d = parseLocalDate(t.date);
      return availableKeys.has(`${getISOWeekAndYear(d).year}-${getISOWeekAndYear(d).week}`);
    });
  }, [trucks, availableWeeks]);

  // Decorate trucks with their factories + transporter key
  const decorated = useMemo(() => weekTrucks.map(t => ({
    truck: t,
    factories: Array.from(new Set(getTruckElements(t.id).map(e => e.factory).filter(Boolean))),
    transporterKey: (t.transporter && t.transporter.trim()) ? t.transporter.trim() : NO_TRANSPORTER,
    teamKey: t.teamId ?? NO_TEAM,
  })), [weekTrucks, getTruckElements]);

  const allFactories = useMemo(() => {
    const s = new Set<string>();
    decorated.forEach(d => d.factories.forEach(f => s.add(f)));
    return Array.from(s).sort();
  }, [decorated]);

  const allTransporters = useMemo(() => {
    const s = new Set<string>();
    decorated.forEach(d => s.add(d.transporterKey));
    return Array.from(s).sort((a, b) => {
      if (a === NO_TRANSPORTER) return 1;
      if (b === NO_TRANSPORTER) return -1;
      return a.localeCompare(b);
    });
  }, [decorated]);

  // Team keys present in the trucks pool. Preserve team order from `teams` prop, append "Sans équipe" last.
  const allTeams = useMemo(() => {
    const present = new Set(decorated.map(d => d.teamKey));
    const ordered: string[] = [];
    teams.forEach(tm => { if (present.has(tm.id)) ordered.push(tm.id); });
    if (present.has(NO_TEAM)) ordered.push(NO_TEAM);
    return ordered;
  }, [decorated, teams]);

  const teamNameOf = (key: string) => key === NO_TEAM ? 'Sans équipe' : (teams.find(t => t.id === key)?.name ?? key);

  // Reset filters to "all" when the available pool changes (or modal opens).
  useEffect(() => {
    setFactorySet(new Set(allFactories));
    setTransporterSet(new Set(allTransporters));
    setTeamSet(new Set(allTeams));
    setExportMode('single');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, allFactories.join('|'), allTransporters.join('|'), allTeams.join('|')]);

  // Display lists with cumulative AND logic (factory ↔ transporter ↔ team)
  const displayFactories = useMemo(() => {
    return allFactories.filter(f =>
      decorated.some(d => d.factories.includes(f) && transporterSet.has(d.transporterKey) && (!showTeamFilter || teamSet.has(d.teamKey)))
    );
  }, [allFactories, decorated, transporterSet, teamSet, showTeamFilter]);

  const displayTransporters = useMemo(() => {
    return allTransporters.filter(tk =>
      decorated.some(d => d.transporterKey === tk && d.factories.some(f => factorySet.has(f)) && (!showTeamFilter || teamSet.has(d.teamKey)))
    );
  }, [allTransporters, decorated, factorySet, teamSet, showTeamFilter]);

  const displayTeams = useMemo(() => {
    return allTeams.filter(tk =>
      decorated.some(d => d.teamKey === tk && d.factories.some(f => factorySet.has(f)) && transporterSet.has(d.transporterKey))
    );
  }, [allTeams, decorated, factorySet, transporterSet]);

  const toggleWeek = (key: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  const selectAllWeeks = () => setSelected(new Set(availableWeeks.map(w => w.key)));
  const deselectAllWeeks = () => setSelected(new Set());

  const toggleSetVal = (set: Set<string>, setter: (s: Set<string>) => void, val: string) => {
    const next = new Set(set);
    if (next.has(val)) next.delete(val); else next.add(val);
    setter(next);
  };

  const resetFilters = () => {
    setFactorySet(new Set(allFactories));
    setTransporterSet(new Set(allTransporters));
    setTeamSet(new Set(allTeams));
    setExportMode('single');
  };

  const handleExport = async () => {
    const selectedWeeks = availableWeeks.filter(w => selected.has(w.key)).map(({ weekNumber, year }) => ({ weekNumber, year }));

    const selectedKeys = new Set(selectedWeeks.map(w => `${w.year}-${w.weekNumber}`));
    const baseFiltered = decorated
      .filter(d => {
        const dt = parseLocalDate(d.truck.date);
        const key = `${getISOWeekAndYear(dt).year}-${getISOWeekAndYear(dt).week}`;
        return selectedKeys.has(key)
          && d.factories.some(f => factorySet.has(f))
          && transporterSet.has(d.transporterKey)
          && (!showTeamFilter || teamSet.has(d.teamKey));
      });

    const suffixParts: string[] = [];
    const partialFactory = factorySet.size < allFactories.length;
    if (partialFactory) {
      const arr = Array.from(factorySet);
      suffixParts.push(arr.length === 1 ? arr[0] : FILE_SUFFIXES.multiUsines);
    }
    const partialTransporter = transporterSet.size < allTransporters.length;
    if (partialTransporter) {
      const arr = Array.from(transporterSet);
      if (arr.length === 1) {
        suffixParts.push(arr[0] === NO_TRANSPORTER ? FILE_SUFFIXES.sansTransporteur : arr[0]);
      } else {
        suffixParts.push(FILE_SUFFIXES.multiTransporteurs);
      }
    }

    const baseSuffix = fileSuffix(suffixParts);

    if (showTeamFilter && exportMode === 'perTeam' && teamSet.size >= 2) {
      // One file per team — sequential downloads.
      const teamsToExport = Array.from(teamSet).filter(tk => baseFiltered.some(d => d.teamKey === tk));
      for (const tk of teamsToExport) {
        const filtered = baseFiltered.filter(d => d.teamKey === tk).map(d => d.truck);
        const label = teamNameOf(tk);
        await onExport({ selectedWeeks, filteredTrucks: filtered, filenameSuffix: baseSuffix, teamLabel: label });
      }
    } else {
      let teamLabel: string | undefined;
      if (showTeamFilter) {
        if (teamSet.size === 1) {
          teamLabel = teamNameOf(Array.from(teamSet)[0]);
        } else if (teamSet.size < allTeams.length) {
          teamLabel = 'Multi-équipes';
        }
        // teamSet.size === allTeams.length → no team label (export complet)
      }
      await onExport({ selectedWeeks, filteredTrucks: baseFiltered.map(d => d.truck), filenameSuffix: baseSuffix, teamLabel });
    }
    onOpenChange(false);
  };

  const factoryActive = factorySet.size !== allFactories.length;
  const transporterActive = transporterSet.size !== allTransporters.length;
  const teamActive = showTeamFilter && teamSet.size !== allTeams.length;
  const showModeChoice = showTeamFilter && teamSet.size >= 2;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[460px] max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" className="text-xs h-7" onClick={selectAllWeeks}>Tout sélectionner</Button>
          <Button variant="outline" size="sm" className="text-xs h-7" onClick={deselectAllWeeks}>Tout désélectionner</Button>
        </div>

        <div className="flex-1 min-h-[80px] max-h-[250px] overflow-y-auto border rounded-md p-2 space-y-2">
          {availableWeeks.map((w, i) => {
            const now = new Date();
            const currentYear = getISOWeekAndYear(now).year;
            const currentWeekNumber = getISOWeekAndYear(now).week;
            const isPast = w.year < currentYear || (w.year === currentYear && w.weekNumber < currentWeekNumber);
            const next = availableWeeks[i + 1];
            const nextIsPast = next && (next.year < currentYear || (next.year === currentYear && next.weekNumber < currentWeekNumber));
            const showSeparator = !isPast && nextIsPast;
            return (
              <div key={w.key}>
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <Checkbox checked={selected.has(w.key)} onCheckedChange={() => toggleWeek(w.key)} />
                  {w.label}
                </label>
                {showSeparator && (
                  <>
                    <div className="my-1 border-t border-[#d1d5db]" />
                    <p className="text-[10px] italic text-gray-400">Semaines passées</p>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground shrink-0">
          {selected.size} semaine{selected.size > 1 ? 's' : ''} sélectionnée{selected.size > 1 ? 's' : ''}
        </p>

        <Separator className="shrink-0" />

        <div className="shrink-0">
          <p className="text-sm font-semibold mb-2">Filtres</p>
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant={factoryActive ? 'default' : 'outline'} size="sm">
                    <Factory className="h-4 w-4 mr-1" />
                    {factoryActive ? `Usine (${factorySet.size})` : 'Usine'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 max-h-80 overflow-auto p-2" align="start">
                  <div className="space-y-1">
                    {displayFactories.length === 0 && (
                      <span className="text-xs text-muted-foreground italic">Aucune usine</span>
                    )}
                    {displayFactories.map(f => (
                      <label key={f} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5">
                        <Checkbox checked={factorySet.has(f)} onCheckedChange={() => toggleSetVal(factorySet, setFactorySet, f)} />
                        <span className="text-xs">{f}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              <Popover>
                <PopoverTrigger asChild>
                  <Button variant={transporterActive ? 'default' : 'outline'} size="sm">
                    <TruckIcon className="h-4 w-4 mr-1" />
                    {transporterActive ? `Transporteur (${transporterSet.size})` : 'Transporteur'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 max-h-64 overflow-auto p-2" align="start">
                  <div className="space-y-1">
                    {displayTransporters.length === 0 && (
                      <span className="text-xs text-muted-foreground italic">Aucun transporteur</span>
                    )}
                    {displayTransporters.map(t => (
                      <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5">
                        <Checkbox checked={transporterSet.has(t)} onCheckedChange={() => toggleSetVal(transporterSet, setTransporterSet, t)} />
                        {t === NO_TRANSPORTER
                          ? <span className="text-xs italic text-muted-foreground">Sans transporteur</span>
                          : <span className="text-xs font-medium text-orange-500">{t}</span>}
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>

              {showTeamFilter && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant={teamActive ? 'default' : 'outline'} size="sm">
                      <Users className="h-4 w-4 mr-1" />
                      {teamActive ? `Équipe (${teamSet.size})` : 'Équipe'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-56 max-h-64 overflow-auto p-2" align="start">
                    <div className="space-y-1">
                      {displayTeams.length === 0 && (
                        <span className="text-xs text-muted-foreground italic">Aucune équipe</span>
                      )}
                      {displayTeams.map(tk => (
                        <label key={tk} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 rounded px-1 py-0.5">
                          <Checkbox checked={teamSet.has(tk)} onCheckedChange={() => toggleSetVal(teamSet, setTeamSet, tk)} />
                          {tk === NO_TEAM
                            ? <span className="text-xs italic text-muted-foreground">Sans équipe</span>
                            : <span className="text-xs">{teamNameOf(tk)}</span>}
                        </label>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-muted-foreground underline hover:text-foreground"
            >
              Réinitialiser les filtres
            </button>

            {showModeChoice && (
              <div className="mt-3 pt-3 border-t">
                <p className="text-xs font-semibold mb-2">Mode d'export</p>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="exportMode"
                      checked={exportMode === 'single'}
                      onChange={() => setExportMode('single')}
                    />
                    <span className="text-xs">Un fichier unique (toutes les équipes regroupées)</span>
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="exportMode"
                      checked={exportMode === 'perTeam'}
                      onChange={() => setExportMode('perTeam')}
                    />
                    <span className="text-xs">Un fichier par équipe (fichiers séparés)</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button disabled={selected.size === 0} onClick={handleExport}>Exporter</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
