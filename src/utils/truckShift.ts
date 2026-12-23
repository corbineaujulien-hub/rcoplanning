import { addHours, format } from 'date-fns';
import { parseLocalDate, toLocalISODate } from './dates';
import { addWorkingDays, isNonWorkingDay, WeekendOptions } from './workingDays';

export type ShiftUnit = 'weeks' | 'days' | 'hours';

export interface TruckDateChange { id: string; date?: string; time?: string }

interface ShiftableTruck { id: string; date: string; time: string }

/**
 * Règle du bouton « Décaler » : nouvelles date et heure de chaque camion.
 * Jours et semaines (5 jours ouvrés) sautent les jours non travaillés du chantier ;
 * un décalage en heures qui tombe un jour non travaillé est reporté au jour travaillé suivant.
 */
export function computeShiftedTrucks(trucks: ShiftableTruck[], unit: ShiftUnit, value: number, options: WeekendOptions = {}): TruckDateChange[] {
  return trucks.map(truck => {
    const baseDate = parseLocalDate(truck.date);
    if (unit === 'weeks') return { id: truck.id, date: toLocalISODate(addWorkingDays(baseDate, value * 5, options)) };
    if (unit === 'days') return { id: truck.id, date: toLocalISODate(addWorkingDays(baseDate, value, options)) };
    const [h, m] = truck.time.split(':').map(Number);
    const shifted = addHours(new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), h, m), value);
    const finalDate = new Date(shifted);
    while (isNonWorkingDay(finalDate, options)) finalDate.setDate(finalDate.getDate() + 1);
    return { id: truck.id, date: toLocalISODate(finalDate), time: format(shifted, 'HH:mm') };
  });
}
