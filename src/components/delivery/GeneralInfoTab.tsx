import { NO_VALUE } from '@/utils/constants';
import { SUPPLY_ONLY_LABEL, UNASSIGNED_CONDUCTOR, UNASSIGNED_POSEUR } from '@/utils/supplyOnly';
import { parseLocalDate, today as getToday } from '@/utils/dates';
import { useState, useMemo, useRef, useEffect } from 'react';
import { isoWeekMonday } from '@/utils/isoWeek';
import { useDelivery } from '@/context/DeliveryContext';
import { CONDUCTORS, SUBCONTRACTORS, BUSINESS_MANAGERS, DESIGN_MANAGERS, Team, ForecastedTransport, FORECAST_TRANSPORT_CATEGORIES, ForecastTransportCategory, FORECAST_PRODUCT_TYPES } from '@/types/delivery';
import { getProjectInfoDisplayCDT } from '@/utils/supplyOnly';
import { hasAddressChanged } from '@/utils/location';
import { DebouncedInput } from '@/components/ui/debounced-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Building2, User, Phone, MapPin, FileText, HardHat, Calendar, Users, Plus, Trash2, Pencil, Check, X, CalendarDays, Truck as TruckIcon } from 'lucide-react';
import ForecastWeeksStrip from '@/components/delivery/ForecastWeeksStrip';
import ForecastHistoryDialog from '@/components/delivery/ForecastHistoryDialog';
import LocationCard from '@/components/delivery/LocationCard';
import { ForecastSnapshotWeek } from '@/hooks/useForecastHistory';

