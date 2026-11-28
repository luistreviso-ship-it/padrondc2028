import type { ColumnInfo, PadronRecord } from '../types/padron';

export function normalizeColKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

const PREFERRED_FIELD_PATTERNS: { key: string; match: (norm: string) => boolean }[] = [
  { key: 'NOMBRE', match: (n) => n === 'NOMBRE' || n === 'NOMBRES' },
  { key: 'APELLIDO', match: (n) => n === 'APELLIDO' || n === 'APELLIDOS' },
  { key: 'NCEDULA', match: (n) => n === 'NCEDULA' || n === 'CEDULA' },
  {
    key: 'CFENACI',
    match: (n) =>
      n === 'CFENACI' ||
      n === 'FENACI' ||
      n === 'FECHANAC' ||
      n === 'FECNAC' ||
      n === 'FECHANACIMIENTO',
  },
  { key: 'ANO', match: (n) => n === 'ANO' || n === 'ANHO' || n === 'ANIO' },
  { key: 'DIRECCION', match: (n) => n === 'DIRECCION' || n === 'DOMICILIO' || n === 'DIR' },
  { key: 'PARTIDO', match: (n) => n === 'PARTIDO' },
  {
    key: 'FECAFIL',
    match: (n) =>
      n === 'FECAFIL' || n === 'FECHAAFIL' || n === 'FECHAAFILIACION' || n === 'AFILIACION',
  },
  { key: 'SECCIONAL', match: (n) => n === 'SECCIONAL' || n === 'CODSEC' },
];

export function sortPadronColumns(
  columns: ColumnInfo[],
  cedulaColumn: string | null,
  includeCedulaFirst = false
): ColumnInfo[] {
  const remaining = [...columns];
  const ordered: ColumnInfo[] = [];
  const used = new Set<string>();

  const takeMatching = (predicate: (c: ColumnInfo) => boolean) => {
    for (const col of remaining) {
      if (!used.has(col.name) && predicate(col)) {
        ordered.push(col);
        used.add(col.name);
      }
    }
  };

  if (includeCedulaFirst && cedulaColumn) {
    takeMatching((c) => c.name === cedulaColumn);
  }

  for (const rule of PREFERRED_FIELD_PATTERNS) {
    takeMatching((c) => rule.match(normalizeColKey(c.name)));
  }

  // Territorial descriptions right after FEC AFIL and SECCIONAL
  takeMatching((c) => normalizeColKey(c.name) === 'DEPART');
  takeMatching((c) => normalizeColKey(c.name) === 'DEPARTDES');
  takeMatching((c) => normalizeColKey(c.name) === 'DISTRITO');
  takeMatching((c) => normalizeColKey(c.name) === 'DISTRITODES');

  if (!includeCedulaFirst && cedulaColumn) {
    takeMatching((c) => c.name === cedulaColumn);
  }

  takeMatching(() => true);
  return ordered;
}

const HIDDEN_FORM_FIELDS = new Set([
  'ZONA',
  'SECPOS',
  'PADINT',
  'KEYDDZL',
  'TIPO',
  'IDNACION',
  'SEXO',
  'NPARTIDO',
  'DEPART',
  'CODDEP',
  'CODDEPART',
  'DEPTO',
  'DISTRITO',
  'CODDIS',
  'CODDISTRITO',
  'DIST',
]);

export function isHiddenFormField(name: string): boolean {
  return HIDDEN_FORM_FIELDS.has(normalizeColKey(name));
}

export function isBoldPersonField(name: string): boolean {
  const norm = normalizeColKey(name);
  return (
    norm === 'NOMBRE' ||
    norm === 'NOMBRES' ||
    norm === 'APELLIDO' ||
    norm === 'APELLIDOS' ||
    norm === 'NCEDULA' ||
    norm === 'CEDULA' ||
    norm === 'PARTIDO'
  );
}

export function isNPartidoField(name: string): boolean {
  const norm = normalizeColKey(name);
  return norm === 'SECCIONAL' || norm === 'CODSEC' || norm === 'NPARTIDO';
}

export function getDefaultFieldLabel(name: string): string {
  const norm = normalizeColKey(name);
  if (norm === 'NOMBRE' || norm === 'NOMBRES') return 'Nombre';
  if (norm === 'APELLIDO' || norm === 'APELLIDOS') return 'Apellido';
  if (norm === 'NCEDULA' || norm === 'CEDULA') return 'N_CEDULA';
  if (norm === 'DIRECCION') return 'Dirección';
  if (norm === 'CFENACI') return 'C FENACI';
  if (norm === 'ANO' || norm === 'ANHO' || norm === 'ANIO') return 'Año (ANO)';
  if (norm === 'PARTIDO') return 'PARTIDO';
  if (norm === 'SECCIONAL') return 'SECCIONAL';
  if (norm === 'FECAFIL') return 'FEC AFIL';
  if (norm === 'DEPART') return 'Cód. DEPART';
  if (norm === 'DEPARTDES') return 'DEPART_DES';
  if (norm === 'DISTRITO') return 'Cód. DISTRITO';
  if (norm === 'DISTRITODES') return 'DISTRITO_DES';
  return name.replace(/_/g, ' ');
}

export function formatFieldLabel(
  name: string,
  customLabels?: Record<string, string>
): string {
  if (customLabels) {
    const exact = customLabels[name];
    if (exact && exact.trim().length > 0) return exact.trim();
    const normMatch = Object.entries(customLabels).find(
      ([k, v]) => normalizeColKey(k) === normalizeColKey(name) && v.trim().length > 0
    );
    if (normMatch) return normMatch[1].trim();
  }
  return getDefaultFieldLabel(name);
}

export function formatCellValue(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  return String(value);
}

export function isNumericColumn(col: ColumnInfo, cedulaColumn: string | null): boolean {
  if (cedulaColumn && col.name === cedulaColumn) return true;
  if (col.fromRelation) return false;
  const upper = col.type.toUpperCase();
  return (
    upper.includes('INT') ||
    upper.includes('REAL') ||
    upper.includes('NUM') ||
    upper.includes('DEC')
  );
}

export function pickSummaryColumns(
  columns: ColumnInfo[],
  cedulaColumn: string | null,
  maxCount = 12
): ColumnInfo[] {
  const sorted = sortPadronColumns(columns, cedulaColumn, true);
  return sorted.slice(0, maxCount);
}

export function downloadRecordsCsv(
  rows: PadronRecord[],
  columns: ColumnInfo[],
  filename: string
): void {
  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    let str = String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.map((c) => escapeCell(c.name)).join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCell(row[c.name])).join(','));
  const csv = '\uFEFF' + [header, ...lines].join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
