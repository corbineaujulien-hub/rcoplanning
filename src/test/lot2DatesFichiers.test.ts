import { describe, expect, it } from 'vitest';
import {
  parseLocalDate, toLocalISODate, formatDateFR, formatDateTimeFR, formatDateLongFR, formatMonthFR,
  formatDateFichier, excelDateSerial, writeExcelDateCell,
} from '@/utils/dates';
import { isNonWorkingDay, addWorkingDays, countWorkingDays, firstWorkingDayFrom, visibleWeekDays } from '@/utils/workingDays';
import { cleanFileName, buildFileName, fileSuffix, reimportFileName, FILE_SUFFIXES } from '@/utils/fileNames';

const d = parseLocalDate;
const iso = toLocalISODate;

describe('Lecture et écriture des dates (fuseau Europe/Paris)', () => {
  it('lit les jours de changement d’heure à minuit, heure locale', () => {
    ['2026-03-29', '2026-10-25'].forEach(text => {
      const date = d(text);
      expect([date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()])
        .toEqual([...text.split('-').map(Number), 0]);
      expect(iso(date)).toBe(text);
    });
  });
  it('écrit le bon jour quelle que soit l’heure, y compris les nuits de changement d’heure', () => {
    expect(iso(new Date(2026, 2, 29, 0, 30))).toBe('2026-03-29');
    expect(iso(new Date(2026, 2, 29, 23, 30))).toBe('2026-03-29');
    expect(iso(new Date(2026, 9, 25, 0, 30))).toBe('2026-10-25');
    expect(iso(new Date(2026, 9, 25, 23, 30))).toBe('2026-10-25');
  });
  it('relit à l’identique tous les jours de 2026', () => {
    for (let n = 0; n < 365; n++) {
      const text = iso(new Date(2026, 0, 1 + n));
      expect(iso(d(text))).toBe(text);
    }
    expect(iso(new Date(2026, 0, 365))).toBe('2026-12-31');
  });
  it('accepte un horodatage et refuse un texte invalide', () => {
    expect(iso(d('2026-10-25T00:00:00+00:00'))).toBe('2026-10-25');
    expect(isNaN(d('').getTime())).toBe(true);
    expect(iso(d('pas une date'))).toBe('');
  });
});

describe('Formats de date', () => {
  it('JJ/MM/AAAA à l’écran', () => {
    expect(formatDateFR('2026-03-29')).toBe('29/03/2026');
    expect(formatDateFR(d('2026-10-25'))).toBe('25/10/2026');
    expect(formatDateFR('')).toBe('');
    expect(formatDateTimeFR(new Date(2026, 9, 25, 8, 5))).toBe('25/10/2026 08:05');
  });
  it('libellé long avec majuscule', () => {
    expect(formatDateLongFR('2026-01-05')).toBe('Lundi 05 janvier 2026');
    expect(formatDateLongFR('2026-03-29')).toBe('Dimanche 29 mars 2026');
    expect(formatDateLongFR('2026-10-25')).toBe('Dimanche 25 octobre 2026');
  });
  it('mois et date de nom de fichier', () => {
    expect(formatMonthFR(d('2026-01-05'))).toBe('janvier 2026');
    expect(formatMonthFR(d('2026-01-05'), { capitalize: true })).toBe('Janvier 2026');
    expect(formatMonthFR(d('2026-01-05'), { short: true })).toBe('janv. 2026');
    expect(formatDateFichier('2026-09-21')).toBe('21-09-2026');
  });
});

describe('Dates Excel', () => {
  it('21/09/2026 → numéro de série 46286', () => {
    expect(excelDateSerial('2026-09-21')).toBe(46286);
    expect(excelDateSerial(new Date(2026, 8, 21, 23, 59))).toBe(46286);
    expect(excelDateSerial('2026-03-30') - excelDateSerial('2026-03-29')).toBe(1);
    expect(excelDateSerial('2026-10-26') - excelDateSerial('2026-10-25')).toBe(1);
  });
  it('writeExcelDateCell écrit une vraie date et conserve le style', () => {
    const sheet: Record<string, any> = { I2: { t: 's', v: '', s: { font: { bold: true } } }, I3: { t: 's', v: '' } };
    writeExcelDateCell(sheet, 'I2', '2026-09-21');
    expect(sheet.I2).toEqual({ t: 'n', v: 46286, z: 'DD/MM/YYYY', s: { font: { bold: true }, numFmt: 'DD/MM/YYYY' } });
    writeExcelDateCell(sheet, 'I3', '');
    expect(sheet.I3).toEqual({ t: 's', v: '' });
  });
});

