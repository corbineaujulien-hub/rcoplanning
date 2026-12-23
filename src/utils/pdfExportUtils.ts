import jsPDF from 'jspdf';
import { getISOWeekAndYear } from '@/utils/isoWeek';
import { getProjectInfoDisplayCDT } from '@/utils/supplyOnly';
import { BeamElement, TransportCategory, TRANSPORT_CATEGORIES, ProjectInfo } from '@/types/delivery';
import { getTransportCategory, getTruckWeight, getTruckMaxLength, getTruckFactories, getTruckZones, getFactoryColor, getEffectiveCategory } from '@/utils/transportUtils';
import { format, parseISO, startOfWeek, endOfWeek } from 'date-fns';
import { fr } from 'date-fns/locale';

interface TruckData {
  id: string;
  number: string;
  date: string;
  time: string;
  comment?: string;
  transporter?: string;
  handlingMeans?: Record<string, string>;
  forcedCategory?: TransportCategory;
  forcedCategoryReason?: string;
  teamId?: string;
}

interface PdfContext {
  pdf: jsPDF;
  y: number;
  pageWidth: number;
  pageHeight: number;
  margin: number;
  usableWidth: number;
  logoData: string | null;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.substring(0, 2), 16), parseInt(h.substring(2, 4), 16), parseInt(h.substring(4, 6), 16)];
}

function ensureSpace(ctx: PdfContext, needed: number): void {
  if (ctx.y + needed > ctx.pageHeight - ctx.margin) {
    ctx.pdf.addPage();
    ctx.y = ctx.margin;
  }
}

function drawRoundedRect(pdf: jsPDF, x: number, y: number, w: number, h: number, r: number, fillColor?: string, strokeColor?: string) {
  if (fillColor) {
    pdf.setFillColor(...hexToRgb(fillColor));
  }
  if (strokeColor) {
    pdf.setDrawColor(...hexToRgb(strokeColor));
    pdf.setLineWidth(0.3);
  }
  const mode = fillColor && strokeColor ? 'FD' : fillColor ? 'F' : 'S';
  pdf.roundedRect(x, y, w, h, r, r, mode);
}

function drawBadge(ctx: PdfContext, x: number, y: number, text: string, bg: string, textColor: string = '#ffffff', fontSize: number = 7): { w: number; h: number } {
  const { pdf } = ctx;
  pdf.setFontSize(fontSize);
  pdf.setFont('helvetica', 'bold');
  const tw = pdf.getTextWidth(text);
  const padX = 3;
  const padY = 2;
  const w = tw + padX * 2;
  const h = fontSize * 0.4 + padY * 2;
  drawRoundedRect(pdf, x, y, w, h, 1.5, bg);
  pdf.setTextColor(...hexToRgb(textColor));
  pdf.text(text, x + padX, y + padY + fontSize * 0.3);
  return { w, h };
}

function getCatBorderColor(cat: TransportCategory): string {
  return cat === 'standard' ? '#22c55e' : cat === 'cat1' ? '#eab308' : cat === 'cat2' ? '#f97316' : '#ef4444';
}

function groupByType(els: BeamElement[]): Record<string, BeamElement[]> {
  const groups: Record<string, BeamElement[]> = {};
  els.forEach(el => {
    if (!groups[el.productType]) groups[el.productType] = [];
    groups[el.productType].push(el);
  });
  return groups;
}