export default function GeneralInfoTab() {
  const {
    projectInfo, setProjectInfo, projectId, teams, addTeam, updateTeam, deleteTeam,
    forecastWeeks, toggleForecastWeek, clearForecastWeeks,
    setForecastPeriod,
    setForecastedTransports, locate,
  } = useDelivery();
  // Dernière adresse demandée au service : la sauvegarde automatique et la perte de focus
  // passent par le même contrôle, donc une même adresse ne part jamais deux fois. Une position
  // ajustée à la main est conservée tant que l'adresse ne change pas.
  const lastLocatedAddress = useRef(projectInfo.siteAddress);
  useEffect(() => { lastLocatedAddress.current = projectInfo.siteAddress; }, [projectId, projectInfo.siteAddress]);
  const locateAddress = (address: string) => {
    if (!hasAddressChanged(lastLocatedAddress.current, address)) return;
    lastLocatedAddress.current = address;
    void locate({ action: 'address', projectId, address });
  };
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const update = (field: string, value: string | boolean | null) => {
    setProjectInfo({ ...projectInfo, [field]: value });
  };

  const handleAddTeam = () => {
    const nextOrder = teams.length > 0 ? Math.max(...teams.map(t => t.sortOrder)) + 1 : 0;
    const newTeam: Team = {
      id: crypto.randomUUID(),
      projectId: '',
      name: `Équipe ${teams.length + 1}`,
      sortOrder: nextOrder,
    };
    addTeam(newTeam);
  };

  const startEditing = (team: Team) => {
    setEditingTeamId(team.id);
    setEditingName(team.name);
  };

  const confirmEdit = () => {
    if (editingTeamId && editingName.trim()) {
      updateTeam(editingTeamId, { name: editingName.trim() });
    }
    setEditingTeamId(null);
    setEditingName('');
  };

  const cancelEdit = () => {
    setEditingTeamId(null);
    setEditingName('');
  };

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 items-start gap-6 xl:max-w-[84rem] xl:grid-cols-[minmax(0,48rem)_minmax(0,1fr)] [&>*]:min-w-0 xl:[&>*]:col-start-1">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-accent" />
            Informations du chantier
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="otp"><FileText className="inline h-4 w-4 mr-1" />N° OTP</Label>
            <DebouncedInput id="otp" value={projectInfo.otpNumber} onCommit={v => update('otpNumber', v)} placeholder="Ex: OTP-2025-001" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="site">Nom du chantier</Label>
            <DebouncedInput id="site" value={projectInfo.siteName} onCommit={v => update('siteName', v)} placeholder="Ex: Résidence Les Jardins" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client">Nom du client</Label>
            <DebouncedInput id="client" value={projectInfo.clientName} onCommit={v => update('clientName', v)} placeholder="Ex: Bouygues Immobilier" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="address"><MapPin className="inline h-4 w-4 mr-1" />Adresse du chantier</Label>
            <DebouncedInput
              id="address"
              value={projectInfo.siteAddress}
              onCommit={v => { update('siteAddress', v); locateAddress(v); }}
              onBlur={e => locateAddress(e.target.value)}
              placeholder="Ex: 12 rue de la Paix, 75001 Paris"
            />
          </div>
        </CardContent>
      </Card>

      {/* À côté des informations du chantier sur grand écran, juste dessous sinon */}
      <div className="xl:!col-start-2 xl:row-start-1 xl:row-span-6">
        <LocationCard />
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="flex items-center gap-2">
              <HardHat className="h-5 w-5 text-accent" />
              Équipe
            </CardTitle>
            <div className="flex flex-wrap gap-2 min-w-0">
            <div className="w-56 max-w-full">
              <Select
                value={projectInfo.businessManager ? projectInfo.businessManager : NO_VALUE}
                onValueChange={v => update('businessManager', v === NO_VALUE ? '' : v)}
              >
                <SelectTrigger className="h-9" aria-label="Chargé d'affaires">
                  <SelectValue placeholder="— Chargé d'affaires —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_VALUE}>— Chargé d'affaires —</SelectItem>
                  {BUSINESS_MANAGERS.map(m => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-56 max-w-full">
              <Select value={projectInfo.designManager || NO_VALUE} onValueChange={v => update('designManager', v === NO_VALUE ? null : v)}>
                <SelectTrigger className="h-9" aria-label="Chargé d'études">
                  <SelectValue placeholder="— Chargé d'études —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_VALUE}>— Chargé d'études —</SelectItem>
                  {DESIGN_MANAGERS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 flex items-center gap-2">
            <Checkbox
              id="supply-only"
              checked={!!projectInfo.supplyOnly}
              onCheckedChange={(v) => update('supplyOnly', !!v)}
            />
            <Label htmlFor="supply-only" className="cursor-pointer">{SUPPLY_ONLY_LABEL}</Label>
          </div>
          <div className="space-y-2">
            <Label>Conducteur de travaux RECTOR</Label>
            {projectInfo.supplyOnly ? (
              <Input value={getProjectInfoDisplayCDT(projectInfo)} disabled />
            ) : (
            <Select
              value={projectInfo.conductor ? projectInfo.conductor : NO_VALUE}
              onValueChange={v => update('conductor', v === NO_VALUE ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="Sélectionner un conducteur" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VALUE}>{UNASSIGNED_CONDUCTOR}</SelectItem>
                {CONDUCTORS.map(c => (
                  <SelectItem key={c.name} value={`${c.name} – ${c.phone}`}>
                    {c.name} – {c.phone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            )}
          </div>
          <div className="space-y-2">
            <Label>Sous-traitant poseur</Label>
            {projectInfo.supplyOnly ? (
              <Input value={SUPPLY_ONLY_LABEL} disabled />
            ) : (
            <Select
              value={projectInfo.subcontractor ? projectInfo.subcontractor : NO_VALUE}
              onValueChange={v => update('subcontractor', v === NO_VALUE ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="Sélectionner un sous-traitant" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VALUE}>{UNASSIGNED_POSEUR}</SelectItem>
                {SUBCONTRACTORS.map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            )}
          </div>
          {projectInfo.supplyOnly && (
            <p className="md:col-span-2 text-xs italic text-muted-foreground -mt-2">
              Chantier en fourniture seule — CDT et Poseur non applicables
            </p>
          )}
          <div className="space-y-2">
            <Label><User className="inline h-4 w-4 mr-1" />Nom du contact poseur</Label>
            <DebouncedInput value={projectInfo.contactName} onCommit={v => update('contactName', v)} placeholder="Ex: Jean Dupont" />
          </div>
          <div className="space-y-2">
            <Label><Phone className="inline h-4 w-4 mr-1" />Téléphone du contact</Label>
            <DebouncedInput value={projectInfo.contactPhone} onCommit={v => update('contactPhone', v)} placeholder="Ex: 06 12 34 56 78" />
          </div>
        </CardContent>
      </Card>

      {/* Teams management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-accent" />
            Équipes de pose
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Gérez les équipes de pose alimentées par les livraisons. Chaque équipe dispose de sa propre composition de camions et planning hebdomadaire.
          </p>
          <div className="space-y-2">
            {teams.map(team => (
              <div key={team.id} className="flex items-center gap-2 p-2 rounded-md border bg-muted/30">
                {editingTeamId === team.id ? (
                  <>
                    <Input
                      value={editingName}
                      onChange={e => setEditingName(e.target.value)}
                      className="h-8 text-sm flex-1"
                      autoFocus
                      onKeyDown={e => {
                        if (e.key === 'Enter') confirmEdit();
                        if (e.key === 'Escape') cancelEdit();
                      }}
                    />
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={confirmEdit}>
                      <Check className="h-4 w-4 text-accent" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={cancelEdit}>
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Users className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="text-sm font-medium flex-1">{team.name}</span>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => startEditing(team)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    {teams.length > 1 && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteTeam(team.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={handleAddTeam} className="w-full">
            <Plus className="h-4 w-4 mr-1" /> Ajouter une équipe
          </Button>
        </CardContent>
      </Card>

      <ForecastWeeksCard
        projectId={projectId}
        siteName={projectInfo.siteName}
        forecastWeeks={forecastWeeks}
        periodStart={projectInfo.forecastPeriodStart || null}
        periodEnd={projectInfo.forecastPeriodEnd || null}
        onSetPeriod={setForecastPeriod}
        onToggle={toggleForecastWeek}
        onClear={clearForecastWeeks}
      />

      <ForecastedTransportsCard
        transports={projectInfo.forecastedTransports || []}
        onChange={setForecastedTransports}
      />

      {/* Discreet Saturday toggle */}
      <div className="flex flex-col items-end gap-2 px-2">
        <div className="flex items-center gap-3">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Label htmlFor="show-sat" className="text-sm text-muted-foreground cursor-pointer">Afficher les samedis dans le calendrier</Label>
          <Switch
            id="show-sat"
            checked={projectInfo.showSaturdays || false}
            onCheckedChange={v => update('showSaturdays', v)}
          />
        </div>
        <div className="flex items-center gap-3">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Label htmlFor="show-sun" className="text-sm text-muted-foreground cursor-pointer">Afficher les dimanches dans le calendrier</Label>
          <Switch
            id="show-sun"
            checked={projectInfo.showSundays || false}
            onCheckedChange={v => update('showSundays', v)}
          />
        </div>
      </div>
    </div>
  );
}

// =================== Forecast Weeks Strip ===================

function ForecastWeeksCard({
  projectId, siteName, forecastWeeks, periodStart, periodEnd, onSetPeriod,
  onToggle, onClear,
}: {
  projectId: string;
  siteName: string;
  forecastWeeks: { year: number; weekNumber: number }[];
  periodStart: string | null;
  periodEnd: string | null;
  onSetPeriod: (start: string | null, end: string | null) => void;
  onToggle: (year: number, weekNumber: number) => void;
  onClear: () => void;
}) {
  const today = useMemo(() => getToday(), []);
  const defaultStart = useMemo(() => { const d = new Date(today); return d; }, [today]);
  const defaultEnd = useMemo(() => { const d = new Date(today); d.setMonth(d.getMonth() + 11); return d; }, [today]);
  const fromDate = useMemo(() => periodStart ? parseLocalDate(periodStart) : defaultStart, [periodStart, defaultStart]);
  const toDate = useMemo(() => periodEnd ? parseLocalDate(periodEnd) : defaultEnd, [periodEnd, defaultEnd]);

  const inRange = (year: number, week: number) => {
    // Use a quick check: build week start using ISO and check membership
    const simple = isoWeekMonday(year, week);
    return simple >= new Date(fromDate.getFullYear(), fromDate.getMonth(), 1)
      && simple <= new Date(toDate.getFullYear(), toDate.getMonth() + 1, 0);
  };
  const hiddenCount = forecastWeeks.filter(w => !inRange(w.year, w.weekNumber)).length;

  const currentWeeks = useMemo<ForecastSnapshotWeek[]>(
    () => forecastWeeks.map(w => ({ year: w.year, weekNumber: w.weekNumber })),
    [forecastWeeks]
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-accent" />
          Planning prévisionnel
        </CardTitle>
        <ForecastHistoryDialog
          projectId={projectId}
          currentWeeks={currentWeeks}
          siteLabel={siteName}
        />
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Cliquez sur les semaines d'intervention prévisionnelles.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <Label className="text-xs">Du</Label>
          <Input type="date" value={periodStart || ''} onChange={e => onSetPeriod(e.target.value || null, periodEnd)} className="h-8 w-[150px]" />
          <Label className="text-xs">Au</Label>
          <Input type="date" value={periodEnd || ''} onChange={e => onSetPeriod(periodStart, e.target.value || null)} className="h-8 w-[150px]" />
          <Button variant="ghost" size="sm" onClick={() => onSetPeriod(null, null)}>Période par défaut (12 mois)</Button>
          <Button variant="outline" size="sm" onClick={() => onClear()} className="ml-auto">
            Tout désélectionner
          </Button>
        </div>
        {hiddenCount > 0 && (
          <p className="text-[11px] text-muted-foreground italic">
            {hiddenCount} semaine{hiddenCount > 1 ? 's' : ''} cochée{hiddenCount > 1 ? 's' : ''} en dehors de la période affichée.
          </p>
        )}
        <div className="space-y-1">
          <ForecastWeeksStrip
            selected={forecastWeeks.map(w => `${w.year}-${w.weekNumber}`)}
            onToggle={(y, w) => onToggle(y, w)}
            fromDate={fromDate}
            toDate={toDate}
          />
          <p className="text-[11px] text-muted-foreground text-right">
            {forecastWeeks.length} semaine{forecastWeeks.length > 1 ? 's' : ''} sélectionnée{forecastWeeks.length > 1 ? 's' : ''}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// =================== Forecasted Transports ===================

function ForecastedTransportsCard({
  transports, onChange,
}: {
  transports: ForecastedTransport[];
  onChange: (t: ForecastedTransport[]) => void;
}) {
  const [draft, setDraft] = useState<ForecastedTransport[]>(transports);

  // Sync external -> draft when transports change
  useMemo(() => { setDraft(transports); }, [transports]);

  const update = (idx: number, patch: Partial<ForecastedTransport>) => {
    setDraft(prev => prev.map((t, i) => i === idx ? { ...t, ...patch } : t));
  };

  const commit = () => onChange(draft);

  const addRow = () => {
    const next = [...draft, { usine: '', productType: '', standard: 0, cat1: 0, cat2: 0, cat3: 0 }];
    setDraft(next);
    onChange(next);
  };

  const removeRow = (idx: number) => {
    const next = draft.filter((_, i) => i !== idx);
    setDraft(next);
    onChange(next);
  };

  const rowTotal = (t: ForecastedTransport) =>
    (t.standard || 0) + (t.cat1 || 0) + (t.cat2 || 0) + (t.cat3 || 0);

  const colTotals: Record<ForecastTransportCategory, number> = {
    standard: 0, cat1: 0, cat2: 0, cat3: 0,
  };
  draft.forEach(t => FORECAST_TRANSPORT_CATEGORIES.forEach(c => { colTotals[c.key] += (t as any)[c.key] || 0; }));
  const grandTotal = Object.values(colTotals).reduce((a, b) => a + b, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TruckIcon className="h-5 w-5 text-accent" />
          Transports prévisionnels
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Renseignez le nombre prévisionnel de camions par usine et par catégorie de transport.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse forecasted-transports-table">
            <colgroup>
              <col style={{ width: 80, minWidth: 80 }} />
              <col style={{ width: 200, minWidth: 200 }} />
              {FORECAST_TRANSPORT_CATEGORIES.map(c => (
                <col key={c.key} style={{ width: 70, minWidth: 70 }} />
              ))}
              <col style={{ width: 60, minWidth: 60 }} />
              <col style={{ width: 36, minWidth: 36 }} />
            </colgroup>
            <thead>
              <tr className="border-b">
                <th className="text-left p-2 font-medium">Usine</th>
                <th className="text-left p-2 font-medium">Type de produit</th>
                {FORECAST_TRANSPORT_CATEGORIES.map(c => (
                  <th key={c.key} className="p-2 text-center font-medium">{c.label}</th>
                ))}
                <th className="p-2 text-center font-medium">Total</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {draft.length === 0 && (
                <tr>
                  <td colSpan={FORECAST_TRANSPORT_CATEGORIES.length + 4} className="p-3 text-center text-muted-foreground italic">
                    Aucune usine renseignée
                  </td>
                </tr>
              )}
              {draft.map((t, idx) => (
                <tr key={idx} className="border-b last:border-0">
                  <td className="p-1 text-left">
                    <Input
                      value={t.usine}
                      onChange={e => update(idx, { usine: e.target.value })}
                      onBlur={commit}
                      placeholder="Ex : Usine Nord"
                      className="h-8 text-xs text-left"
                    />
                  </td>
                  <td className="p-1 text-left">
                    <Select
                      value={t.productType || NO_VALUE}
                      onValueChange={v => {
                        const val = v === NO_VALUE ? '' : v;
                        const next = draft.map((d, i) => i === idx ? { ...d, productType: val } : d);
                        setDraft(next);
                        onChange(next);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs w-full text-left justify-start"><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_VALUE}>— Non précisé —</SelectItem>
                        {FORECAST_PRODUCT_TYPES.map(p => (
                          <SelectItem key={p} value={p}>{p}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  {FORECAST_TRANSPORT_CATEGORIES.map(c => (
                    <td key={c.key} className="p-1 text-center">
                      <Input
                        type="number"
                        min={0}
                        value={(t as any)[c.key] ?? 0}
                        onChange={e => update(idx, { [c.key]: Math.max(0, Number(e.target.value) || 0) } as any)}
                        onBlur={commit}
                        className="h-8 w-16 text-center text-xs mx-auto"
                      />
                    </td>
                  ))}
                  <td className="p-1 text-center font-semibold">{rowTotal(t)}</td>
                  <td className="p-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeRow(idx)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
              {draft.length > 0 && (
                <tr className="font-bold bg-muted/40">
                  <td className="p-2" colSpan={2}>Total général</td>
                  {FORECAST_TRANSPORT_CATEGORIES.map(c => (
                    <td key={c.key} className="p-2 text-center">{colTotals[c.key]}</td>
                  ))}
                  <td className="p-2 text-center">{grandTotal}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Button variant="outline" size="sm" onClick={addRow}>
          <Plus className="h-4 w-4 mr-1" /> Ajouter une ligne
        </Button>
      </CardContent>
    </Card>
  );
}
