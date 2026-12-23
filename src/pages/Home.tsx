import { today as getToday } from '@/utils/dates';
import { planningPctFromWeights, getProjectStartInfo } from '@/utils/projectMetrics';
import { UNASSIGNED_CONDUCTOR, UNASSIGNED_POSEUR } from '@/utils/supplyOnly';
import { formatDateFR, formatDateTimeFR } from '@/utils/dates';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

import { Truck, Plus, Search, FolderOpen, Trash2, Archive, ArchiveRestore, User, Users, Calendar, LogOut, BarChart3, ClipboardCheck, Package, Upload, HardDriveDownload } from 'lucide-react';
import { toast } from 'sonner';
import { BackupsDialog } from '@/components/BackupsDialog';
import { AccountsDialog } from '@/components/AccountsDialog';
import { ACCOUNTS_LABELS } from '@/utils/userActivity';
import { exportProjectArchiveZip, readArchiveFile, importProjectBundle, summarizeBundle, ProjectBundle, readGlobalBackupFile, importGlobalBackup, GlobalBackupFile } from '@/utils/projectArchive';

import { useProjectsPresence } from '@/hooks/useProjectsPresence';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import { getDisplayCDT, getDisplayPoseur, SUPPLY_ONLY_LABEL, formatCDTLabel } from '@/utils/supplyOnly';
import { calculateAdvScore, getScoreColorClass, AdvStatus, AdvCautionCustom, AdvDemarcheKey } from '@/utils/adv';
import { fetchAllRows, fetchAllRpcRows } from '@/utils/fetchAll';
import { fetchProjectTokens } from '@/utils/accessLinks';
import { NO_VALUE } from '@/utils/constants';
import { fetchIsBackupAdmin } from '@/utils/backups';

interface ProjectRow {
  id: string;
  site_name: string | null;
  client_name: string | null;
  conductor: string | null;
  design_manager: string | null;
  subcontractor: string | null;
  otp_number: string | null;
  created_at: string | null;
  archived: boolean;
  database_complete: boolean;
  supply_only: boolean;
}

/** Colonnes d'un dossier ADV utiles au score affiché sur l'accueil. */
type AdvScoreRow = Pick<AdvStatus, 'project_id' | AdvDemarcheKey>;
type AdvCautionRow = Pick<AdvCautionCustom, 'project_id' | 'statut'>;

interface ProgressRow {
  project_id: string;
  total_weight: number | string | null;
  loaded_weight: number | string | null;
  delivered_weight: number | string | null;
  first_truck_date: string | null;
}


