import type { ColumnInfo, PadronRecord, SiteSettings } from '../types/padron';
import {
  formatCellValue,
  formatFieldLabel,
  isBoldPersonField,
  isNPartidoField,
  normalizeColKey,
} from './format';
import { adaptSettingsForTheme } from './themeColors';

export interface AffiliatePngField {
  col: ColumnInfo;
  label: string;
  value: string;
  isBoldPerson: boolean;
  isNPartido: boolean;
  units: number; // out of 12
}

function getPngFieldUnits(norm: string): number {
  if (norm === 'NOMBRE' || norm === 'NOMBRES' || norm === 'APELLIDO' || norm === 'APELLIDOS') {
    return 6;
  }
  if (norm === 'NCEDULA' || norm === 'CEDULA') {
    return 4;
  }
  if (
    norm === 'CFENACI' ||
    norm === 'FENACI' ||
    norm === 'FECHANAC' ||
    norm === 'FECNAC' ||
    norm === 'FECHANACIMIENTO'
  ) {
    return 5;
  }
  if (norm === 'ANO' || norm === 'ANHO' || norm === 'ANIO') {
    return 3;
  }
  if (norm === 'DIRECCION' || norm === 'DOMICILIO' || norm === 'DIR') {
    return 12;
  }
  if (norm === 'PARTIDO') {
    return 4;
  }
  if (
    norm === 'FECAFIL' ||
    norm === 'FECHAAFIL' ||
    norm === 'FECHAAFILIACION' ||
    norm === 'AFILIACION'
  ) {
    return 5;
  }
  if (norm === 'SECCIONAL' || norm === 'CODSEC') {
    return 3;
  }
  if (norm === 'DEPARTDES' || norm === 'DEPARTAMENTO' || norm === 'DISTRITODES' || norm === 'DISTRITO') {
    return 6;
  }
  return 6;
}

