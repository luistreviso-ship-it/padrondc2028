import type { ColumnInfo, PadronRecord, SiteSettings } from '../types/padron';
import {
  formatCellValue,
  formatFieldLabel,
  isBoldPersonField,
  isNPartidoField,
  normalizeColKey,
} from './format';

export interface AffiliatePngField {
  col: ColumnInfo;
  label: string;
  value: string;
  isBoldPerson: boolean;
  isNPartido: boolean;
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
    return {
      col,
      label: formatFieldLabel(col.name, settings.fieldLabels),
      value: formatCellValue(rawVal),
      isBoldPerson: isBoldPersonField(col.name),
      isNPartido: isNPartidoField(col.name),
    };
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.length > 0 ? lines : ['—'];
}

export async function renderAffiliateCardPng(
  fullName: string,
  fields: AffiliatePngField[],
  settings: SiteSettings
): Promise<Blob> {
  const scale = 2;
  const width = 960;
  const headerHeight = 142;
  const footerHeight = 52;
  const cols = 3;
  const rows = Math.max(Math.ceil(fields.length / cols), 1);
  const rowHeight = 82;
  const paddingX = 32;
  const gridTop = headerHeight + 16;
  const height = gridTop + rows * rowHeight + footerHeight + 16;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo gráfico.');
  }

  ctx.scale(scale, scale);

  // Card background
  ctx.fillStyle = settings.cardBgColor || '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Outer border
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Cover Header
  ctx.fillStyle = settings.coverBgColor || '#0A0A0A';
  ctx.fillRect(0, 0, width, headerHeight);

  // Accent bar under header
  ctx.fillStyle = settings.coverAccentColor || '#B91C1C';
  ctx.fillRect(0, headerHeight - 4, width, 4);

  // Header texts
  ctx.fillStyle = '#FCA5A5';
  ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${settings.organizationLabel} · ${settings.movementLabel}`.slice(0, 95),
    paddingX,
    34
  );

  ctx.fillStyle = settings.coverTextColor || '#FFFFFF';
  ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(settings.mainTitle.slice(0, 72), paddingX, 68);

  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText((fullName || 'Datos del Afiliado').slice(0, 56), paddingX, 112);

  // Field Grid
  const cellWidth = (width - paddingX * 2) / cols;
  fields.forEach((field, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = paddingX + c * cellWidth;
    const y = gridTop + r * rowHeight;

    // Subtle cell dividers
    ctx.strokeStyle = '#E5E5E5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + rowHeight);
    ctx.lineTo(x + cellWidth, y + rowHeight);
    ctx.stroke();

    if (c < cols - 1) {
      ctx.beginPath();
      ctx.moveTo(x + cellWidth, y + 6);
      ctx.lineTo(x + cellWidth, y + rowHeight - 6);
      ctx.stroke();
    }

    const innerX = x + 12;
    const innerMaxW = cellWidth - 24;

    // Label
    ctx.fillStyle = '#737373';
    ctx.font = '500 12px "Public Sans", system-ui, sans-serif';
    ctx.fillText(field.label.slice(0, 36), innerX, y + 22);

    // Value
    ctx.fillStyle = field.isNPartido
      ? settings.nPartidoColor || '#B91C1C'
      : field.isBoldPerson
      ? '#0A0A0A'
      : '#171717';
    ctx.font =
      field.isBoldPerson || field.isNPartido
        ? '700 16px "Public Sans", system-ui, sans-serif'
        : '500 15px "Public Sans", system-ui, sans-serif';

    const lines = wrapLines(ctx, field.value, innerMaxW, 2);
    lines.forEach((line, lineIdx) => {
      ctx.fillText(line, innerX, y + 46 + lineIdx * 20);
    });
  });

  // Footer
  const footerY = height - footerHeight;
  ctx.fillStyle = '#FAFAFA';
  ctx.fillRect(1, footerY, width - 2, footerHeight - 1);
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerY);
  ctx.lineTo(width, footerY);
  ctx.stroke();

  ctx.fillStyle = '#525252';
  ctx.font = '500 12px "Public Sans", system-ui, sans-serif';
  ctx.fillText(settings.footerProgramInfo.slice(0, 70), paddingX, footerY + 30);

  const devText = settings.footerDeveloperInfo.slice(0, 55);
  const devW = ctx.measureText(devText).width;
  ctx.fillText(devText, Math.max(width - paddingX - devW, paddingX + 320), footerY + 30);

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
  const blob = await renderAffiliateCardPng(fullName, fields, settings);
  const safeCedula = cedulaValue.replace(/[^A-Za-z0-9_-]/g, '') || 'afiliado';
  const fileName = `padron_${safeCedula}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  const summaryLines = [
    `*${settings.mainTitle}*`,
    ...fields.map((f) => `*${f.label}:* ${f.value}`),
  ];
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summaryLines.join('\n'))}`;

  // 1. Native share sheet with PNG attachment (mobile / supported browsers)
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
      // Fall through to download + WhatsApp link
    }
  }

  // 2. Desktop fallback: download PNG + copy PNG to clipboard (for Ctrl+V in WhatsApp Web)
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
