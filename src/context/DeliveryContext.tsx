import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { ProjectInfo, BeamElement, Truck, Plan, Team, DEFAULT_PROJECT_INFO, ForecastWeek, ForecastedTransport } from '@/types/delivery';
import { supabase } from '@/integrations/supabase/client';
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

export function DeliveryProvider({ children, projectId, token }: DeliveryProviderProps) {
  const [projectInfo, setProjectInfoState] = useState<ProjectInfo>(DEFAULT_PROJECT_INFO);
  const [elements, setElementsState] = useState<BeamElement[]>([]);
  const [trucks, setTrucksState] = useState<Truck[]>([]);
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
        const PROJECT_COLS = 'id, otp_number, site_name, client_name, site_address, conductor, subcontractor, contact_name, contact_phone, business_manager, design_manager, show_saturdays, show_sundays, database_complete, database_comment, supply_only, forecasted_transports, forecast_period_start, forecast_period_end';
        const { data: proj } = await (supabase.from as any)('projects').select(PROJECT_COLS).eq('id', projectId).single();
        if (proj) {
          setProjectInfoState({
            otpNumber: proj.otp_number || '', siteName: proj.site_name || '',
            clientName: proj.client_name || '', siteAddress: proj.site_address || '',
            conductor: proj.conductor || '', subcontractor: proj.subcontractor || '',
            contactName: proj.contact_name || '', contactPhone: proj.contact_phone || '',
            businessManager: (proj as any).business_manager || '',
            designManager: proj.design_manager ?? null,
            showSaturdays: proj.show_saturdays || false,
            showSundays: (proj as any).show_sundays || false,
            databaseComplete: (proj as any).database_complete || false,
            databaseComment: (proj as any).database_comment || '',
            supplyOnly: (proj as any).supply_only || false,
            forecastedTransports: ((proj as any).forecasted_transports as ForecastedTransport[]) || [],
            forecastPeriodStart: (proj as any).forecast_period_start ?? null,
            forecastPeriodEnd: (proj as any).forecast_period_end ?? null,
          });
        }

        // Paginated fetch to support up to 5000 elements (colonnes utiles uniquement)
        const PAGE_SIZE = 1000;
        const ELEMENT_COLS = 'id, repere, zone, product_type, section, length, weight, factory';
        const fetchElementsPage = (page: number) =>
          supabase.from('beam_elements').select(ELEMENT_COLS).eq('project_id', projectId)
            .order('id', { ascending: true }) // tri stable entre les pages
            .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

        // Les autres tables sont chargées en parallèle du premier lot d'éléments.
        const [firstElemsRes, trucksRes, plansRes, teamsRes, forecastRes] = await Promise.all([
          fetchElementsPage(0),
          supabase.from('trucks').select('id, number, date, time, element_ids, comment, team_id, transporter, handling_means, forced_category, forced_category_reason').eq('project_id', projectId),
          // pdf_data_url est volumineux : il est chargé après coup (voir plus bas)
          (supabase.from as any)('plans').select('id, name, zones, product_types, detected_reperes').eq('project_id', projectId),
          supabase.from('teams').select('id, project_id, name, sort_order').eq('project_id', projectId).order('sort_order'),
          (supabase.from as any)('forecast_weeks').select('id, project_id, year, week_number, team_index').eq('project_id', projectId),
        ]);

        let allElems: any[] = firstElemsRes.data || [];
        if (allElems.length === PAGE_SIZE) {
          let page = 1;
          let hasMore = true;
          while (hasMore) {
            const { data: batch } = await fetchElementsPage(page);
            if (!batch || batch.length === 0) { hasMore = false; } else {
              allElems = [...allElems, ...batch];
              page++;
              if (allElems.length >= 5000 || batch.length < PAGE_SIZE) hasMore = false;
            }
          }
        }
        if (allElems.length > 0) {
          setElementsState(allElems.map(e => ({
            id: e.id, repere: e.repere || '', zone: e.zone || '', productType: e.product_type || '',
            section: e.section || '', length: Number(e.length) || 0, weight: Number(e.weight) || 0, factory: e.factory || '',
          })));
        }

        const trks = trucksRes.data;
        if (trks) {
          setTrucksState(trks.map(t => ({
            id: t.id, number: t.number || '', date: t.date || '', time: t.time || '',
            elementIds: (t.element_ids as string[]) || [], comment: t.comment || '',
            teamId: (t as any).team_id || undefined,
            transporter: (t as any).transporter || undefined,
            handlingMeans: (t as any).handling_means as Record<string, string> || {},
            forcedCategory: (t as any).forced_category || undefined,
            forcedCategoryReason: (t as any).forced_category_reason || undefined,
          })));
        }

        const pls = plansRes.data as any[] | null;
        if (pls) {
          setPlansState(pls.map((p: any) => ({
            id: p.id, name: p.name || '', zones: (p.zones as string[]) || [],
            productTypes: (p.product_types as string[]) || [], detectedReperes: (p.detected_reperes as string[]) || [],
            pdfDataUrl: '',
          })));
          // Chargement différé des PDF (données lourdes) sans bloquer l'affichage
          if (pls.length > 0) {
            void (async () => {
              const { data: pdfs } = await (supabase.from as any)('plans').select('id, pdf_data_url').eq('project_id', projectId);
              if (pdfs) {
                const byId = new Map<string, string>((pdfs as any[]).map((p: any) => [p.id, p.pdf_data_url || '']));
                setPlansState(prev => prev.map(pl => byId.has(pl.id) ? { ...pl, pdfDataUrl: byId.get(pl.id) || '' } : pl));
              }
            })();
          }
        }

        // Load teams
        const tms = teamsRes.data;
        let firstTeamId: string;
        if (tms && tms.length > 0) {
          setTeamsState(tms.map(t => ({
            id: t.id, projectId: t.project_id, name: t.name, sortOrder: t.sort_order,
          })));
          firstTeamId = tms[0].id;
        } else {
          // Create default team if none exist
          const defaultTeam: Team = { id: crypto.randomUUID(), projectId, name: 'Équipe 1', sortOrder: 0 };
          await supabase.from('teams').insert({
            id: defaultTeam.id, project_id: projectId, name: defaultTeam.name, sort_order: 0,
          });
          setTeamsState([defaultTeam]);
          firstTeamId = defaultTeam.id;
        }

        // Load forecast weeks
        const fw = forecastRes.data;
        if (fw) {
          setForecastWeeksState((fw as any[]).map((s: any) => ({
            id: s.id, projectId: s.project_id, year: s.year, weekNumber: s.week_number,
            teamIndex: s.team_index ?? 0,
          })));
        }


        // Auto-assign unassigned trucks to first team (une seule requête groupée)
        if (trks) {
          const unassigned = trks.filter(t => !t.team_id);
          if (unassigned.length > 0) {
            const ids = unassigned.map(t => t.id);
            for (let i = 0; i < ids.length; i += 500) {
              await supabase.from('trucks').update({ team_id: firstTeamId }).in('id', ids.slice(i, i + 500));
            }
            setTrucksState(prev => prev.map(t => t.teamId ? t : { ...t, teamId: firstTeamId }));
          }
        }

      } catch (err: any) {
        toast.error('Erreur de chargement : ' + err.message);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [projectId]);

  // Realtime subscriptions
  useEffect(() => {
    const channel = supabase
      .channel(`project-${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects', filter: `id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          const p = payload.new as any;
          setProjectInfoState({
            otpNumber: p.otp_number || '', siteName: p.site_name || '',
            clientName: p.client_name || '', siteAddress: p.site_address || '',
            conductor: p.conductor || '', subcontractor: p.subcontractor || '',
            contactName: p.contact_name || '', contactPhone: p.contact_phone || '',
            businessManager: (p as any).business_manager || '',
            designManager: p.design_manager ?? null,
            showSaturdays: p.show_saturdays || false,
            showSundays: (p as any).show_sundays || false,
            databaseComplete: (p as any).database_complete || false,
            databaseComment: (p as any).database_comment || '',
            supplyOnly: (p as any).supply_only || false,
            forecastedTransports: ((p as any).forecasted_transports as ForecastedTransport[]) || [],
            forecastPeriodStart: (p as any).forecast_period_start ?? null,
            forecastPeriodEnd: (p as any).forecast_period_end ?? null,
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'beam_elements', filter: `project_id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const e = payload.new as any;
          setElementsState(prev => {
            if (prev.some(el => el.id === e.id)) return prev;
            return [...prev, { id: e.id, repere: e.repere || '', zone: e.zone || '', productType: e.product_type || '', section: e.section || '', length: Number(e.length) || 0, weight: Number(e.weight) || 0, factory: e.factory || '' }];
          });
        } else if (payload.eventType === 'UPDATE') {
          const e = payload.new as any;
          setElementsState(prev => prev.map(el => el.id === e.id ? { id: e.id, repere: e.repere || '', zone: e.zone || '', productType: e.product_type || '', section: e.section || '', length: Number(e.length) || 0, weight: Number(e.weight) || 0, factory: e.factory || '' } : el));
        } else if (payload.eventType === 'DELETE') {
          const e = payload.old as any;
          setElementsState(prev => prev.filter(el => el.id !== e.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trucks', filter: `project_id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const t = payload.new as any;
          setTrucksState(prev => {
            if (prev.some(tr => tr.id === t.id)) return prev;
            return [...prev, { id: t.id, number: t.number || '', date: t.date || '', time: t.time || '', elementIds: (t.element_ids as string[]) || [], comment: t.comment || '', teamId: t.team_id || undefined, transporter: (t as any).transporter || undefined, handlingMeans: (t as any).handling_means as Record<string, string> || {}, forcedCategory: (t as any).forced_category || undefined, forcedCategoryReason: (t as any).forced_category_reason || undefined }];
          });
        } else if (payload.eventType === 'UPDATE') {
          const t = payload.new as any;
          setTrucksState(prev => prev.map(tr => tr.id === t.id ? { id: t.id, number: t.number || '', date: t.date || '', time: t.time || '', elementIds: (t.element_ids as string[]) || [], comment: t.comment || '', teamId: t.team_id || undefined, transporter: (t as any).transporter || undefined, handlingMeans: (t as any).handling_means as Record<string, string> || {}, forcedCategory: (t as any).forced_category || undefined, forcedCategoryReason: (t as any).forced_category_reason || undefined } : tr));
        } else if (payload.eventType === 'DELETE') {
          const t = payload.old as any;
          setTrucksState(prev => prev.filter(tr => tr.id !== t.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `project_id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const p = payload.new as any;
          setPlansState(prev => {
            if (prev.some(pl => pl.id === p.id)) return prev;
            return [...prev, { id: p.id, name: p.name || '', zones: (p.zones as string[]) || [], productTypes: (p.product_types as string[]) || [], detectedReperes: (p.detected_reperes as string[]) || [], pdfDataUrl: p.pdf_data_url || '' }];
          });
        } else if (payload.eventType === 'UPDATE') {
          const p = payload.new as any;
          setPlansState(prev => prev.map(pl => pl.id === p.id ? { id: p.id, name: p.name || '', zones: (p.zones as string[]) || [], productTypes: (p.product_types as string[]) || [], detectedReperes: (p.detected_reperes as string[]) || [], pdfDataUrl: p.pdf_data_url || '' } : pl));
        } else if (payload.eventType === 'DELETE') {
          const p = payload.old as any;
          setPlansState(prev => prev.filter(pl => pl.id !== p.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams', filter: `project_id=eq.${projectId}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const t = payload.new as any;
          setTeamsState(prev => {
            if (prev.some(tm => tm.id === t.id)) return prev;
            return [...prev, { id: t.id, projectId: t.project_id, name: t.name, sortOrder: t.sort_order }].sort((a, b) => a.sortOrder - b.sortOrder);
          });
        } else if (payload.eventType === 'UPDATE') {
          const t = payload.new as any;
          setTeamsState(prev => prev.map(tm => tm.id === t.id ? { id: t.id, projectId: t.project_id, name: t.name, sortOrder: t.sort_order } : tm).sort((a, b) => a.sortOrder - b.sortOrder));
        } else if (payload.eventType === 'DELETE') {
          const t = payload.old as any;
          setTeamsState(prev => prev.filter(tm => tm.id !== t.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'forecast_weeks', filter: `project_id=eq.${projectId}` }, (payload) => {
        const mapRow = (s: any): ForecastWeek => ({
          id: s.id, projectId: s.project_id, year: s.year, weekNumber: s.week_number,
          teamIndex: s.team_index ?? 0,
        });
        if (payload.eventType === 'INSERT') {
          const s = payload.new as any;
          setForecastWeeksState(prev => prev.some(x => x.id === s.id) ? prev : [...prev, mapRow(s)]);
        } else if (payload.eventType === 'UPDATE') {
          const s = payload.new as any;
          setForecastWeeksState(prev => prev.map(x => x.id === s.id ? mapRow(s) : x));
        } else if (payload.eventType === 'DELETE') {
          const s = payload.old as any;
          setForecastWeeksState(prev => prev.filter(x => x.id !== s.id));
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [projectId]);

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
    setTrucksState(prev => {
      const updated = prev.map(t => ({ ...t, elementIds: t.elementIds.filter(eid => eid !== id) }));
      updated.forEach(t => {
        if (prev.find(pt => pt.id === t.id)?.elementIds.includes(id)) {
          supabase.from('trucks').update({ element_ids: t.elementIds }).eq('id', t.id);
        }
      });
      return updated;
    });
    await supabase.from('beam_elements').delete().eq('id', id);
  }, []);

  const addTruck = useCallback(async (truck: Truck) => {
    setTrucksState(prev => [...prev, truck]);
    await supabase.from('trucks').insert({
      id: truck.id, project_id: projectId, number: truck.number,
      date: truck.date, time: truck.time, element_ids: truck.elementIds,
      comment: truck.comment || '', team_id: truck.teamId || null,
      transporter: truck.transporter || '',
      handling_means: truck.handlingMeans || {},
    } as any);
  }, [projectId]);

  const updateTruck = useCallback(async (id: string, updates: Partial<Truck>) => {
    setTrucksState(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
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
    await supabase.from('trucks').update(dbUpdates).eq('id', id);
  }, []);

  const deleteTruck = useCallback(async (id: string) => {
    setTrucksState(prev => prev.filter(t => t.id !== id));
    await supabase.from('trucks').delete().eq('id', id);
  }, []);

  const deleteAllTrucks = useCallback(async () => {
    setTrucksState([]);
    await supabase.from('trucks').delete().eq('project_id', projectId);
  }, [projectId]);

  const addElementsToTruck = useCallback(async (truckId: string, elementIds: string[]) => {
    let newElementIds: string[] = [];
    let hadForced = false;
    setTrucksState(prev => {
      const updated = prev.map(t => {
        if (t.id !== truckId) return t;
        if (t.forcedCategory) hadForced = true;
        return { ...t, elementIds: [...new Set([...t.elementIds, ...elementIds])], forcedCategory: undefined, forcedCategoryReason: undefined };
      });
      const truck = updated.find(t => t.id === truckId);
      if (truck) newElementIds = truck.elementIds;
      return updated;
    });
    await supabase.from('trucks').update({ element_ids: newElementIds, forced_category: null, forced_category_reason: null } as any).eq('id', truckId);
    if (hadForced) toast.warning('La catégorie forcée a été réinitialisée suite à la modification des produits');
  }, []);

  const removeElementFromTruck = useCallback(async (truckId: string, elementId: string) => {
    let newElementIds: string[] = [];
    let hadForced = false;
    setTrucksState(prev => {
      const updated = prev.map(t => {
        if (t.id !== truckId) return t;
        if (t.forcedCategory) hadForced = true;
        return { ...t, elementIds: t.elementIds.filter(eid => eid !== elementId), forcedCategory: undefined, forcedCategoryReason: undefined };
      });
      const truck = updated.find(t => t.id === truckId);
      if (truck) newElementIds = truck.elementIds;
      return updated;
    });
    await supabase.from('trucks').update({ element_ids: newElementIds, forced_category: null, forced_category_reason: null } as any).eq('id', truckId);
    if (hadForced) toast.warning('La catégorie forcée a été réinitialisée suite à la modification des produits');
  }, []);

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
    // Unassign trucks from this team
    setTrucksState(prev => {
      const updated = prev.map(t => t.teamId === id ? { ...t, teamId: undefined } : t);
      updated.filter(t => t.teamId === undefined && prev.find(pt => pt.id === t.id)?.teamId === id)
        .forEach(t => supabase.from('trucks').update({ team_id: null } as any).eq('id', t.id));
      return updated;
    });
    await supabase.from('teams').delete().eq('id', id);
  }, []);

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
    const parseDateLocal = (dateStr: string) => {
      const [year, month, day] = dateStr.slice(0, 10).split('-').map(Number);
      const date = new Date(year, month - 1, day);
      date.setHours(0, 0, 0, 0);
      return date;
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const trucksWithDate = trucks.filter(t => typeof t.date === 'string' && t.date.trim() !== '');
    if (trucksWithDate.length === 0) return new Date(today);

    const firstTruckDate = trucksWithDate
      .map(t => parseDateLocal(t.date))
      .reduce((min, date) => (date.getTime() < min.getTime() ? date : min));

    return firstTruckDate.getTime() > today.getTime() ? firstTruckDate : new Date(today);
  }, [trucks]);

  return (
    <DeliveryContext.Provider value={{
      projectInfo, elements, trucks, plans, teams, forecastWeeks, projectId, loading,
      setProjectInfo, setElements, addElements, updateElement, deleteElement,
      addTruck, updateTruck, deleteTruck, deleteAllTrucks, addElementsToTruck, removeElementFromTruck,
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