export function buildAffiliatePngFields(
  record: PadronRecord,
  orderedFields: ColumnInfo[],
  settings: SiteSettings
): AffiliatePngField[] {
  return orderedFields.map((col) => {
    const norm = normalizeColKey(col.name);
    let rawVal = record[col.name];
    if (norm === 'DEPARTDES') {
      rawVal = record.DEPARTAMENTO ?? record.DEPART_DES ?? 'SIN DEPARTAMENTO';
    } else if (norm === 'DISTRITODES') {
      rawVal = record.DISTRITO_NOMBRE ?? record.DISTRITO_DES ?? 'SIN DISTRITO';
    }
    const formattedValue = formatCellValue(rawVal);

    return {
      col,
      label: formatFieldLabel(col.name, settings.fieldLabels),
      value: formattedValue,
      isBoldPerson: isBoldPersonField(col.name),
      isNPartido: isNPartidoField(col.name),
      units: getPngFieldUnits(norm),
    };
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        if (lines.length === maxLines - 1) {
          let clipped = current;
          while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
            clipped = clipped.slice(0, -1);
          }
          lines.push(`${clipped}…`);
          current = '';
          break;
        }
        lines.push(current);
        current = word;
      } else {
        let clipped = word;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(`${clipped}…`);
        current = '';
        if (lines.length === maxLines) break;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.length > 0 ? lines : ['—'];
}

interface LayoutCell {
  field: AffiliatePngField;
  units: number;
  lines: string[];
}

interface LayoutRow {
  cells: LayoutCell[];
  height: number;
}

export async function renderAffiliateCardPng(
  fields: AffiliatePngField[],
  settings: SiteSettings
): Promise<Blob> {
  const brand = adaptSettingsForTheme(settings, 'light');
  const scale = 2;
  const width = 640;
  const paddingX = 24;
  const innerWidth = width - paddingX * 2;
  const unitWidth = innerWidth / 12;

  const headerHeight = 110;
  const footerHeight = 44;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('No se pudo inicializar el lienzo gráfico.');
  }

  const measureCellLines = (field: AffiliatePngField, cellW: number): string[] => {
    mCtx.font =
      field.isBoldPerson || field.isNPartido
        ? '700 15px "Public Sans", system-ui, sans-serif'
        : '500 14px "Public Sans", system-ui, sans-serif';
    return wrapLines(mCtx, field.value, Math.max(cellW - 18, 40), field.units >= 12 ? 3 : 2);
  };

  // Pack fields into 12-unit rows with zero empty trailing space
  const rawBuckets: AffiliatePngField[][] = [];
  let currentBucket: AffiliatePngField[] = [];
  let currentUnits = 0;

  for (const field of fields) {
    if (currentUnits + field.units > 12 && currentBucket.length > 0) {
      rawBuckets.push(currentBucket);
      currentBucket = [field];
      currentUnits = field.units;
    } else {
      currentBucket.push(field);
      currentUnits += field.units;
      if (currentUnits === 12) {
        rawBuckets.push(currentBucket);
        currentBucket = [];
        currentUnits = 0;
      }
    }
  }
  if (currentBucket.length > 0) {
    rawBuckets.push(currentBucket);
  }

  const rows: LayoutRow[] = rawBuckets.map((bucket) => {
    const sumUnits = bucket.reduce((acc, f) => acc + f.units, 0);
    const cells: LayoutCell[] = bucket.map((f, idx) => {
      const units =
        idx === bucket.length - 1 && sumUnits < 12 ? f.units + (12 - sumUnits) : f.units;
      const cellW = units * unitWidth;
      return {
        field: f,
        units,
        lines: measureCellLines(f, cellW),
      };
    });
    const maxLines = Math.max(...cells.map((c) => c.lines.length), 1);
    return {
      cells,
      height: Math.max(42 + maxLines * 18, 60),
    };
  });

  const gridTop = headerHeight;
  const gridHeight = rows.reduce((sum, r) => sum + r.height, 0);
  const height = gridTop + gridHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo gráfico.');
  }

  ctx.scale(scale, scale);

  // Clean light card background
  ctx.fillStyle = brand.cardBgColor || '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Campaign Header
  ctx.fillStyle = brand.coverBgColor || '#0A0A0A';
  ctx.fillRect(0, 0, width, headerHeight);

  // Accent bar under header
  ctx.fillStyle = brand.coverAccentColor || '#B91C1C';
  ctx.fillRect(0, headerHeight - 4, width, 4);

  // Header texts
  ctx.fillStyle = '#FCA5A5';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(settings.organizationLabel.slice(0, 60), paddingX, 27);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '500 11px "Public Sans", system-ui, sans-serif';
  ctx.fillText(settings.movementLabel.slice(0, 74), paddingX, 46);

  ctx.fillStyle = brand.coverTextColor || '#FFFFFF';
  ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
  const titleLines = wrapLines(ctx, settings.mainTitle, innerWidth, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, paddingX, 74 + idx * 21);
  });

  // Vertical Data Grid (starts immediately after campaign header; no concatenated summary strip)
  let currentY = gridTop;
  rows.forEach((row) => {
    ctx.strokeStyle = '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(paddingX, currentY + row.height);
    ctx.lineTo(width - paddingX, currentY + row.height);
    ctx.stroke();

    let cellX = paddingX;
    row.cells.forEach((cell, cellIdx) => {
      const cellW = cell.units * unitWidth;

      if (cellIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(cellX, currentY + 8);
        ctx.lineTo(cellX, currentY + row.height - 8);
        ctx.stroke();
      }

      const textX = cellX + (cellIdx > 0 ? 12 : 4);

      // Label
      ctx.fillStyle = '#737373';
      ctx.font = '600 10px "Public Sans", system-ui, sans-serif';
      ctx.fillText(cell.field.label.toUpperCase().slice(0, 28), textX, currentY + 20);

      // Value: Nombre, Apellido, Cedula, PARTIDO (bold dark), SECCIONAL (bold red)
      ctx.fillStyle = cell.field.isNPartido
        ? brand.nPartidoColor || '#B91C1C'
        : cell.field.isBoldPerson
        ? '#0A0A0A'
        : '#262626';
      ctx.font =
        cell.field.isBoldPerson || cell.field.isNPartido
          ? '700 15px "Public Sans", system-ui, sans-serif'
          : '500 14px "Public Sans", system-ui, sans-serif';

      cell.lines.forEach((line, lineIdx) => {
        ctx.fillText(line, textX, currentY + 41 + lineIdx * 18);
      });

      cellX += cellW;
    });

    currentY += row.height;
  });

  // Footer
  const footerY = height - footerHeight;
  ctx.fillStyle = '#F5F5F5';
  ctx.fillRect(0, footerY, width, footerHeight);
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerY);
  ctx.lineTo(width, footerY);
  ctx.stroke();

  ctx.fillStyle = '#525252';
  ctx.font = '500 10.5px "Public Sans", system-ui, sans-serif';
  ctx.fillText(settings.footerProgramInfo.slice(0, 48), paddingX, footerY + 26);

  const devText = settings.footerDeveloperInfo.slice(0, 38);
  const devW = ctx.measureText(devText).width;
  ctx.fillStyle = '#262626';
  ctx.font = '600 10.5px "Public Sans", system-ui, sans-serif';
  ctx.fillText(devText, Math.max(width - paddingX - devW, paddingX + 220), footerY + 26);

  // Outer border
  ctx.strokeStyle = '#D4D4D4';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo generar la imagen PNG.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export interface WhatsAppShareResult {
  method: 'webshare' | 'download_and_wa';
  copiedImage: boolean;
  whatsappUrl: string;
}

export async function shareAffiliatePngOnWhatsApp(
  record: PadronRecord,
  orderedFields: ColumnInfo[],
  fullName: string,
  cedulaValue: string,
  settings: SiteSettings
): Promise<WhatsAppShareResult> {
  const fields = buildAffiliatePngFields(record, orderedFields, settings);
  const blob = await renderAffiliateCardPng(fields, settings);
  const safeCedula = cedulaValue.replace(/[^A-Za-z0-9_-]/g, '') || 'afiliado';
  const fileName = `padron_${safeCedula}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  const summaryLines = [
    `*${settings.mainTitle}*`,
    ...fields.map((f) => `*${f.label}:* ${f.value}`),
  ];
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summaryLines.join('\n'))}`;

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: fullName || settings.mainTitle,
        text: `${settings.organizationLabel} · ${fullName}`,
      });
      return { method: 'webshare', copiedImage: false, whatsappUrl };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { method: 'webshare', copiedImage: false, whatsappUrl };
      }
    }
  }

  let copiedImage = false;
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copiedImage = true;
    } catch {
      copiedImage = false;
    }
  }

  const blobUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement('a');
  downloadLink.href = blobUrl;
  downloadLink.setAttribute('download', fileName);
  document.body.appendChild(downloadLink);
  downloadLink.click();
  document.body.removeChild(downloadLink);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);

  return { method: 'download_and_wa', copiedImage, whatsappUrl };
}