function normalizeTeamForFilename(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

function drawHeader(ctx: PdfContext, projectInfo: ProjectInfo, weekNumber: number, weekLabel: string, teamLabel?: string) {
  const { pdf, margin, usableWidth } = ctx;

  if (ctx.logoData) {
    try {
      pdf.addImage(ctx.logoData, 'PNG', margin, ctx.y, 36, 12);
    } catch { /* ignore */ }
  }

  pdf.setFontSize(12);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 58, 95);
  const baseTitle = projectInfo.siteName
    ? `${projectInfo.siteName} — RECTOR – Semaine ${weekNumber}`
    : `RECTOR – Semaine ${weekNumber}`;
  const titleText = teamLabel ? `${baseTitle} – ${teamLabel}` : baseTitle;
  const titleW = pdf.getTextWidth(titleText);
  pdf.text(titleText, margin + (usableWidth - titleW) / 2, ctx.y + 8);

  pdf.setFontSize(7);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  const dateStr = `Édité le ${format(new Date(), 'dd/MM/yyyy', { locale: fr })}`;
  pdf.text(dateStr, margin + usableWidth - pdf.getTextWidth(dateStr), ctx.y + 8);

  ctx.y += 13;

  pdf.setFontSize(7);
  const leftParts: string[] = [];
  if (projectInfo.otpNumber) leftParts.push(`OTP: ${projectInfo.otpNumber}`);
  if (projectInfo.siteName) leftParts.push(projectInfo.siteName);
  if (projectInfo.siteAddress) leftParts.push(projectInfo.siteAddress);
  if (projectInfo.clientName) leftParts.push(`Client: ${projectInfo.clientName}`);

  const rightParts: string[] = [];
  if (projectInfo.supplyOnly) {
    rightParts.push(`Conducteur: ${getProjectInfoDisplayCDT(projectInfo)}`);
    rightParts.push('Poseur: Fourniture seule');
  } else {
    if (projectInfo.conductor) rightParts.push(`Conducteur: ${projectInfo.conductor}`);
    if (projectInfo.subcontractor) rightParts.push(`Poseur: ${projectInfo.subcontractor}`);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(50, 50, 50);
  const leftText = leftParts.join(' | ');
  pdf.text(leftText, margin, ctx.y + 3, { maxWidth: usableWidth * 0.6 });

  const rightText = rightParts.join(' | ');
  const rtW = pdf.getTextWidth(rightText);
  pdf.text(rightText, margin + usableWidth - rtW, ctx.y + 3);

  ctx.y += 6;

  pdf.setDrawColor(30, 58, 95);
  pdf.setLineWidth(0.4);
  pdf.line(margin, ctx.y, margin + usableWidth, ctx.y);
  ctx.y += 2;
}

function drawDayHeader(ctx: PdfContext, date: string, truckCount: number) {
  ensureSpace(ctx, 8);
  const { pdf, margin, usableWidth } = ctx;
  drawRoundedRect(pdf, margin, ctx.y, usableWidth, 6, 1, '#1e3a5f');
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(255, 255, 255);
  const dayLabel = format(parseISO(date), 'EEEE dd MMMM yyyy', { locale: fr });
  const capitalDay = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
  pdf.text(`${capitalDay} — ${truckCount} camion${truckCount > 1 ? 's' : ''}`, margin + 3, ctx.y + 4.2);
  ctx.y += 7.5;
}

function drawSummary(
  ctx: PdfContext,
  weekNumber: number,
  truckCount: number,
  totalProducts: number,
  weekProductCounts: Record<string, number>,
  weekWeight: number,
  totalSiteWeight: number,
  cumulativeWeight: number,
  cumulativeByType?: Record<string, number>,
  totalByType?: Record<string, number>
) {
  const productTypeCount = Object.keys(weekProductCounts).length;
  const cumulativeTypeCount = cumulativeByType ? Object.keys(cumulativeByType).length : 0;
  const maxSubLines = Math.max(productTypeCount, cumulativeTypeCount);
  const productSubHeight = maxSubLines * 3.5;
  const boxH = Math.max(14, 12 + productSubHeight);
  const totalH = 8 + boxH + 4;

  ensureSpace(ctx, totalH);
  const { pdf, margin, usableWidth } = ctx;

  drawRoundedRect(pdf, margin, ctx.y, usableWidth, totalH, 2, '#ffffff', '#e2e8f0');
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 58, 95);
  pdf.text(`Récapitulatif semaine ${weekNumber}`, margin + 4, ctx.y + 5);

  const colW = (usableWidth - 8) / 5;
  const colY = ctx.y + 8;
  const labels = ['Camions livrés', 'Produits livrés', 'Tonnage semaine', 'Avancement hebdo', 'Avancement cumulé'];
  const values = [
    `${truckCount}`,
    `${totalProducts}`,
    `${weekWeight.toFixed(2)} t`,
    `${totalSiteWeight > 0 ? ((weekWeight / totalSiteWeight) * 100).toFixed(1) : '0'} %`,
    `${totalSiteWeight > 0 ? ((cumulativeWeight / totalSiteWeight) * 100).toFixed(1) : '0'} %`,
  ];

  labels.forEach((label, i) => {
    const cx = margin + 4 + i * colW;
    drawRoundedRect(pdf, cx, colY, colW - 2, boxH, 1.5, '#f1f5f9');
    pdf.setFontSize(6);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, cx + 2, colY + 4);
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(30, 41, 59);
    pdf.text(values[i], cx + 2, colY + 10);

    if (i === 1) {
      let subY = colY + 13;
      pdf.setFontSize(5.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(80, 80, 80);
      Object.entries(weekProductCounts).forEach(([type, count]) => {
        pdf.text(`${count}× ${type}`, cx + 2, subY);
        subY += 3.5;
      });
    }

    if (i === 4 && cumulativeByType && totalByType) {
      let subY = colY + 13;
      pdf.setFontSize(5.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(80, 80, 80);
      Object.entries(cumulativeByType).forEach(([type, cumW]) => {
        const total = totalByType[type] || 0;
        const pct = total > 0 ? Math.round((cumW / total) * 100) : 0;
        pdf.text(`${type} : ${pct}%`, cx + 2, subY);
        subY += 3.5;
      });
    }
  });

  ctx.y += totalH + 2;
}

async function loadLogoAsBase64(): Promise<string | null> {
  try {
    const response = await fetch('/logo.png');
    if (!response.ok) return null;
    const blob = await response.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface WeekExportData {
  weekNumber: number;
  year: number;
  trucks: TruckData[];
  getTruckElements: (id: string) => BeamElement[];
  projectInfo: ProjectInfo;
  totalSiteWeight: number;
  cumulativeWeight: number;
  cumulativeByType?: Record<string, number>;
  totalByType?: Record<string, number>;
  factorySuffix?: string;
  teamLabel?: string;
}

function estimateTruckHeight(els: BeamElement[], hasComment: boolean, columnWidth: number, hasTransporter: boolean = false, handlingMeans?: Record<string, string>): number {
  const grouped = groupByType(els);
  let repereLineCount = 0;
  const availW = columnWidth - 5;
  Object.values(grouped).forEach(typeEls => {
    const perLine = Math.max(1, Math.floor(availW / 10));
    repereLineCount += Math.ceil(typeEls.length / perLine) || 1;
  });
  const typeHeaders = Object.keys(grouped).length;
  const factories = getTruckFactories(els);
  const handlingLines = handlingMeans ? factories.filter(f => handlingMeans[f]).length : 0;
  return 6 + 5 + (typeHeaders * 3 + repereLineCount * 4) + (hasComment ? 5.5 : 0) + 3 + 3 + (handlingLines > 0 ? handlingLines * 3.5 + 1 : 0);
}

function drawTruckCard(ctx: PdfContext, truck: TruckData, els: BeamElement[], columnWidth: number, startX: number, startY: number): number {
  const { pdf } = ctx;
  const cat = getEffectiveCategory(truck as any, els);
  const catInfo = TRANSPORT_CATEGORIES[cat];
  const weight = getTruckWeight(els);
  const maxLen = getTruckMaxLength(els);
  const factories = getTruckFactories(els);
  const zones = getTruckZones(els);
  const borderColor = getCatBorderColor(cat);

  const cardHeight = estimateTruckHeight(els, !!truck.comment?.trim(), columnWidth, !!truck.transporter?.trim(), truck.handlingMeans);

  const cardX = startX;
  const cardW = columnWidth;
  const cardY = startY;
  const borderW = 1;

  drawRoundedRect(pdf, cardX, cardY, cardW, cardHeight, 1.5, '#ffffff', '#d1d5db');
  pdf.setFillColor(...hexToRgb(borderColor));
  pdf.rect(cardX, cardY + 0.8, borderW, cardHeight - 1.6, 'F');

  let x = cardX + borderW + 2;
  let y = cardY + 1.5;

  const numBadge = drawBadge(ctx, x, y, `${truck.number} — ${truck.time}`, '#1e3a5f', '#ffffff', 7);
  x += numBadge.w + 2;
  const catBadge = drawBadge(ctx, x, y, catInfo.label, borderColor, '#ffffff', 5.5);
  x += catBadge.w + 2;
  factories.forEach(f => {
    if (x + 10 > cardX + cardW - 2) { x = cardX + borderW + 2; y += numBadge.h + 0.5; }
    const fb = drawBadge(ctx, x, y, f, getFactoryColor(f), '#ffffff', 5.5);
    x += fb.w + 1.5;
  });
  if (zones.length > 0) {
    zones.forEach(z => {
      if (x + 10 > cardX + cardW - 2) { x = cardX + borderW + 2; y += numBadge.h + 0.5; }
      const zb = drawBadge(ctx, x, y, z, '#e2e8f0', '#334155', 5);
      x += zb.w + 1.5;
    });
  }
  y += numBadge.h + 1;

  x = cardX + borderW + 2;
  pdf.setFontSize(6);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Poids : ', x, y + 3.2);
  x += pdf.getTextWidth('Poids : ');
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 41, 59);
  const weightVal = `${weight.toFixed(2)} t`;
  pdf.text(weightVal, x, y + 3.2);
  x += pdf.getTextWidth(weightVal) + 1.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(180, 180, 180);
  pdf.text('|', x, y + 3.2);
  x += 2;

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Long. max : ', x, y + 3.2);
  x += pdf.getTextWidth('Long. max : ');
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(30, 41, 59);
  const lenVal = `${maxLen.toFixed(2)} m`;
  pdf.text(lenVal, x, y + 3.2);
  x += pdf.getTextWidth(lenVal) + 1.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(180, 180, 180);
  pdf.text('|', x, y + 3.2);
  x += 2;

  const counts = els.reduce((acc: Record<string, number>, el) => { acc[el.productType] = (acc[el.productType] || 0) + 1; return acc; }, {});
  Object.entries(counts).forEach(([type, count]) => {
    if (x + 12 > cardX + cardW - 2) { x = cardX + borderW + 2; y += 4; }
    const cb = drawBadge(ctx, x, y + 0.5, `${count}× ${type}`, '#e2e8f0', '#334155', 5);
    x += cb.w + 1.5;
  });
  if (truck.transporter?.trim()) {
    if (x + 20 > cardX + cardW - 2) { x = cardX + borderW + 2; y += 4; }
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(180, 180, 180);
    pdf.text('|', x, y + 3.2);
    x += 2;
    pdf.setFontSize(5.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(249, 115, 22);
    pdf.text(truck.transporter.trim(), x, y + 3.2, { maxWidth: cardX + cardW - x - 2 });
  }
  y += 5;

  const grouped = groupByType(els);
  Object.entries(grouped).forEach(([type, typeEls]) => {
    x = cardX + borderW + 2;
    pdf.setFontSize(5);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(30, 58, 95);
    pdf.text(`${type}:`, x, y + 3);
    x += pdf.getTextWidth(`${type}:`) + 1.5;

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(30, 58, 95);
    typeEls.forEach(el => {
      const rw = pdf.getTextWidth(el.repere);
      if (x + rw + 3 > cardX + cardW - 2) {
        x = cardX + borderW + 2;
        y += 3.5;
      }
      drawRoundedRect(pdf, x, y + 0.5, rw + 2, 3, 0.8, '#dbeafe');
      pdf.setFontSize(5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(30, 58, 95);
      pdf.text(el.repere, x + 1, y + 2.8);
      x += rw + 3;
    });
    y += 4;
  });

  // Handling means per factory
  if (truck.handlingMeans) {
    const factoriesWithMeans = factories.filter(f => truck.handlingMeans![f]);
    if (factoriesWithMeans.length > 0) {
      y += 1;
      factoriesWithMeans.forEach(f => {
        x = cardX + borderW + 2;
        pdf.setFontSize(5.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...hexToRgb(getFactoryColor(f)));
        pdf.text(`${f} :`, x, y + 2.5);
        x += pdf.getTextWidth(`${f} :`) + 1.5;
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(80, 80, 80);
        pdf.text(truck.handlingMeans![f], x, y + 2.5);
        y += 3.5;
      });
    }
  }

  if (truck.comment?.trim()) {
    x = cardX + borderW + 2;
    drawRoundedRect(pdf, x, y, cardW - borderW - 4, 4.5, 0.8, '#fffbeb', '#fde68a');
    pdf.setFontSize(5);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(146, 64, 14);
    pdf.text(truck.comment.trim(), x + 1.5, y + 3, { maxWidth: cardW - borderW - 8 });
  }

  return cardY + cardHeight;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

function drawDayBannerRecall(ctx: PdfContext, dayLabel: string) {
  const { pdf, margin, usableWidth } = ctx;
  drawRoundedRect(pdf, margin, ctx.y, usableWidth, 6, 1, '#e5e7eb');
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'italic');
  pdf.setTextColor(...hexToRgb('#6b7280'));
  pdf.text(`${dayLabel} — Rappel`, margin + 3, ctx.y + 4.2);
  ctx.y += 7.5;
}

function drawDayTrucks3Columns(
  ctx: PdfContext,
  dayTrucks: TruckData[],
  dayLabel: string,
  getTruckElements: (id: string) => BeamElement[],
  stats: { weekWeight: number; totalProducts: number; weekProductCounts: Record<string, number> }
) {
  const { margin, usableWidth } = ctx;
  const colGap = 4;
  const colW = (usableWidth - 2 * colGap) / 3;

  const lines = chunk(dayTrucks, 3);
  let isFirstRowOfDay = true;

  lines.forEach(line => {
    const rowHeight = Math.max(...line.map(truck => {
      const els = getTruckElements(truck.id);
      return estimateTruckHeight(els, !!truck.comment?.trim(), colW, !!truck.transporter?.trim(), truck.handlingMeans);
    })) + 1;

    if (ctx.y + rowHeight > ctx.pageHeight - ctx.margin) {
      ctx.pdf.addPage();
      ctx.y = ctx.margin;
      if (!isFirstRowOfDay) {
        drawDayBannerRecall(ctx, dayLabel);
      }
    }

    line.forEach((truck, i) => {
      const x = margin + i * (colW + colGap);
      const els = getTruckElements(truck.id);
      drawTruckCard(ctx, truck, els, colW, x, ctx.y);

      stats.weekWeight += getTruckWeight(els);
      els.forEach(el => {
        stats.totalProducts++;
        stats.weekProductCounts[el.productType] = (stats.weekProductCounts[el.productType] || 0) + 1;
      });
    });

    ctx.y += rowHeight;
    isFirstRowOfDay = false;
  });

  ctx.y += 2;
}

function getNomChantier(projectInfo: ProjectInfo): string {
  return projectInfo.siteName
    ? projectInfo.siteName.trim().toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '')
    : 'CHANTIER';
}

function renderWeekBlock(
  ctx: PdfContext,
  weekTrucks: TruckData[],
  weekNumber: number,
  projectInfo: ProjectInfo,
  totalSiteWeight: number,
  cumulativeWeight: number,
  getTruckElements: (id: string) => BeamElement[],
  teamLabel: string | undefined,
  cumByType?: Record<string, number>,
  totByType?: Record<string, number>,
) {
  drawHeader(ctx, projectInfo, weekNumber, `Semaine ${weekNumber}`, teamLabel);

  const grouped = new Map<string, TruckData[]>();
  weekTrucks.forEach(t => {
    if (!grouped.has(t.date)) grouped.set(t.date, []);
    grouped.get(t.date)!.push(t);
  });

  const stats = { weekWeight: 0, totalProducts: 0, weekProductCounts: {} as Record<string, number> };

  Array.from(grouped.entries()).forEach(([date, dayTrucks]) => {
    const colGap = 4;
    const colW = (ctx.usableWidth - 2 * colGap) / 3;
    const dayLabel = format(parseISO(date), 'EEEE dd MMMM yyyy', { locale: fr });
    const capitalDay = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
    const firstLine = dayTrucks.slice(0, 3);
    const firstRowHeight = Math.max(...firstLine.map(t => {
      const els = getTruckElements(t.id);
      return estimateTruckHeight(els, !!t.comment?.trim(), colW, !!t.transporter?.trim(), t.handlingMeans);
    })) + 1;
    const dayBannerHeight = 7.5;
    if (ctx.y + dayBannerHeight + firstRowHeight > ctx.pageHeight - ctx.margin) {
      ctx.pdf.addPage();
      ctx.y = ctx.margin;
    }
    drawDayHeader(ctx, date, dayTrucks.length);
    drawDayTrucks3Columns(ctx, dayTrucks, capitalDay, getTruckElements, stats);
  });

  drawSummary(ctx, weekNumber, weekTrucks.length, stats.totalProducts, stats.weekProductCounts, stats.weekWeight, totalSiteWeight, cumulativeWeight, cumByType, totByType);
}

function getDistinctTeamsForWeek(
  weekTrucks: TruckData[],
  teams: { id: string; name: string }[],
): { id: string; name: string }[] {
  const teamMap = new Map(teams.map(t => [t.id, t.name]));
  const present = new Map<string, string>(); // id -> name
  let hasUnassigned = false;
  weekTrucks.forEach(t => {
    if (t.teamId && teamMap.has(t.teamId)) present.set(t.teamId, teamMap.get(t.teamId)!);
    else hasUnassigned = true;
  });
  // Order by teams[] order
  const ordered = teams.filter(t => present.has(t.id)).map(t => ({ id: t.id, name: t.name }));
  if (hasUnassigned) ordered.push({ id: '__none__', name: 'Sans équipe' });
  return ordered;
}

/** Compare two week tabs in chronological ascending order (year, then ISO week number). */
function compareWeekTabs(a: { weekNumber: number; year: number }, b: { weekNumber: number; year: number }): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.weekNumber - b.weekNumber;
}

export async function exportWeekPdf(data: WeekExportData) {
  const { weekNumber, year, trucks: weekTrucks, getTruckElements, projectInfo, totalSiteWeight, cumulativeWeight } = data;

  // Days must render in chronological ascending order.
  const orderedTrucks = [...weekTrucks].sort(
    (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
  );


  const logoData = await loadLogoAsBase64();
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const ctx: PdfContext = {
    pdf,
    y: 8,
    pageWidth: 297,
    pageHeight: 210,
    margin: 8,
    usableWidth: 281,
    logoData,
  };

  renderWeekBlock(
    ctx,
    orderedTrucks,
    weekNumber,

    projectInfo,
    totalSiteWeight,
    cumulativeWeight,
    getTruckElements,
    data.teamLabel,
    data.cumulativeByType,
    data.totalByType,
  );

  const nomChantier = getNomChantier(projectInfo);
  const suffix = data.factorySuffix || '';
  const teamSuffix = data.teamLabel ? `_${normalizeTeamForFilename(data.teamLabel)}` : '';
  pdf.save(`planning_${nomChantier}_S${String(weekNumber).padStart(2, '0')}_${year}${suffix}${teamSuffix}.pdf`);
}

export async function exportAllWeeksPdf(
  weeklyTabs: { weekNumber: number; year: number }[],
  allTrucks: TruckData[],
  getTruckElements: (id: string) => BeamElement[],
  projectInfo: ProjectInfo,
  totalSiteWeight: number,
  allTrucksCumulative: TruckData[],
  allElements?: BeamElement[],
  filenameSuffix: string = '',
  teamLabel?: string,
  teams?: { id: string; name: string }[],
  asBlob: boolean = false,
): Promise<Blob | void> {

  // Weeks must always render in chronological ascending order
  // (S41 before S42, S52 2026 before S1 2027), whatever order was passed in.
  const sortedWeeks = [...weeklyTabs].sort(compareWeekTabs);

  const logoData = await loadLogoAsBase64();

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const ctx: PdfContext = {
    pdf,
    y: 8,
    pageWidth: 297,
    pageHeight: 210,
    margin: 8,
    usableWidth: 281,
    logoData,
  };

  let blockIdx = 0;
  sortedWeeks.forEach((w) => {
    const weekTrucks = allTrucks
      .filter(t => {
        const d = parseISO(t.date);
        return getISOWeekAndYear(d).week === w.weekNumber && getISOWeekAndYear(d).year === w.year;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

    if (weekTrucks.length === 0) return;

    const cumulativeWeight = allTrucksCumulative
      .filter(t => {
        const d = parseISO(t.date);
        const wn = getISOWeekAndYear(d).week;
        const y = getISOWeekAndYear(d).year;
        return (y < w.year) || (y === w.year && wn <= w.weekNumber);
      })
      .reduce((sum, t) => sum + getTruckWeight(getTruckElements(t.id)), 0);

    // Compute cumulative by type for this week
    const cumByType: Record<string, number> = {};
    allTrucksCumulative
      .filter(t => {
        const d = parseISO(t.date);
        const wn = getISOWeekAndYear(d).week;
        const y = getISOWeekAndYear(d).year;
        return (y < w.year) || (y === w.year && wn <= w.weekNumber);
      })
      .forEach(t => {
        getTruckElements(t.id).forEach(el => {
          cumByType[el.productType] = (cumByType[el.productType] || 0) + el.weight;
        });
      });
    const totByType: Record<string, number> = {};
    if (allElements) {
      allElements.forEach(el => {
        totByType[el.productType] = (totByType[el.productType] || 0) + el.weight;
      });
    }

    // Decide split mode:
    // - per-team export (teamLabel provided) → one block, use teamLabel
    // - multi-team project with >1 team this week → one block per team
    // - single-team project or only one team this week → one block (label if multi-team project)
    const totByTypeOpt = allElements ? totByType : undefined;
    const multiTeamProject = !!(teams && teams.length > 1);
    if (teamLabel || !multiTeamProject) {
      if (blockIdx > 0) { ctx.pdf.addPage(); ctx.y = ctx.margin; }
      renderWeekBlock(ctx, weekTrucks, w.weekNumber, projectInfo, totalSiteWeight, cumulativeWeight, getTruckElements, teamLabel, cumByType, totByTypeOpt);
      blockIdx++;
    } else {
      const teamsThisWeek = getDistinctTeamsForWeek(weekTrucks, teams!);
      if (teamsThisWeek.length <= 1) {
        if (blockIdx > 0) { ctx.pdf.addPage(); ctx.y = ctx.margin; }
        const onlyLabel = teamsThisWeek[0]?.name;
        renderWeekBlock(ctx, weekTrucks, w.weekNumber, projectInfo, totalSiteWeight, cumulativeWeight, getTruckElements, onlyLabel, cumByType, totByTypeOpt);
        blockIdx++;
      } else {
        teamsThisWeek.forEach(team => {
          const teamTrucks = weekTrucks.filter(t => (team.id === '__none__' ? !t.teamId : t.teamId === team.id));
          if (teamTrucks.length === 0) return;
          if (blockIdx > 0) { ctx.pdf.addPage(); ctx.y = ctx.margin; }
          renderWeekBlock(ctx, teamTrucks, w.weekNumber, projectInfo, totalSiteWeight, cumulativeWeight, getTruckElements, team.name, cumByType, totByTypeOpt);
          blockIdx++;
        });
      }
    }
  });

  const nomChantier = getNomChantier(projectInfo);
  const lastYear = sortedWeeks[sortedWeeks.length - 1]?.year || new Date().getFullYear();
  if (asBlob) return pdf.output('blob');


  const teamSuffix = teamLabel ? `_${normalizeTeamForFilename(teamLabel)}` : '';
  let filename: string;
  if (sortedWeeks.length === 1) {
    filename = `planning_${nomChantier}_S${String(sortedWeeks[0].weekNumber).padStart(2, '0')}_${lastYear}${filenameSuffix}${teamSuffix}.pdf`;
  } else {
    // Check if this is all available weeks (heuristic: compare count)
    const firstW = sortedWeeks[0].weekNumber;
    const lastW = sortedWeeks[sortedWeeks.length - 1].weekNumber;
    if (firstW === lastW) {
      filename = `planning_${nomChantier}_S${String(firstW).padStart(2, '0')}_${lastYear}${filenameSuffix}${teamSuffix}.pdf`;
    } else {
      filename = `planning_${nomChantier}_S${String(firstW).padStart(2, '0')}-S${String(lastW).padStart(2, '0')}_${lastYear}${filenameSuffix}${teamSuffix}.pdf`;
    }
  }
  pdf.save(filename);
}

