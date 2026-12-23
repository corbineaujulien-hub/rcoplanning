import { parseLocalDate, today as getToday } from '@/utils/dates';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ProjectInfo, BeamElement, Truck, Plan, Team, DEFAULT_PROJECT_INFO, ForecastWeek, ForecastedTransport } from '@/types/delivery';
import { fetchAllRows } from '@/utils/fetchAll';
import { ELEMENT_COLUMNS, FORECAST_WEEK_COLUMNS, PROJECT_INFO_COLUMNS, TEAM_COLUMNS, TRUCK_COLUMNS, elementFromRow, forecastWeekFromRow, planFromRow, projectInfoFromRow, teamFromRow, truckFromRow } from '@/utils/rowMappers';
import type { BulkSummary } from '@/utils/planningHistory';
import type { TruckDateChange } from '@/utils/truckShift';
import { alreadyLoadedMessage, parseAlreadyLoadedError, splitAssignableElements } from '@/utils/truckElements';
import { supabase } from '@/integrations/supabase/client';
import { requestProjectLocation, LocationRequest, LocationResponse } from '@/utils/projectLocation';
import { LOCATION_LABELS } from '@/utils/location';
import { toast } from 'sonner';

interface DeliveryContextType {
  projectInfo: ProjectInfo;
  elements: BeamElement[];
  trucks: Truck[];
  plans: Plan[];
  teams: Team[];
  forecastWeeks: ForecastWeek[];
  projectId: string;
  loading: boolean;
  setProjectInfo: (info: ProjectInfo) => void;
  /** Demande au service de localisation la position du chantier et ses distances ; null si le service n'a pas répondu. */
  locate: (request: LocationRequest) => Promise<LocationResponse | null>;
  locating: boolean;
  setElements: (elements: BeamElement[]) => void;
  addElements: (elements: BeamElement[]) => void;
  updateElement: (id: string, updates: Partial<BeamElement>) => void;
  deleteElement: (id: string) => void;
  addTruck: (truck: Truck) => void;
  updateTruck: (id: string, updates: Partial<Truck>) => void;
  deleteTruck: (id: string) => void;
  deleteAllTrucks: () => void;
  addElementsToTruck: (truckId: string, elementIds: string[]) => void;
  removeElementFromTruck: (truckId: string, elementId: string) => void;
  moveElementBetweenTrucks: (sourceTruckId: string, targetTruckId: string, elementId: string) => void;
  updateTrucksBulk: (changes: TruckDateChange[], summary: BulkSummary) => void;
  getElementById: (id: string) => BeamElement | undefined;
  getTruckElements: (truckId: string) => BeamElement[];
  getUnassignedElements: () => BeamElement[];
  isElementAssigned: (elementId: string) => boolean;
  getTrucksForDate: (date: string) => Truck[];
  addPlan: (plan: Plan) => void;
  updatePlan: (id: string, updates: Partial<Plan>) => void;
  deletePlan: (id: string) => void;
  addTeam: (team: Team) => void;
  updateTeam: (id: string, updates: Partial<Team>) => void;
  deleteTeam: (id: string) => void;
  toggleForecastWeek: (year: number, weekNumber: number) => void;
  setForecastWeeksBulk: (weeks: { year: number; weekNumber: number }[]) => void;
  clearForecastWeeks: () => void;
  setForecastPeriod: (start: string | null, end: string | null) => void;
  setForecastedTransports: (transports: ForecastedTransport[]) => void;
  initialDate: Date;
  compositionTabOpened: boolean;
  setCompositionTabOpened: (v: boolean) => void;
  savedViewMode: 'month' | 'week' | 'day';
  setSavedViewMode: (mode: 'month' | 'week' | 'day') => void;
  savedCurrentDate: Date | null;
  setSavedCurrentDate: (date: Date) => void;
}

const DeliveryContext = createContext<DeliveryContextType | null>(null);

interface DeliveryProviderProps {
  children: React.ReactNode;
  projectId: string;
  token: string;
}