describe('Jours ouvrés', () => {
  it('décalage d’un jour ouvré depuis un vendredi, sans et avec samedis', () => {
    const friday = d('2026-06-05');
    expect(iso(addWorkingDays(friday, 1))).toBe('2026-06-08');
    expect(iso(addWorkingDays(friday, 1, { showSaturdays: true }))).toBe('2026-06-06');
    expect(iso(addWorkingDays(friday, 2, { showSaturdays: true }))).toBe('2026-06-08');
    expect(iso(addWorkingDays(friday, 2, { showSaturdays: true, showSundays: true }))).toBe('2026-06-07');
    expect(iso(addWorkingDays(d('2026-06-08'), -1))).toBe('2026-06-05');
  });
  it('veille de l’Ascension : le jeudi 14/05/2026 est sauté', () => {
    expect(isNonWorkingDay(d('2026-05-13'))).toBe(false);
    expect(isNonWorkingDay(d('2026-05-14'))).toBe(true);
    expect(isNonWorkingDay(d('2026-05-14'), { showSaturdays: true, showSundays: true })).toBe(true);
    expect(iso(addWorkingDays(d('2026-05-13'), 1))).toBe('2026-05-15');
    expect(countWorkingDays(d('2026-05-13'), d('2026-05-18'))).toBe(2);
    expect(countWorkingDays(d('2026-05-18'), d('2026-05-13'))).toBe(-2);
    expect(iso(firstWorkingDayFrom(d('2026-05-14')))).toBe('2026-05-15');
  });
  it('jours ouvrés standard : samedi et dimanche non travaillés par défaut', () => {
    expect(isNonWorkingDay(d('2026-06-06'))).toBe(true);
    expect(isNonWorkingDay(d('2026-06-07'))).toBe(true);
    expect(isNonWorkingDay(d('2026-06-06'), { showSaturdays: true })).toBe(false);
  });
  it('jours affichés dans les calendriers', () => {
    expect(visibleWeekDays().labels).toEqual(['Lun', 'Mar', 'Mer', 'Jeu', 'Ven']);
    const all = visibleWeekDays({ showSaturdays: true, showSundays: true });
    expect(all.labels).toEqual(['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']);
    expect(all.count).toBe(7);
    const week = [1, 2, 3, 4, 5, 6, 7].map(n => new Date(2026, 5, n));
    expect(visibleWeekDays().filter(week).map(iso)).toEqual(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05']);
    expect(visibleWeekDays({ showSaturdays: true }).filter(week)).toHaveLength(6);
  });
});

describe('Noms de fichiers', () => {
  it('nettoyage unique : majuscules, accents convertis, espaces en « _ », reste supprimé', () => {
    expect(cleanFileName('École Jean Macé')).toBe('ECOLE_JEAN_MACE');
    expect(cleanFileName('Lot A/B  n°2 (ext.)')).toBe('LOT_AB_N2_EXT');
    expect(cleanFileName(' çà & là / Œuvre ')).toBe('CA_LA_OEUVRE');
    expect(cleanFileName('', 'CHANTIER')).toBe('CHANTIER');
    expect(cleanFileName(cleanFileName('École Jean Macé'))).toBe('ECOLE_JEAN_MACE');
  });
  it('même nom de chantier pour tous les exports', () => {
    const chantier = 'École Jean Macé';
    const week = [{ weekNumber: 5, year: 2026 }];
    expect(buildFileName({ type: 'planning', chantier, weeks: week, extension: 'pdf' })).toBe('planning_ECOLE_JEAN_MACE_S05_2026.pdf');
    expect(buildFileName({ type: 'planning', chantier, weeks: week, extension: 'xlsx' })).toBe('planning_ECOLE_JEAN_MACE_S05_2026.xlsx');
    expect(buildFileName({ type: 'base_donnees', chantier, date: '2026-09-21', extension: 'xlsx' })).toBe('base_donnees_ECOLE_JEAN_MACE_21-09-2026.xlsx');
    expect(buildFileName({ type: 'archive', chantier, date: '2026-09-21', extension: 'zip' })).toBe('archive_ECOLE_JEAN_MACE_21-09-2026.zip');
    expect(reimportFileName(chantier)).toBe('Reimport_ECOLE_JEAN_MACE.json');
    expect(reimportFileName('Lot A/B')).toBe('Reimport_LOT_AB.json');
    expect(reimportFileName('')).toBe('Reimport_CHANTIER.json');
  });
  it('multi-semaines : année ISO de la première semaine exportée', () => {
    const weeks = [{ weekNumber: 2, year: 2027 }, { weekNumber: 52, year: 2026 }, { weekNumber: 53, year: 2026 }];
    expect(buildFileName({ type: 'planning', chantier: 'Tecofi', weeks, extension: 'pdf' })).toBe('planning_TECOFI_S52-S02_2026.pdf');
  });
  it('suffixes usine, transporteur, produit et équipe', () => {
    expect(fileSuffix(['Coulounieix', 'Trans. Dupré'])).toBe('COULOUNIEIX_TRANS_DUPRE');
    expect(fileSuffix([])).toBe('');
    expect(buildFileName({
      type: 'planning', chantier: 'Tecofi', weeks: [{ weekNumber: 5, year: 2026 }],
      suffixes: [fileSuffix(['COU', FILE_SUFFIXES.sansTransporteur])], equipe: 'Équipe 2', extension: 'xlsx',
    })).toBe('planning_TECOFI_S05_2026_COU_SANS_TRANSPORTEUR_EQUIPE_2.xlsx');
    expect(buildFileName({ type: 'planning_charge', periode: ['2026-11-01', '2027-11-30'], suffixes: ['Prédalles'], extension: 'pdf' }))
      .toBe('planning_charge_01-11-2026_30-11-2027_PREDALLES.pdf');
  });
  it('les sauvegardes gardent une date AAAA-MM-JJ', () => {
    expect(buildFileName({ type: 'sauvegarde_RCO', date: '2026-12-23', dateStyle: 'sauvegarde', extension: 'zip' })).toBe('sauvegarde_RCO_2026-12-23.zip');
    expect(buildFileName({ type: 'tableau_bord_ADV', date: '2026-12-23', extension: 'xlsx' })).toBe('tableau_bord_ADV_23-12-2026.xlsx');
  });
});