export default function Home() {
  const navigate = useNavigate();
  const { signOut, user } = useAuth();
  const [canManageBackups, setCanManageBackups] = useState(false);
  useEffect(() => {
    let active = true;
    setCanManageBackups(false);
    if (user?.id) fetchIsBackupAdmin().then(ok => { if (active) setCanManageBackups(ok); });
    return () => { active = false; };
  }, [user?.id]);
  const [creating, setCreating] = useState(false);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tokenByProject, setTokenByProject] = useState<Map<string, string>>(new Map());
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [searchName, setSearchName] = useState('');
  const [filterConductor, setFilterConductor] = useState('all');
  const [filterSubcontractor, setFilterSubcontractor] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [filterBdd, setFilterBdd] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [advStatuses, setAdvStatuses] = useState<AdvScoreRow[]>([]);
  const [advCautions, setAdvCautions] = useState<AdvCautionRow[]>([]);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importBundle, setImportBundle] = useState<ProjectBundle | null>(null);
  const [importOtp, setImportOtp] = useState('');
  const [importing, setImporting] = useState(false);
  const [globalBackup, setGlobalBackup] = useState<GlobalBackupFile | null>(null);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0, current: '' });



  const fetchProjects = async () => {
    setLoading(true);
    // Les agrégats d'avancement sont calculés côté base (fonction project_progress_summary)
    // pour éviter de télécharger tous les camions et tous les produits.
    // Toutes les lectures passent par la lecture paginée commune ; seules les colonnes utiles sont lues.
    try {
      const [pData, tokens, progress, adv, cautions] = await Promise.all([
        fetchAllRows<ProjectRow>('projects', 'id, site_name, client_name, conductor, design_manager, subcontractor, otp_number, created_at, archived, database_complete, supply_only', { orderBy: [{ column: 'created_at', ascending: false }] }),
        fetchProjectTokens(),
        fetchAllRpcRows<ProgressRow>('project_progress_summary', 'project_id'),
        fetchAllRows<AdvScoreRow>('adv_status', 'project_id, compte_client, garantie_sfac, contrat_client, caution_rg, contrat_st, garantie_paiement_st, dast'),
        fetchAllRows<AdvCautionRow>('adv_cautions_custom', 'project_id, statut'),
      ]);
      setProjects(pData);
      setTokenByProject(tokens);
      setProgressRows(progress);
      setAdvStatuses(adv);
      setAdvCautions(cautions);
    } catch (err: any) {
      toast.error('Erreur de chargement : ' + err.message);
    }
    setLoading(false);
  };


  useEffect(() => { fetchProjects(); }, []);

  // Helper: get projects filtered by all filters EXCEPT the excluded one
  const getProjectsExcludingFilter = useCallback((exclude: 'conductor' | 'subcontractor' | 'search' | 'bdd') => {
    return projects.filter(p => {
      if (showArchived !== (p.archived ?? false)) return false;
      if (exclude !== 'search') {
        const searchLower = searchName.toLowerCase();
        if (searchName && !(p.site_name || '').toLowerCase().includes(searchLower) && !(p.otp_number || '').toLowerCase().includes(searchLower) && !(p.client_name || '').toLowerCase().includes(searchLower)) return false;
      }
      if (exclude !== 'conductor' && filterConductor !== 'all') {
        if (filterConductor === NO_VALUE) {
          if (p.supply_only) return false;
          const c = formatCDTLabel(p.conductor);
          if (c && c !== UNASSIGNED_CONDUCTOR) return false;
        } else if (formatCDTLabel(p.conductor) !== filterConductor) return false;
      }
      if (exclude !== 'subcontractor' && filterSubcontractor !== 'all') {
        if (filterSubcontractor === SUPPLY_ONLY_LABEL) {
          if (!p.supply_only) return false;
        } else if (filterSubcontractor === NO_VALUE) {
          if (p.subcontractor && p.subcontractor !== UNASSIGNED_POSEUR) return false;
          if (p.supply_only) return false;
        } else if (p.subcontractor !== filterSubcontractor) return false;
      }
      if (exclude !== 'bdd') {
        if (filterBdd === 'complete' && !p.database_complete) return false;
        if (filterBdd === 'incomplete' && p.database_complete) return false;
      }
      return true;
    });
  }, [projects, searchName, filterConductor, filterSubcontractor, filterBdd, showArchived]);

  const conductors = useMemo(() => {
    const set = new Set<string>();
    getProjectsExcludingFilter('conductor').forEach(p => {
      const label = formatCDTLabel(p.conductor);
      if (label && label !== UNASSIGNED_CONDUCTOR) set.add(label);
    });
    return Array.from(set).sort();
  }, [getProjectsExcludingFilter]);

  const subcontractors = useMemo(() => {
    const set = new Set<string>();
    let hasSupplyOnly = false;
    getProjectsExcludingFilter('subcontractor').forEach(p => {
      if (p.supply_only) { hasSupplyOnly = true; return; }
      if (p.subcontractor) set.add(p.subcontractor);
    });
    const arr = Array.from(set).sort();
    if (hasSupplyOnly) arr.push(SUPPLY_ONLY_LABEL);
    return arr;
  }, [getProjectsExcludingFilter]);

  // Agrégats d'avancement renvoyés par la base (une seule requête)
  const firstTruckDateMap = useMemo(() => {
    const map = new Map<string, string>();
    progressRows.forEach(r => { if (r.first_truck_date) map.set(r.project_id, r.first_truck_date); });
    return map;
  }, [progressRows]);

  const totalWeightMap = useMemo(() => {
    const map = new Map<string, number>();
    progressRows.forEach(r => map.set(r.project_id, Number(r.total_weight) || 0));
    return map;
  }, [progressRows]);

  const projectLoadedWeight = useMemo(() => {
    const map = new Map<string, number>();
    progressRows.forEach(r => map.set(r.project_id, Number(r.loaded_weight) || 0));
    return map;
  }, [progressRows]);

  const projectDeliveredWeight = useMemo(() => {
    const map = new Map<string, number>();
    progressRows.forEach(r => map.set(r.project_id, Number(r.delivered_weight) || 0));
    return map;
  }, [progressRows]);


  const filteredProjects = useMemo(() => {
    return projects
      .filter(p => {
        if (showArchived !== (p.archived ?? false)) return false;
        const searchLower = searchName.toLowerCase();
        const matchesName = !searchName || (p.site_name || '').toLowerCase().includes(searchLower) || (p.otp_number || '').toLowerCase().includes(searchLower) || (p.client_name || '').toLowerCase().includes(searchLower);
        let matchesConductor = true;
        if (filterConductor !== 'all') {
          const c = formatCDTLabel(p.conductor);
        if (filterConductor === NO_VALUE) matchesConductor = !p.supply_only && (!c || c === UNASSIGNED_CONDUCTOR);
          else matchesConductor = c === filterConductor;
        }
        let matchesSubcontractor = true;
        if (filterSubcontractor !== 'all') {
          if (filterSubcontractor === SUPPLY_ONLY_LABEL) matchesSubcontractor = !!p.supply_only;
          else if (filterSubcontractor === NO_VALUE) matchesSubcontractor = (!p.subcontractor || p.subcontractor === UNASSIGNED_POSEUR) && !p.supply_only;
          else matchesSubcontractor = !p.supply_only && p.subcontractor === filterSubcontractor;
        }
        const matchesBdd = filterBdd === 'all' || (filterBdd === 'complete' ? p.database_complete : !p.database_complete);
        return matchesName && matchesConductor && matchesSubcontractor && matchesBdd;
      })
      .sort((a, b) => {
        const dateA = firstTruckDateMap.get(a.id);
        const dateB = firstTruckDateMap.get(b.id);
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateA.localeCompare(dateB);
      });
  }, [projects, searchName, filterConductor, filterSubcontractor, filterBdd, showArchived, firstTruckDateMap]);

  const getProjectToken = (projectId: string) => {
    return tokenByProject.get(projectId) || null;
  };

  const handleCreate = async () => {
    setCreating(true);
    try {
      const { data, error } = await supabase.rpc('create_project');
      if (error) throw error;
      const result = data as { project_id: string; token: string };
      navigate(`/p/${result.token}`);
    } catch (err: any) {
      toast.error('Erreur lors de la création : ' + err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    try {
      const { error } = await supabase.rpc('delete_project_by_id', { p_project_id: projectId });
      if (error) throw error;
      toast.success('Chantier supprimé');
      fetchProjects();
    } catch (err: any) {
      toast.error('Erreur : ' + err.message);
    }
  };

  const handleArchive = async (projectId: string, archive: boolean) => {
    try {
      const { error } = await supabase.from('projects').update({ archived: archive } as any).eq('id', projectId);
      if (error) throw error;
      toast.success(archive ? 'Chantier archivé' : 'Chantier désarchivé');
      fetchProjects();
    } catch (err: any) {
      toast.error('Erreur : ' + err.message);
    }
  };

  const handleExternalArchive = async (projectId: string) => {
    setArchivingId(projectId);
    const t = toast.loading('Génération du dossier d\'archivage...');
    try {
      await exportProjectArchiveZip(projectId);
      toast.success('Archive ZIP téléchargée', { id: t });
    } catch (err: any) {
      toast.error('Erreur d\'archivage : ' + err.message, { id: t });
    } finally {
      setArchivingId(null);
    }
  };


  const handleImportFile = async (file: File) => {
    try {
      setGlobalBackup(null);
      setImportBundle(null);
      const global = await readGlobalBackupFile(file);
      if (global) {
        setGlobalBackup(global);
        return;
      }
      const bundle = await readArchiveFile(file);
      setImportBundle(bundle);
      setImportOtp(bundle.project.otp_number || '');
    } catch (err: any) {
      toast.error('Fichier illisible : ' + err.message);
    }
  };

  const handleConfirmBulkImport = async () => {
    if (!globalBackup) return;
    setImporting(true);
    setBulkProgress({ done: 0, total: globalBackup.index.projects.length, current: '' });
    const t = toast.loading('Réimportation en masse en cours...');
    try {
      const res = await importGlobalBackup(globalBackup, (done, total, current) =>
        setBulkProgress({ done, total, current }));
      if (res.failed.length > 0) {
        toast.warning(`${res.imported} chantier(s) importé(s), ${res.failed.length} en échec`, { id: t });
      } else {
        toast.success(`${res.imported} chantier(s) importé(s)`, { id: t });
      }
      setImportOpen(false);
      setGlobalBackup(null);
      await fetchProjects();
      setShowArchived(true);
    } catch (err: any) {
      toast.error('Erreur d\'import : ' + err.message, { id: t });
    } finally {
      setImporting(false);
    }
  };


  const otpCollision = useMemo(() => {
    if (!importOtp.trim()) return false;
    return projects.some(p => (p.otp_number || '').trim().toLowerCase() === importOtp.trim().toLowerCase());
  }, [projects, importOtp]);

  const handleConfirmImport = async () => {
    if (!importBundle) return;
    setImporting(true);
    const t = toast.loading('Import du chantier en cours...');
    try {
      const res = await importProjectBundle(importBundle, importOtp.trim());
      toast.success('Chantier importé (archivé)', { id: t });
      setImportOpen(false);
      setImportBundle(null);
      await fetchProjects();
      setShowArchived(true);
      navigate(`/p/${res.token}`);
    } catch (err: any) {
      toast.error('Erreur d\'import : ' + err.message, { id: t });
    } finally {
      setImporting(false);
    }
  };



  const activeCount = projects.filter(p => !p.archived).length;
  const archivedCount = projects.filter(p => p.archived).length;

  const projectIds = useMemo(() => filteredProjects.map(p => p.id), [filteredProjects]);
  const presenceMap = useProjectsPresence(projectIds);

  const advByProject = useMemo(() => {
    const m = new Map<string, AdvScoreRow>();
    advStatuses.forEach(a => m.set(a.project_id, a));
    return m;
  }, [advStatuses]);
  const cautionsByProject = useMemo(() => {
    const m = new Map<string, AdvCautionRow[]>();
    advCautions.forEach(c => {
      if (!m.has(c.project_id)) m.set(c.project_id, []);
      m.get(c.project_id)!.push(c);
    });
    return m;
  }, [advCautions]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="bg-primary text-primary-foreground shadow-lg">
        <div className="container py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="Logo" className="h-8 object-contain" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            <Truck className="h-7 w-7" />
            <h1 className="text-lg font-bold tracking-tight">RECTOR – Planification des livraisons</h1>
          </div>
          <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/planning-charge')}
          >
            <BarChart3 className="h-4 w-4 mr-2" />
            Planning de charge
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/adv')}
          >
            <ClipboardCheck className="h-4 w-4 mr-2" />
            Tableau de bord ADV
          </Button>
           <Button
            variant="ghost"
            size="sm"
            onClick={async () => { await signOut(); navigate('/login', { replace: true }); }}
            className="text-primary-foreground hover:bg-primary-foreground/10"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Déconnexion
          </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 container py-8 flex flex-col gap-6 max-w-4xl">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-5 w-5 text-accent" />
              Nouveau chantier
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row gap-3">
            <Button onClick={handleCreate} disabled={creating} className="flex-1" size="lg">
              {creating ? 'Création en cours...' : 'Créer un chantier'}
            </Button>
            <Button variant="outline" size="lg" onClick={() => { setImportBundle(null); setGlobalBackup(null); setImportOtp(''); setImportOpen(true); }}>
              <Upload className="h-4 w-4 mr-2" />
              Importer un chantier
            </Button>
            {canManageBackups && (
              <Button variant="outline" size="lg" onClick={() => setBackupsOpen(true)}>
                <HardDriveDownload className="h-4 w-4 mr-2" />
                Sauvegardes
              </Button>
            )}
            {canManageBackups && (
              <Button variant="outline" size="lg" onClick={() => setAccountsOpen(true)}>
                <Users className="h-4 w-4 mr-2" />
                {ACCOUNTS_LABELS.button}
              </Button>
            )}
          </CardContent>
        </Card>

        {canManageBackups && <BackupsDialog open={backupsOpen} onOpenChange={setBackupsOpen} />}
        {canManageBackups && <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />}

        <Dialog open={importOpen} onOpenChange={o => { if (importing) return; setImportOpen(o); if (!o) { setImportBundle(null); setGlobalBackup(null); setImportOtp(''); } }}>
          <DialogContent className="w-fit max-w-[95vw]">
            <DialogHeader>
              <DialogTitle>{globalBackup ? 'Réimportation en masse' : 'Importer un chantier'}</DialogTitle>
              <DialogDescription>
                Sélectionnez un fichier d'archivage externe (.zip / .json) ou une sauvegarde globale (.zip).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <Input
                type="file"
                accept=".zip,.json"
                disabled={importing}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleImportFile(f); }}
              />
              {globalBackup && (
                <div className="space-y-3 text-sm">
                  <div className="rounded-md border p-3 space-y-1">
                    <div className="text-muted-foreground">
                      Date de sauvegarde : {formatDateTimeFR(globalBackup.index.backup_date)}
                    </div>
                    <div className="font-semibold">Chantiers détectés : {globalBackup.index.projects.length}</div>
                    <div className="text-muted-foreground">→ {globalBackup.index.active_projects ?? globalBackup.index.projects.filter(p => !p.archived).length} chantiers actifs</div>
                    <div className="text-muted-foreground">→ {globalBackup.index.archived_projects ?? globalBackup.index.projects.filter(p => p.archived).length} chantiers archivés</div>
                  </div>
                  <p className="text-xs text-destructive">
                    ⚠️ Tous les chantiers de la sauvegarde seront recréés en tant que chantiers archivés (aucun chantier existant n'est écrasé).
                  </p>
                  {importing && (
                    <div className="space-y-1">
                      <Progress value={(bulkProgress.done / Math.max(1, bulkProgress.total)) * 100} className="h-2" />
                      <p className="text-xs text-muted-foreground">
                        Importation en cours : {bulkProgress.done}/{bulkProgress.total} chantiers
                        {bulkProgress.current ? ` — ${bulkProgress.current}` : ''}
                      </p>
                    </div>
                  )}
                </div>
              )}
              {importBundle && (() => {
                const s = summarizeBundle(importBundle);
                return (
                  <div className="space-y-3 text-sm">
                    <div className="rounded-md border p-3 space-y-1">
                      <div className="font-semibold">{importBundle.project.site_name || 'Chantier sans nom'}</div>
                      <div className="text-muted-foreground">Client : {importBundle.project.client_name || '—'}</div>
                      <div className="text-muted-foreground">Conducteur : {getDisplayCDT(importBundle.project)} — Poseur : {getDisplayPoseur(importBundle.project)}</div>
                      <div className="text-muted-foreground">
                        {s.elements} produits · {s.trucks} camions · {s.weeks} semaine(s) · {s.plans} plan(s)
                      </div>
                      <div className="text-muted-foreground">
                        Exporté le {formatDateFR(importBundle.exportedAt)}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Numéro OTP</label>
                      <Input value={importOtp} onChange={e => setImportOtp(e.target.value)} placeholder="OTP" />
                      {otpCollision && (
                        <p className="text-xs text-destructive">
                          Ce numéro OTP existe déjà. Modifiez-le pour éviter les doublons (l'import reste possible).
                        </p>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Le chantier sera recréé en tant que chantier archivé.
                    </p>
                  </div>
                );
              })()}
            </div>
            <DialogFooter className="flex gap-2">
              <DialogClose asChild>
                <Button variant="outline" disabled={importing}>Annuler</Button>
              </DialogClose>
              {globalBackup ? (
                <Button onClick={handleConfirmBulkImport} disabled={importing}>
                  {importing ? 'Réimportation...' : 'Confirmer la réimportation'}
                </Button>
              ) : (
                <Button onClick={handleConfirmImport} disabled={!importBundle || importing}>
                  {importing ? 'Import...' : 'Importer'}
                </Button>
              )}
            </DialogFooter>

          </DialogContent>
        </Dialog>


        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-accent" />
              {showArchived ? 'Chantiers archivés' : 'Tous les chantiers'}
            </CardTitle>
            <CardDescription>{showArchived ? archivedCount : activeCount} chantier(s)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchName}
                  onChange={e => setSearchName(e.target.value)}
                  placeholder="Rechercher par nom ou OTP..."
                  className="pl-9"
                />
              </div>
              <Select value={filterConductor} onValueChange={setFilterConductor}>
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue placeholder="Conducteur" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les conducteurs</SelectItem>
                  <SelectItem value={NO_VALUE}>{UNASSIGNED_CONDUCTOR}</SelectItem>
                  {conductors.map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterSubcontractor} onValueChange={setFilterSubcontractor}>
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue placeholder="Poseur" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les poseurs</SelectItem>
                  <SelectItem value={NO_VALUE}>{UNASSIGNED_POSEUR}</SelectItem>
                  {subcontractors.map(s => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-2 items-center flex-wrap">
              <Button
                variant={!showArchived ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowArchived(false)}
              >
                <FolderOpen className="h-4 w-4 mr-1" /> Actifs ({activeCount})
              </Button>
              <Button
                variant={showArchived ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowArchived(true)}
              >
                <Archive className="h-4 w-4 mr-1" /> Archivés ({archivedCount})
              </Button>
              <span className="mx-2 h-5 w-px bg-border" />
              <Button
                variant={filterBdd === 'complete' ? 'default' : 'outline'}
                size="sm"
                className="text-xs h-7 px-2"
                onClick={() => setFilterBdd(prev => prev === 'complete' ? 'all' : 'complete')}
              >
                BDD ✅
              </Button>
              <Button
                variant={filterBdd === 'incomplete' ? 'default' : 'outline'}
                size="sm"
                className="text-xs h-7 px-2"
                onClick={() => setFilterBdd(prev => prev === 'incomplete' ? 'all' : 'incomplete')}
              >
                BDD ❌
              </Button>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="border rounded-lg p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-5 w-48" />
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-5 w-16 ml-auto" />
                    </div>
                    <Skeleton className="h-2.5 w-full" />
                    <div className="flex gap-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-40" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredProjects.length === 0 ? (

              <div className="text-center text-muted-foreground py-8">
                {projects.length === 0 ? 'Aucun chantier créé pour le moment.' : 'Aucun chantier ne correspond aux filtres.'}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredProjects.map(project => {
                  const token = getProjectToken(project.id);
                  const firstDate = firstTruckDateMap.get(project.id);
                  // Règle commune de démarrage ; l'accueil n'affiche une date que s'il y a un camion (« À programmer » sinon)
                  const start = getProjectStartInfo(firstDate ? [{ date: firstDate }] : [], [], getToday());
                  const totalW = totalWeightMap.get(project.id) || 0;
                  const loadedW = projectLoadedWeight.get(project.id) || 0;
                  const deliveredW = projectDeliveredWeight.get(project.id) || 0;
                  const planningPct = planningPctFromWeights(totalW, loadedW);
                  const deliveryPct = planningPctFromWeights(totalW, deliveredW);
                  const advRow = advByProject.get(project.id);
                  const advCust = cautionsByProject.get(project.id) || [];
                  const advScore = advRow ? calculateAdvScore(advRow, advCust) : null;

                  return (
                    <div
                      key={project.id}
                      className="border rounded-lg p-4 hover:bg-muted/30 transition-colors cursor-pointer"
                      onDoubleClick={() => { if (token) navigate(`/p/${token}`); }}
                    >
                      <div className="flex items-start gap-4">
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="font-semibold text-foreground truncate">
                            {project.otp_number && <span className="text-muted-foreground font-normal text-sm mr-2">OTP: {project.otp_number} —</span>}
                            {project.site_name || 'Chantier sans nom'}
                            {project.database_complete && <span className="text-xs font-medium text-green-600 ml-2">BDD ✅</span>}
                          </div>
                          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                            <div className="flex flex-wrap gap-x-3">
                              {project.client_name && <span>{project.client_name}</span>}
                              <span>Conducteur : {getDisplayCDT(project)}</span>
                            </div>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <User className="h-3 w-3" />
                              {getDisplayPoseur(project)}
                            </span>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <Calendar className="h-3 w-3" />
                              {start.source === 'truck' ? `1er camion : ${formatDateFR(start.date)}` : 'À programmer'}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-muted-foreground w-28 shrink-0">Planification</span>
                              <Progress value={planningPct} className="h-2 flex-1" />
                              <span className="font-medium w-10 text-right">{planningPct}%</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-muted-foreground w-28 shrink-0">Livré à ce jour</span>
                              <Progress value={deliveryPct} className="h-2 flex-1" />
                              <span className="font-medium w-10 text-right">{deliveryPct}%</span>
                            </div>
                          </div>
                          {(() => {
                            const users = presenceMap.get(project.id) || [];
                            if (users.length === 0) return null;
                            const maxVisible = 3;
                            const visible = users.slice(0, maxVisible);
                            const remaining = users.length - maxVisible;
                            const Icon = users.length === 1 ? User : Users;
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="flex items-center gap-1.5 text-xs text-red-600 mt-1">
                                      <Icon className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">
                                        {visible.join(', ')}
                                        {remaining > 0 && (
                                          <span className="ml-1 inline-flex items-center justify-center rounded-full bg-red-100 text-red-600 px-1.5 text-[10px] font-bold">
                                            +{remaining}
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  </TooltipTrigger>
                                  {users.length > 3 && (
                                    <TooltipContent side="bottom">
                                      <p className="text-xs font-medium mb-1">Utilisateurs connectés :</p>
                                      {users.map((name, i) => (
                                        <p key={i} className="text-xs">{name}</p>
                                      ))}
                                    </TooltipContent>
                                  )}
                                </Tooltip>
                              </TooltipProvider>
                            );
                          })()}
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <div className="flex gap-2">
                          {!project.archived ? (
                            <Dialog>
                              <DialogTrigger asChild>
                                <Button variant="outline" size="sm" onClick={(e) => e.stopPropagation()} title="Archiver">
                                  <Archive className="h-4 w-4" />
                                </Button>
                              </DialogTrigger>
                              <DialogContent>
                                <DialogHeader>
                                  <DialogTitle>Confirmer l'archivage</DialogTitle>
                                  <DialogDescription>
                                    Êtes-vous sûr de vouloir archiver le chantier {project.otp_number || '—'} — {project.site_name || 'Chantier sans nom'} ? Cette action est réversible.
                                  </DialogDescription>
                                </DialogHeader>
                                <DialogFooter className="flex gap-2">
                                  <DialogClose asChild>
                                    <Button variant="outline">Annuler</Button>
                                  </DialogClose>
                                  <Button variant="destructive" onClick={() => handleArchive(project.id, true)}>
                                    Archiver
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          ) : (
                            <>
                              <Dialog>
                                <DialogTrigger asChild>
                                  <Button variant="outline" size="sm" onClick={(e) => e.stopPropagation()} title="Archivage externe" disabled={archivingId === project.id}>
                                    <Package className="h-4 w-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent className="w-fit max-w-[95vw]" onClick={e => e.stopPropagation()}>
                                  <DialogHeader>
                                    <DialogTitle>Archivage externe</DialogTitle>
                                    <DialogDescription>
                                      Générer un dossier ZIP complet du chantier {project.otp_number || '—'} — {project.site_name || 'Chantier sans nom'}.
                                    </DialogDescription>
                                  </DialogHeader>
                                  <div className="text-sm space-y-1">
                                    <p className="font-medium">Contenu de l'archive :</p>
                                    <ul className="list-disc pl-5 text-muted-foreground space-y-0.5">
                                      <li>Planning complet (PDF, toutes les semaines)</li>
                                      <li>Planning complet (Excel, un onglet par semaine)</li>
                                      <li>Base de données produits (Excel)</li>
                                      <li>Fichier de réimportation (reimport.json)</li>
                                    </ul>
                                  </div>
                                  <DialogFooter className="flex gap-2">
                                    <DialogClose asChild>
                                      <Button variant="outline">Annuler</Button>
                                    </DialogClose>
                                    <DialogClose asChild>
                                      <Button onClick={() => handleExternalArchive(project.id)}>
                                        <Package className="h-4 w-4 mr-2" />
                                        Générer l'archive
                                      </Button>
                                    </DialogClose>
                                  </DialogFooter>
                                </DialogContent>
                              </Dialog>
                              <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleArchive(project.id, false); }} title="Désarchiver">
                                <ArchiveRestore className="h-4 w-4" />
                              </Button>
                            </>
                          )}

                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="destructive" size="sm" onClick={(e) => e.stopPropagation()}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Supprimer ce chantier ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Cette action est irréversible. Toutes les données du chantier « {project.site_name || 'sans nom'} » seront définitivement supprimées.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDelete(project.id)}>
                                  Supprimer
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                          </div>
                          {advScore !== null && (
                            <span className={`text-xs font-medium ${getScoreColorClass(advScore)}`}>ADV : {advScore}%</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
