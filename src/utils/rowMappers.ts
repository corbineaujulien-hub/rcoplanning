import type { HistoryEntry } from '@/utils/planningHistory';
import type { UserAccount } from '@/utils/userActivity';
import type { FactoryDistance } from '@/utils/location';
import { BeamElement, ForecastedTransport, ForecastWeek, Plan, ProjectInfo, Team, Truck } from '@/types/delivery';

// Conversions « ligne de la base → objet de l'application ».
// Chaque conversion n'existe qu'ici : une nouvelle colonne s'ajoute à un seul endroit
// (chargement, mises à jour en direct, archives et sauvegardes).

export const TRUCK_COLUMNS = 'id, number, date, time, element_ids, comment, team_id, transporter, handling_means, forced_category, forced_category_reason';
export const ELEMENT_COLUMNS = 'id, repere, zone, product_type, section, length, weight, factory';
export const PROJECT_INFO_COLUMNS = 'id, otp_number, site_name, client_name, site_address, conductor, subcontractor, contact_name, contact_phone, business_manager, design_manager, show_saturdays, show_sundays, database_complete, database_comment, supply_only, forecasted_transports, forecast_period_start, forecast_period_end, latitude, longitude, geocode_source, geocoded_at';
export const FORECAST_WEEK_COLUMNS = 'id, project_id, year, week_number, team_index';
export const TEAM_COLUMNS = 'id, project_id, name, sort_order';
export const DISTANCE_COLUMNS = 'factory_code, distance_km, duration_min, computed_at';
export const HISTORY_COLUMNS = 'id, truck_number, action, old_value, new_value, batch_id, user_email, created_at';

export function truckFromRow(t: any): Truck {
  return {
    id: t.id, number: t.number || '', date: t.date || '', time: t.time || '',
    elementIds: (t.element_ids as string[]) || [], comment: t.comment || '',
    teamId: t.team_id || undefined,
    transporter: t.transporter || undefined,
    handlingMeans: (t.handling_means as Record<string, string>) || {},
    forcedCategory: t.forced_category || undefined,
    forcedCategoryReason: t.forced_category_reason || undefined,
  };
}

export function elementFromRow(e: any): BeamElement {
  return {
    id: e.id, repere: e.repere || '', zone: e.zone || '', productType: e.product_type || '',
    section: e.section || '', length: Number(e.length) || 0, weight: Number(e.weight) || 0,
    factory: e.factory || '',
  };
}

export function projectInfoFromRow(p: any): ProjectInfo {
  return {
    otpNumber: p.otp_number || '', siteName: p.site_name || '', clientName: p.client_name || '',
    siteAddress: p.site_address || '', conductor: p.conductor || '', subcontractor: p.subcontractor || '',
    contactName: p.contact_name || '', contactPhone: p.contact_phone || '',
    businessManager: p.business_manager || '',
    designManager: p.design_manager ?? null,
    showSaturdays: !!p.show_saturdays, showSundays: !!p.show_sundays,
    databaseComplete: !!p.database_complete, databaseComment: p.database_comment || '',
    supplyOnly: !!p.supply_only,
    forecastedTransports: (p.forecasted_transports as ForecastedTransport[]) || [],
    forecastPeriodStart: p.forecast_period_start ?? null,
    forecastPeriodEnd: p.forecast_period_end ?? null,
    latitude: p.latitude ?? null,
    longitude: p.longitude ?? null,
    geocodeSource: p.geocode_source ?? null,
    geocodedAt: p.geocoded_at ?? null,
  };
}

export function forecastWeekFromRow(s: any): ForecastWeek {
  return { id: s.id, projectId: s.project_id, year: s.year, weekNumber: s.week_number, teamIndex: s.team_index ?? 0 };
}

export function teamFromRow(t: any): Team {
  return { id: t.id, projectId: t.project_id, name: t.name, sortOrder: t.sort_order };
}

/** Plan sans son PDF (volumineux, chargé à part) sauf si la ligne le contient. */
export function planFromRow(p: any): Plan {
  return {
    id: p.id, name: p.name || '', zones: (p.zones as string[]) || [],
    productTypes: (p.product_types as string[]) || [], detectedReperes: (p.detected_reperes as string[]) || [],
    pdfDataUrl: p.pdf_data_url || '',
  };
}

export function historyEntryFromRow(h: any): HistoryEntry {
  return {
    id: h.id, truckNumber: h.truck_number || '', action: h.action,
    oldValue: h.old_value ?? null, newValue: h.new_value ?? null,
    batchId: h.batch_id ?? null, userEmail: h.user_email || '', createdAt: h.created_at,
  };
}

export function distanceFromRow(d: any): FactoryDistance {
  return { factoryCode: d.factory_code, distanceKm: Number(d.distance_km), durationMin: Number(d.duration_min), computedAt: d.computed_at };
}

export function userAccountFromRow(a: any): UserAccount {
  return {
    userId: a.user_id, email: a.email || '', createdAt: a.created_at,
    lastSignInAt: a.last_sign_in_at ?? null, lastSeenAt: a.last_seen_at ?? null,
  };
}