export function DeliveryProvider({ children, projectId }: DeliveryProviderProps) {
  const [projectInfo, setProjectInfoState] = useState<ProjectInfo>(DEFAULT_PROJECT_INFO);
  const [elements, setElementsState] = useState<BeamElement[]>([]);
  const [trucks, setTrucksState] = useState<Truck[]>([]);
  // Dernier état connu des camions, lisible immédiatement : chaque enregistrement est calculé
  // à partir de lui (et non d'un état en attente d'affichage).
  const trucksRef = useRef<Truck[]>([]);
  const setTrucks = useCallback((update: Truck[] | ((prev: Truck[]) => Truck[])) => {
    const next = typeof update === 'function' ? update(trucksRef.current) : update;
    trucksRef.current = next;
    setTrucksState(next);
  }, []);
  // Les enregistrements de camions partent un par un, dans l'ordre demandé : un déplacement
  // (retrait puis ajout) arrive ainsi en base dans le bon ordre. Si la base refuse un produit
  // déjà chargé ailleurs, le même message que le contrôle de l'application est affiché et les
  // camions sont relus.
  const truckWrites = useRef<Promise<unknown>>(Promise.resolve());
  const saveTruck = useCallback((run: () => PromiseLike<{ error: any }>) => {
    const done = truckWrites.current.then(run).then(async ({ error }) => {
      const refused = parseAlreadyLoadedError(error);
      if (!refused) return;
      toast.error(alreadyLoadedMessage(refused.count, refused.truckNumbers));
      const rows = await fetchAllRows('trucks', TRUCK_COLUMNS, {
        filter: (q: any) => q.eq('project_id', projectId), orderBy: [{ column: 'created_at' }],
      });
      setTrucks(rows.map(truckFromRow));
    }).catch(() => undefined);
    truckWrites.current = done;
    return done;
  }, [projectId, setTrucks]);
  const [plans, setPlansState] = useState<Plan[]>([]);
  const [teams, setTeamsState] = useState<Team[]>([]);
  const [forecastWeeks, setForecastWeeksState] = useState<ForecastWeek[]>([]);
  const [loading, setLoading] = useState(true);
  const [compositionTabOpened, setCompositionTabOpened] = useState(false);
  const [savedViewMode, setSavedViewMode] = useState<'month' | 'week' | 'day'>('month');
  const [savedCurrentDate, setSavedCurrentDate] = useState<Date | null>(null);

  // Load initial data
  useEffect(() => {
    const loadData = async () => {
      try {
        const byProject = (q: any) => q.eq('project_id', projectId);
        // Toutes les lectures passent par la lecture paginée commune (triée), en parallèle.
        const [projRes, elemRows, truckRows, planRows, teamRows, forecastRows] = await Promise.all([
          (supabase.from as any)('projects').select(PROJECT_INFO_COLUMNS).eq('id', projectId).single(),
          fetchAllRows('beam_elements', ELEMENT_COLUMNS, { filter: byProject }),
          fetchAllRows('trucks', TRUCK_COLUMNS, { filter: byProject, orderBy: [{ column: 'created_at' }] }),
          // pdf_data_url est volumineux : il est chargé après coup (voir plus bas)
          fetchAllRows('plans', 'id, name, zones, product_types, detected_reperes', { filter: byProject }),
          fetchAllRows('teams', TEAM_COLUMNS, { filter: byProject, orderBy: [{ column: 'sort_order' }] }),
          fetchAllRows('forecast_weeks', FORECAST_WEEK_COLUMNS, { filter: byProject }),
        ]);
        if (projRes.data) setProjectInfoState(projectInfoFromRow(projRes.data));
        if (elemRows.length > 0) setElementsState(elemRows.map(elementFromRow));
        setTrucks(truckRows.map(truckFromRow));

        setPlansState(planRows.map(planFromRow));
        // Chargement différé des PDF (données lourdes) sans bloquer l'affichage
        if (planRows.length > 0) {
          void (async () => {
            const pdfs = await fetchAllRows('plans', 'id, pdf_data_url', { filter: byProject });
            const byId = new Map<string, string>(pdfs.map((p: any) => [p.id, p.pdf_data_url || '']));
            setPlansState(prev => prev.map(pl => byId.has(pl.id) ? { ...pl, pdfDataUrl: byId.get(pl.id) || '' } : pl));
          })().catch(() => undefined);
        }

        // Load teams
        let firstTeamId: string;
        if (teamRows.length > 0) {
          setTeamsState(teamRows.map(teamFromRow));
          firstTeamId = teamRows[0].id;
        } else {
          // Create default team if none exist
          const defaultTeam: Team = { id: crypto.randomUUID(), projectId, name: 'Équipe 1', sortOrder: 0 };
          await supabase.from('teams').insert({
            id: defaultTeam.id, project_id: projectId, name: defaultTeam.name, sort_order: 0,
          });
          setTeamsState([defaultTeam]);
          firstTeamId = defaultTeam.id;
        }

        setForecastWeeksState(forecastRows.map(forecastWeekFromRow));

        // Auto-assign unassigned trucks to first team (une seule requête groupée)
        const ids = truckRows.filter(t => !t.team_id).map(t => t.id);
        if (ids.length > 0) {
          for (let i = 0; i < ids.length; i += 500) {
            await supabase.from('trucks').update({ team_id: firstTeamId }).in('id', ids.slice(i, i + 500));
          }
          setTrucks(prev => prev.map(t => t.teamId ? t : { ...t, teamId: firstTeamId }));
        }
      } catch (err: any) {
        toast.error('Erreur de chargement : ' + err.message);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [projectId, setTrucks]);

  // Realtime subscriptions
  useEffect(() => {
    const sortTeams = (list: Team[]) => list.sort((a, b) => a.sortOrder - b.sortOrder);
    /** Applique un changement reçu en direct à une liste, avec la conversion commune de la ligne. */
    const applyChange = <T extends { id: string }>(payload: any, convert: (row: any) => T) => (prev: T[]): T[] => {
      if (payload.eventType === 'INSERT') {
        return prev.some(x => x.id === payload.new.id) ? prev : [...prev, convert(payload.new)];
      }
      if (payload.eventType === 'UPDATE') {
        return prev.map(x => x.id === payload.new.id ? convert(payload.new) : x);
      }
      if (payload.eventType === 'DELETE') return prev.filter(x => x.id !== payload.old.id);
      return prev;
    };
    const channel = supabase
      .channel(`project-${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects', filter: `id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'UPDATE') setProjectInfoState(projectInfoFromRow(payload.new));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'beam_elements', filter: `project_id=eq.${projectId}` }, (payload) => {
        setElementsState(applyChange(payload, elementFromRow));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trucks', filter: `project_id=eq.${projectId}` }, (payload) => {
        setTrucks(applyChange(payload, truckFromRow));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `project_id=eq.${projectId}` }, (payload) => {
        setPlansState(applyChange(payload, planFromRow));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams', filter: `project_id=eq.${projectId}` }, (payload) => {
        setTeamsState(prev => sortTeams(applyChange(payload, teamFromRow)(prev)));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'forecast_weeks', filter: `project_id=eq.${projectId}` }, (payload) => {
        setForecastWeeksState(applyChange(payload, forecastWeekFromRow));
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [projectId, setTrucks]);

  // --- Mutations ---
  const setProjectInfo = useCallback(async (info: ProjectInfo) => {
    setProjectInfoState(info);
    await supabase.from('projects').update({
      otp_number: info.otpNumber, site_name: info.siteName,
      client_name: info.clientName, site_address: info.siteAddress,
      conductor: info.conductor, subcontractor: info.subcontractor,
      contact_name: info.contactName, contact_phone: info.contactPhone,
      business_manager: info.businessManager || null,
      design_manager: info.designManager || null,
      show_saturdays: info.showSaturdays,
      show_sundays: info.showSundays || false,
      database_complete: info.databaseComplete,
      database_comment: info.databaseComment,
      supply_only: info.supplyOnly || false,
      forecasted_transports: info.forecastedTransports || [],
      forecast_period_start: info.forecastPeriodStart ?? null,
      forecast_period_end: info.forecastPeriodEnd ?? null,
      updated_at: new Date().toISOString(),
    } as any).eq('id', projectId);
  }, [projectId]);

  // Localisation : faite par la fonction serveur, qui enregistre la position et les distances.
  // Le résultat est affiché tout de suite (la mise à jour en direct du chantier le confirme ensuite).
  const [locating, setLocating] = useState(false);
  const locate = useCallback(async (request: LocationRequest): Promise<LocationResponse | null> => {
    setLocating(true);
    try {
      const res = await requestProjectLocation(request);
      if (res.status === 'geocode_unavailable') {
        toast.error(LOCATION_LABELS.serviceUnavailable);
      } else if (res.status === 'not_located') {
        setProjectInfoState(prev => ({ ...prev, latitude: null, longitude: null, geocodeSource: null }));
        toast.info(LOCATION_LABELS.notLocated);
      } else {
        setProjectInfoState(prev => ({
          ...prev, latitude: res.latitude ?? null, longitude: res.longitude ?? null, geocodeSource: res.source ?? null,
          geocodedAt: res.geocoded_at ?? prev.geocodedAt,
        }));
        if (res.precision === 'commune') toast.info(LOCATION_LABELS.approximate);
        if (res.distances_updated === false) toast.warning(LOCATION_LABELS.distancesOutdated);
      }
      return res;
    } catch {
      toast.error(LOCATION_LABELS.serviceUnavailable);
      return null;
    } finally {
      setLocating(false);
    }
  }, []);

  const setElements = useCallback(async (newElements: BeamElement[]) => {
    setElementsState(newElements);
    await supabase.from('beam_elements').delete().eq('project_id', projectId);
    if (newElements.length > 0) {
      const rows = newElements.map(e => ({
        id: e.id, project_id: projectId, repere: e.repere, zone: e.zone,
        product_type: e.productType, section: e.section, length: e.length,
        weight: e.weight, factory: e.factory,
      }));
      const BATCH_SIZE = 500;
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        await supabase.from('beam_elements').insert(rows.slice(i, i + BATCH_SIZE));
      }
    }
  }, [projectId]);

  const addElements = useCallback(async (newElements: BeamElement[]) => {
    setElementsState(prev => [...prev, ...newElements]);
    const rows = newElements.map(e => ({
      id: e.id, project_id: projectId, repere: e.repere, zone: e.zone,
      product_type: e.productType, section: e.section, length: e.length,
      weight: e.weight, factory: e.factory,
    }));
    const BATCH_SIZE = 500;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      await supabase.from('beam_elements').insert(rows.slice(i, i + BATCH_SIZE));
    }
  }, [projectId]);

  const updateElement = useCallback(async (id: string, updates: Partial<BeamElement>) => {
    setElementsState(prev => prev.map(el => el.id === id ? { ...el, ...updates } : el));
    const dbUpdates: any = {};
    if (updates.repere !== undefined) dbUpdates.repere = updates.repere;
    if (updates.zone !== undefined) dbUpdates.zone = updates.zone;
    if (updates.productType !== undefined) dbUpdates.product_type = updates.productType;
    if (updates.section !== undefined) dbUpdates.section = updates.section;
    if (updates.length !== undefined) dbUpdates.length = updates.length;
    if (updates.weight !== undefined) dbUpdates.weight = updates.weight;
    if (updates.factory !== undefined) dbUpdates.factory = updates.factory;
    await supabase.from('beam_elements').update(dbUpdates).eq('id', id);
  }, []);

  const deleteElement = useCallback(async (id: string) => {
    setElementsState(prev => prev.filter(el => el.id !== id));
    // Le produit supprimé est aussi retiré des camions qui le portaient.
    const affected = trucksRef.current.filter(t => t.elementIds.includes(id))
      .map(t => ({ id: t.id, elementIds: t.elementIds.filter(eid => eid !== id) }));
    setTrucks(prev => prev.map(t => ({ ...t, elementIds: t.elementIds.filter(eid => eid !== id) })));
    await Promise.all(affected.map(t => saveTruck(() => supabase.from('trucks').update({ element_ids: t.elementIds }).eq('id', t.id))));
    await supabase.from('beam_elements').delete().eq('id', id);
  }, [setTrucks, saveTruck]);

  /** Contrôle à l'enregistrement : retire les produits déjà chargés dans un autre camion et prévient l'utilisateur. */
  const keepAssignable = useCallback((truckId: string, elementIds: string[]): string[] => {
    const { allowed, conflicts } = splitAssignableElements(trucksRef.current, truckId, elementIds);
    if (conflicts.size === 0) return elementIds;
    toast.error(alreadyLoadedMessage(conflicts.size, [...conflicts.values()].map(t => t.number)));
    return allowed;
  }, []);

  const addTruck = useCallback(async (truck: Truck) => {
    const checked: Truck = { ...truck, elementIds: keepAssignable(truck.id, truck.elementIds) };
    setTrucks(prev => [...prev, checked]);
    await saveTruck(() => supabase.from('trucks').insert({
      id: checked.id, project_id: projectId, number: checked.number,
      date: checked.date, time: checked.time, element_ids: checked.elementIds,
      comment: checked.comment || '', team_id: checked.teamId || null,
      transporter: checked.transporter || '',
      handling_means: checked.handlingMeans || {},
    } as any));
  }, [projectId, keepAssignable, setTrucks, saveTruck]);

  const updateTruck = useCallback(async (id: string, changes: Partial<Truck>) => {
    const updates = changes.elementIds !== undefined
      ? { ...changes, elementIds: keepAssignable(id, changes.elementIds) }
      : changes;
    setTrucks(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    const dbUpdates: any = {};
    if (updates.number !== undefined) dbUpdates.number = updates.number;
    if (updates.date !== undefined) dbUpdates.date = updates.date;
    if (updates.time !== undefined) dbUpdates.time = updates.time;
    if (updates.elementIds !== undefined) dbUpdates.element_ids = updates.elementIds;
    if (updates.comment !== undefined) dbUpdates.comment = updates.comment;
    if (updates.teamId !== undefined) dbUpdates.team_id = updates.teamId;
    if (updates.transporter !== undefined) dbUpdates.transporter = updates.transporter;
    if (updates.handlingMeans !== undefined) dbUpdates.handling_means = updates.handlingMeans;
    if ('forcedCategory' in updates) dbUpdates.forced_category = updates.forcedCategory || null;
    if ('forcedCategoryReason' in updates) dbUpdates.forced_category_reason = updates.forcedCategoryReason || null;
    await saveTruck(() => supabase.from('trucks').update(dbUpdates).eq('id', id));
  }, [keepAssignable, setTrucks, saveTruck]);

  const deleteTruck = useCallback(async (id: string) => {
    setTrucks(prev => prev.filter(t => t.id !== id));
    await saveTruck(() => supabase.from('trucks').delete().eq('id', id));
  }, [setTrucks, saveTruck]);

  const deleteAllTrucks = useCallback(async () => {
    setTrucks([]);
    // Une seule opération côté base, avec sa ligne de synthèse dans l'historique.
    await saveTruck(() => (supabase as any).rpc('delete_all_trucks', { p_project_id: projectId }));
  }, [projectId, setTrucks, saveTruck]);

  /** Change la date et l'heure de plusieurs camions en une seule opération (« Décaler », glisser-déposer groupé). */
  const updateTrucksBulk = useCallback(async (changes: TruckDateChange[], summary: BulkSummary) => {
    if (changes.length === 0) return;
    const byId = new Map(changes.map(c => [c.id, c]));
    setTrucks(prev => prev.map(t => {
      const c = byId.get(t.id);
      return c ? { ...t, date: c.date ?? t.date, time: c.time ?? t.time } : t;
    }));
    await saveTruck(() => (supabase as any).rpc('bulk_update_trucks', {
      p_project_id: projectId, p_changes: changes, p_summary: summary,
    }));
  }, [projectId, setTrucks, saveTruck]);

  /** Remplace les produits d'un camion ; toute modification des produits annule la catégorie forcée. */
  const saveTruckElements = useCallback(async (truckId: string, compute: (current: string[]) => string[]) => {
    const truck = trucksRef.current.find(t => t.id === truckId);
    if (!truck) return;
    const elementIds = compute(truck.elementIds);
    const hadForced = !!truck.forcedCategory;
    setTrucks(prev => prev.map(t => t.id === truckId
      ? { ...t, elementIds, forcedCategory: undefined, forcedCategoryReason: undefined } : t));
    await saveTruck(() => supabase.from('trucks').update({ element_ids: elementIds, forced_category: null, forced_category_reason: null } as any).eq('id', truckId));
    if (hadForced) toast.warning('La catégorie forcée a été réinitialisée suite à la modification des produits');
  }, [setTrucks, saveTruck]);

  const addElementsToTruck = useCallback(async (truckId: string, elementIds: string[]) => {
    const allowed = keepAssignable(truckId, elementIds);
    await saveTruckElements(truckId, current => [...new Set([...current, ...allowed])]);
  }, [keepAssignable, saveTruckElements]);

  const removeElementFromTruck = useCallback(async (truckId: string, elementId: string) => {
    await saveTruckElements(truckId, current => current.filter(eid => eid !== elementId));
  }, [saveTruckElements]);

  /** Déplace un produit d'un camion à un autre en une seule opération ; la catégorie forcée des deux camions est annulée. */
  const moveElementBetweenTrucks = useCallback(async (sourceTruckId: string, targetTruckId: string, elementId: string) => {
    if (sourceTruckId === targetTruckId) return;
    const source = trucksRef.current.find(t => t.id === sourceTruckId);
    const target = trucksRef.current.find(t => t.id === targetTruckId);
    if (!source || !target) return;
    const hadForced = !!source.forcedCategory || !!target.forcedCategory;
    setTrucks(prev => prev.map(t => {
      if (t.id === sourceTruckId) return { ...t, elementIds: t.elementIds.filter(id => id !== elementId), forcedCategory: undefined, forcedCategoryReason: undefined };
      if (t.id === targetTruckId) return { ...t, elementIds: [...t.elementIds.filter(id => id !== elementId), elementId], forcedCategory: undefined, forcedCategoryReason: undefined };
      return t;
    }));
    await saveTruck(() => (supabase as any).rpc('move_truck_element', {
      p_element_id: elementId, p_from: sourceTruckId, p_to: targetTruckId,
    }));
    if (hadForced) toast.warning('La catégorie forcée a été réinitialisée suite à la modification des produits');
  }, [setTrucks, saveTruck]);

  const getElementById = useCallback((id: string) => elements.find(el => el.id === id), [elements]);
  const getTruckElements = useCallback((truckId: string) => {
    const truck = trucks.find(t => t.id === truckId);
    if (!truck) return [];
    return truck.elementIds.map(id => elements.find(el => el.id === id)).filter(Boolean) as BeamElement[];
  }, [trucks, elements]);
  const getUnassignedElements = useCallback(() => {
    const assignedIds = new Set(trucks.flatMap(t => t.elementIds));
    return elements.filter(el => !assignedIds.has(el.id));
  }, [trucks, elements]);
  const isElementAssigned = useCallback((elementId: string) => trucks.some(t => t.elementIds.includes(elementId)), [trucks]);
  const getTrucksForDate = useCallback((date: string) => trucks.filter(t => t.date === date).sort((a, b) => a.time.localeCompare(b.time)), [trucks]);

  const addPlan = useCallback(async (plan: Plan) => {
    setPlansState(prev => [...prev, plan]);
    await supabase.from('plans').insert({
      id: plan.id, project_id: projectId, name: plan.name,
      zones: plan.zones, product_types: plan.productTypes,
      detected_reperes: plan.detectedReperes, pdf_data_url: plan.pdfDataUrl,
    });
  }, [projectId]);

  const updatePlan = useCallback(async (id: string, updates: Partial<Plan>) => {
    setPlansState(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.zones !== undefined) dbUpdates.zones = updates.zones;
    if (updates.productTypes !== undefined) dbUpdates.product_types = updates.productTypes;
    if (updates.detectedReperes !== undefined) dbUpdates.detected_reperes = updates.detectedReperes;
    if (updates.pdfDataUrl !== undefined) dbUpdates.pdf_data_url = updates.pdfDataUrl;
    await supabase.from('plans').update(dbUpdates).eq('id', id);
  }, []);

  const deletePlan = useCallback(async (id: string) => {
    setPlansState(prev => prev.filter(p => p.id !== id));
    await supabase.from('plans').delete().eq('id', id);
  }, []);

  // Team mutations
  const addTeam = useCallback(async (team: Team) => {
    setTeamsState(prev => [...prev, team].sort((a, b) => a.sortOrder - b.sortOrder));
    await supabase.from('teams').insert({
      id: team.id, project_id: projectId, name: team.name, sort_order: team.sortOrder,
    });
  }, [projectId]);

  const updateTeam = useCallback(async (id: string, updates: Partial<Team>) => {
    setTeamsState(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t).sort((a, b) => a.sortOrder - b.sortOrder));
    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.sortOrder !== undefined) dbUpdates.sort_order = updates.sortOrder;
    await supabase.from('teams').update(dbUpdates).eq('id', id);
  }, []);

  const deleteTeam = useCallback(async (id: string) => {
    setTeamsState(prev => prev.filter(t => t.id !== id));
    // Les camions de l'équipe supprimée ne sont plus rattachés à aucune équipe
    const truckIds = trucksRef.current.filter(t => t.teamId === id).map(t => t.id);
    setTrucks(prev => prev.map(t => t.teamId === id ? { ...t, teamId: undefined } : t));
    for (let i = 0; i < truckIds.length; i += 500) {
      await supabase.from('trucks').update({ team_id: null } as any).in('id', truckIds.slice(i, i + 500));
    }
    await supabase.from('teams').delete().eq('id', id);
  }, [setTrucks]);

  // Forecast week mutations (single team only)
  const toggleForecastWeek = useCallback(async (year: number, weekNumber: number) => {
    const existing = forecastWeeks.find(w => w.year === year && w.weekNumber === weekNumber);
    if (existing) {
      setForecastWeeksState(prev => prev.filter(w => w.id !== existing.id));
      await (supabase.from as any)('forecast_weeks').delete().eq('id', existing.id);
    } else {
      const nw: ForecastWeek = { id: crypto.randomUUID(), projectId, year, weekNumber, teamIndex: 0 };
      setForecastWeeksState(prev => [...prev, nw]);
      await (supabase.from as any)('forecast_weeks').insert({
        id: nw.id, project_id: projectId, year, week_number: weekNumber, team_index: 0,
      });
    }
  }, [forecastWeeks, projectId]);

  const setForecastWeeksBulk = useCallback(async (weeksList: { year: number; weekNumber: number }[]) => {
    const existingKeys = new Set(forecastWeeks.map(w => `${w.year}-${w.weekNumber}`));
    const toAdd = weeksList.filter(w => !existingKeys.has(`${w.year}-${w.weekNumber}`));
    if (toAdd.length === 0) return;
    const rows = toAdd.map(w => ({
      id: crypto.randomUUID(), project_id: projectId, year: w.year, week_number: w.weekNumber, team_index: 0,
    }));
    setForecastWeeksState(prev => [
      ...prev,
      ...rows.map(r => ({ id: r.id, projectId, year: r.year, weekNumber: r.week_number, teamIndex: r.team_index })),
    ]);
    const BATCH = 500;
    for (let i = 0; i < rows.length; i += BATCH) {
      await (supabase.from as any)('forecast_weeks').insert(rows.slice(i, i + BATCH));
    }
  }, [forecastWeeks, projectId]);

  const clearForecastWeeks = useCallback(async () => {
    setForecastWeeksState([]);
    await (supabase.from as any)('forecast_weeks').delete().eq('project_id', projectId);
  }, [projectId]);

  const setForecastPeriod = useCallback(async (start: string | null, end: string | null) => {
    setProjectInfoState(prev => ({ ...prev, forecastPeriodStart: start, forecastPeriodEnd: end }));
    await supabase.from('projects').update({
      forecast_period_start: start, forecast_period_end: end,
    } as any).eq('id', projectId);
  }, [projectId]);

  const setForecastedTransports = useCallback(async (transports: ForecastedTransport[]) => {
    setProjectInfoState(prev => ({ ...prev, forecastedTransports: transports }));
    await supabase.from('projects').update({
      forecasted_transports: transports as any,
      updated_at: new Date().toISOString(),
    } as any).eq('id', projectId);
  }, [projectId]);

  // Compute initial date: if earliest truck date > today, use it; otherwise today
  const initialDate = useMemo(() => {
    const today = getToday();

    const trucksWithDate = trucks.filter(t => typeof t.date === 'string' && t.date.trim() !== '');
    if (trucksWithDate.length === 0) return new Date(today);

    const firstTruckDate = trucksWithDate
      .map(t => parseLocalDate(t.date))
      .reduce((min, date) => (date.getTime() < min.getTime() ? date : min));

    return firstTruckDate.getTime() > today.getTime() ? firstTruckDate : new Date(today);
  }, [trucks]);

  return (
    <DeliveryContext.Provider value={{
      projectInfo, elements, trucks, plans, teams, forecastWeeks, projectId, loading,
      setProjectInfo, locate, locating, setElements, addElements, updateElement, deleteElement,
      addTruck, updateTruck, deleteTruck, deleteAllTrucks, addElementsToTruck, removeElementFromTruck,
      moveElementBetweenTrucks, updateTrucksBulk,
      getElementById, getTruckElements, getUnassignedElements, isElementAssigned, getTrucksForDate,
      addPlan, updatePlan, deletePlan,
      addTeam, updateTeam, deleteTeam,
      toggleForecastWeek, setForecastWeeksBulk, clearForecastWeeks, setForecastedTransports,
      setForecastPeriod,
      initialDate, compositionTabOpened, setCompositionTabOpened, savedViewMode, setSavedViewMode, savedCurrentDate, setSavedCurrentDate,
    }}>
      {children}
    </DeliveryContext.Provider>
  );
}

export function useDelivery() {
  const ctx = useContext(DeliveryContext);
  if (!ctx) throw new Error('useDelivery must be used within DeliveryProvider');
  return ctx;
}
