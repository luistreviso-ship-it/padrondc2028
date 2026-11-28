import { AlertCircle, ExternalLink, MessageCircle, Search, X } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type {
  LookupResponse,
  PadronRecord,
  PadronStatus,
  SiteSettings,
} from '../types/padron';
import {
  shareAffiliatePngOnWhatsApp,
  type WhatsAppShareResult,
} from '../utils/affiliateCardPng';
import {
  formatCellValue,
  formatFieldLabel,
  isBoldPersonField,
  isHiddenFormField,
  isNPartidoField,
  isNumericColumn,
  normalizeColKey,
  pickSummaryColumns,
  sortPadronColumns,
} from '../utils/format';
import type { AdaptedSiteColors } from '../utils/themeColors';

interface LookupViewProps {
  authToken: string;
  settings: SiteSettings;
  adaptedColors: AdaptedSiteColors;
  status: PadronStatus;
  activeTable: string;
  onGoToSchema: () => void;
  canAccessSchema: boolean;
}

interface RecentSearch {
  cedula: string;
  foundCount: number;
}

function getFieldGridSpanClass(
  colName: string,
  extraIdx: number,
  extraTotal: number
): string {
  const norm = normalizeColKey(colName);
  // Row 1: NOMBRE + APELLIDO (50% / 50%)
  if (norm === 'NOMBRE' || norm === 'NOMBRES') {
    return 'col-span-6';
  }
  if (norm === 'APELLIDO' || norm === 'APELLIDOS') {
    return 'col-span-6';
  }
  // Row 2: C.I. N° + FECHA DE NAC. + AÑOS (all in one row)
  if (norm === 'NCEDULA' || norm === 'CEDULA') {
    return 'col-span-4';
  }
  if (
    norm === 'CFENACI' ||
    norm === 'FENACI' ||
    norm === 'FECHANAC' ||
    norm === 'FECNAC' ||
    norm === 'FECHANACIMIENTO'
  ) {
    return 'col-span-5 sm:col-span-4';
  }
  if (norm === 'ANO' || norm === 'ANHO' || norm === 'ANIO') {
    return 'col-span-3 sm:col-span-4';
  }
  // Row 3: DIRECCIÓN (full row)
  if (norm === 'DIRECCION' || norm === 'DOMICILIO' || norm === 'DIR') {
    return 'col-span-12';
  }
  // Row 4: PARTIDO (negrita negro) + FECHA DE AFIL. + SECCIONAL (rojo negrita) in one row
  if (norm === 'PARTIDO') {
    return 'col-span-4';
  }
  if (
    norm === 'FECAFIL' ||
    norm === 'FECHAAFIL' ||
    norm === 'FECHAAFILIACION' ||
    norm === 'AFILIACION'
  ) {
    return 'col-span-5 sm:col-span-4';
  }
  if (norm === 'SECCIONAL' || norm === 'CODSEC') {
    return 'col-span-3 sm:col-span-4';
  }
  // Row 5: DEPARTAMENTO + DISTRITO (50% / 50%)
  if (norm === 'DEPARTDES' || norm === 'DEPARTAMENTO') {
    return 'col-span-6';
  }
  if (norm === 'DISTRITODES' || norm === 'DISTRITO') {
    return 'col-span-6';
  }

  // Fallback for any extra columns on custom tables: avoid trailing orphan gaps
  const isOddLast = extraTotal % 2 === 1 && extraIdx === extraTotal - 1;
  return isOddLast ? 'col-span-12' : 'col-span-6';
}

export function LookupView({
  authToken,
  settings,
  adaptedColors,
  status,
  activeTable,
  onGoToSchema,
  canAccessSchema,
}: LookupViewProps) {
  const [cedulaInput, setCedulaInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResponse | null>(null);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [selectedMultiRecord, setSelectedMultiRecord] = useState<PadronRecord | null>(null);
  const [bannerError, setBannerError] = useState(false);
  const [waSharing, setWaSharing] = useState(false);
  const [waShareInfo, setWaShareInfo] = useState<WhatsAppShareResult | null>(null);
  const [waShareError, setWaShareError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setBannerError(false);
  }, [settings.bannerImageUrl]);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const executeLookup = async (rawQuery: string) => {
    const cleaned = rawQuery.trim();
    if (!cleaned) {
      setError('Ingresa un número de N_CEDULA para consultar.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setSelectedMultiRecord(null);
    setWaShareInfo(null);
    setWaShareError(null);

    try {
      const params = new URLSearchParams({ cedula: cleaned });
      if (activeTable) {
        params.set('table', activeTable);
      }

      const res = await fetch(`/api/padron/lookup?${params.toString()}`, {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'No se pudo realizar la consulta.');
        setResult(null);
        return;
      }

      const typed = data as LookupResponse;
      setResult(typed);
      setRecentSearches((prev) => {
        const filtered = prev.filter((item) => item.cedula !== cleaned);
        return [{ cedula: cleaned, foundCount: typed.count }, ...filtered].slice(0, 6);
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError('Error de red al comunicarse con el servidor de consulta.');
      setResult(null);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeLookup(cedulaInput);
  };

  const handleClear = () => {
    setCedulaInput('');
    setResult(null);
    setSelectedMultiRecord(null);
    setError(null);
    setWaShareInfo(null);
    setWaShareError(null);
    inputRef.current?.focus();
  };

  const cedulaColumn = status.cedulaColumn || 'N_CEDULA';
  const activeRecord =
    selectedMultiRecord ?? (result && result.items.length === 1 ? result.items[0] : null);

  useEffect(() => {
    setWaShareInfo(null);
    setWaShareError(null);
  }, [activeRecord]);

  const orderedDetailColumns = useMemo(() => {
    if (!result) return [];
    return sortPadronColumns(result.columns, result.cedulaColumn, false).filter(
      (col) => !isHiddenFormField(col.name)
    );
  }, [result]);

  const { topCoreColumns, territorialColumns, remainingColumns } = useMemo(() => {
    const coreMatch = (name: string) => {
      const norm = normalizeColKey(name);
      return (
        norm === 'NOMBRE' ||
        norm === 'NOMBRES' ||
        norm === 'APELLIDO' ||
        norm === 'APELLIDOS' ||
        norm === 'NCEDULA' ||
        norm === 'CEDULA' ||
        norm === 'DIRECCION' ||
        norm === 'DOMICILIO' ||
        norm === 'DIR' ||
        norm === 'CFENACI' ||
        norm === 'FENACI' ||
        norm === 'FECHANAC' ||
        norm === 'FECNAC' ||
        norm === 'FECHANACIMIENTO' ||
        norm === 'ANO' ||
        norm === 'ANHO' ||
        norm === 'ANIO' ||
        norm === 'PARTIDO' ||
        norm === 'SECCIONAL' ||
        norm === 'CODSEC' ||
        norm === 'FECAFIL' ||
        norm === 'FECHAAFIL' ||
        norm === 'FECHAAFILIACION' ||
        norm === 'AFILIACION'
      );
    };
    const isTerritorialDes = (name: string) => {
      const norm = normalizeColKey(name);
      return norm === 'DEPARTDES' || norm === 'DISTRITODES';
    };

    const top = orderedDetailColumns.filter((c) => coreMatch(c.name));
    const terr = orderedDetailColumns.filter((c) => isTerritorialDes(c.name));
    const rest = orderedDetailColumns.filter(
      (c) => !coreMatch(c.name) && !isTerritorialDes(c.name)
    );
    return { topCoreColumns: top, territorialColumns: terr, remainingColumns: rest };
  }, [orderedDetailColumns]);

  const combinedOrderedFields = useMemo(() => {
    const fields = [...topCoreColumns];
    if (territorialColumns.length > 0) {
      fields.push(...territorialColumns);
    } else {
      fields.push(
        { cid: -1, name: 'DEPART_DES', type: 'TEXT', notnull: false, pk: false, fromRelation: true },
        { cid: -2, name: 'DISTRITO_DES', type: 'TEXT', notnull: false, pk: false, fromRelation: true }
      );
    }
    fields.push(...remainingColumns);
    return fields;
  }, [topCoreColumns, territorialColumns, remainingColumns]);

  const visibleTableColumns = useMemo(() => {
    if (!result) return [];
    const filtered = result.columns.filter((col) => !isHiddenFormField(col.name));
    return pickSummaryColumns(filtered, result.cedulaColumn, 12);
  }, [result]);

  const activeFullName = useMemo(() => {
    if (!activeRecord) return '';
    const findVal = (targets: string[]) => {
      const entry = Object.entries(activeRecord).find(([k]) =>
        targets.includes(normalizeColKey(k))
      );
      return entry && entry[1] != null ? String(entry[1]).trim() : '';
    };
    const nombre = findVal(['NOMBRE', 'NOMBRES']);
    const apellido = findVal(['APELLIDO', 'APELLIDOS']);
    return [nombre, apellido].filter(Boolean).join(' ');
  }, [activeRecord]);

  return (
    <div className="space-y-3">
      {/* Banner del Candidato a Senador + Buscador */}
      <section
        className="overflow-hidden rounded-xl border shadow-xs"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div
          className="relative overflow-hidden px-4 py-3 sm:px-6 sm:py-4"
          style={{
            backgroundColor: adaptedColors.coverBgColor,
            color: adaptedColors.coverTextColor,
            borderBottom: `3px solid ${adaptedColors.coverAccentColor}`,
          }}
        >
          {!bannerError && (
            <img
              src={
                (
                  settings.bannerImageUrl ||
                  '/assets/images/senator_campaign_banner_1795825955697.jpg'
                ).replace(/^\/src\/assets\//, '/assets/')
              }
              alt="Banner del candidato a Senador Dani Centurión 2028"
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45 sm:opacity-55"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${adaptedColors.coverBgColor} 48%, rgba(10,10,10,0.5) 100%)`,
            }}
          />

          <div className="relative z-10 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold sm:text-xs">
                <span style={{ color: '#FCA5A5' }}>{settings.organizationLabel}</span>
                <span className="opacity-50" aria-hidden="true">
                  ·
                </span>
                <span className="opacity-95">{settings.movementLabel}</span>
              </div>
              <h1
                className="text-base font-bold leading-snug tracking-tight sm:text-xl"
                style={{ textWrap: 'balance' }}
              >
                {settings.mainTitle}
              </h1>
              <p className="text-[11px] opacity-85 sm:text-xs">
                {settings.subtitle}
                {typeof status.totalRows === 'number' && (
                  <>
                    {' '}
                    ·{' '}
                    <span className="tabular-nums">
                      {status.totalRows.toLocaleString('es-ES')} registros
                    </span>
                  </>
                )}
              </p>
            </div>

            {canAccessSchema && status.connected && status.cedulaColumn && !status.hasCedulaIndex && (
              <button
                type="button"
                onClick={onGoToSchema}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0 sm:text-xs"
              >
                <AlertCircle className="h-3.5 w-3.5" />
                Índice en {cedulaColumn} pendiente · Configurar
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2 px-3.5 py-3 sm:px-6 sm:py-3.5">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                id="lookup-cedula-input"
                ref={inputRef}
                type="text"
                inputMode="numeric"
                value={cedulaInput}
                onChange={(e) => setCedulaInput(e.target.value)}
                placeholder={settings.searchPlaceholder}
                aria-label={`${settings.lookupSectionTitle} (${cedulaColumn})`}
                className="h-10 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 pl-9 pr-8 font-mono text-base sm:text-sm text-neutral-950 dark:text-neutral-100 placeholder:font-sans placeholder:text-xs placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-red-700 dark:focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
              {cedulaInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-800 dark:hover:text-neutral-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !status.connected}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3.5 sm:px-5 text-xs font-semibold transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                backgroundColor: adaptedColors.primaryButtonColor,
                color: adaptedColors.primaryButtonTextColor,
              }}
            >
              <Search className="h-3.5 w-3.5" />
              <span>{loading ? 'Buscando...' : settings.lookupButtonText}</span>
            </button>
          </div>

          {recentSearches.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400 sm:text-xs">
              <span>Recientes:</span>
              {recentSearches.map((item, idx) => (
                <button
                  key={`${item.cedula}-${idx}`}
                  type="button"
                  onClick={() => {
                    setCedulaInput(item.cedula);
                    void executeLookup(item.cedula);
                  }}
                  className="font-mono text-neutral-700 dark:text-neutral-300 underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-4 hover:text-red-700 dark:hover:text-red-400 hover:decoration-red-700 tabular-nums"
                >
                  {item.cedula} ({item.foundCount})
                </button>
              ))}
            </div>
          )}
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-900 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
          <div>{error}</div>
        </div>
      )}

      {loading && (
        <div
          className="rounded-xl border p-4"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div className="h-4 w-44 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((cell) => (
              <div key={cell} className="space-y-1.5">
                <div className="h-3 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                <div className="h-4 w-28 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && result && result.count === 0 && (
        <section
          className="rounded-xl border px-4 py-5 text-center sm:px-5"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <p className="text-sm font-semibold text-neutral-950 dark:text-neutral-100">
            No se encontraron registros para el número consultado
          </p>
        </section>
      )}

      {!loading && activeRecord && result && (
        <section
          className="overflow-hidden rounded-xl border shadow-xs"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3"
            style={{
              backgroundColor: adaptedColors.coverBgColor,
              color: adaptedColors.coverTextColor,
              borderBottom: `2px solid ${adaptedColors.coverAccentColor}`,
            }}
          >
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold tracking-tight truncate sm:text-lg">
                {activeFullName || 'Registro localizado'}
              </h2>
            </div>

            <button
              type="button"
              disabled={waSharing}
              onClick={async () => {
                if (!activeRecord || !result) return;
                setWaSharing(true);
                setWaShareError(null);
                try {
                  const cedulaVal = String(
                    activeRecord[result.cedulaColumn] ?? activeRecord.N_CEDULA ?? cedulaInput ?? ''
                  );
                  const shareOutcome = await shareAffiliatePngOnWhatsApp(
                    activeRecord,
                    combinedOrderedFields,
                    activeFullName,
                    cedulaVal,
                    settings
                  );
                  setWaShareInfo(shareOutcome);
                } catch {
                  setWaShareError('No se pudo generar la imagen PNG para WhatsApp.');
                } finally {
                  setWaSharing(false);
                }
              }}
              aria-label="Enviar ficha en imagen PNG por WhatsApp"
              className="ml-auto inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-3 w-3" />
              <span>{waSharing ? 'PNG...' : 'WhatsApp'}</span>
            </button>
          </div>

          {waShareError && (
            <div className="border-b border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2 text-xs text-red-800 dark:text-red-200 sm:px-5">
              {waShareError}
            </div>
          )}

          {waShareInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-[11px] text-emerald-950 dark:text-emerald-200 sm:px-5 sm:text-xs">
              <span>
                {waShareInfo.method === 'webshare'
                  ? 'Ficha PNG compartida.'
                  : waShareInfo.copiedImage
                  ? 'PNG descargada y copiada (Ctrl+V en WhatsApp).'
                  : 'PNG descargada. Adjúntala en WhatsApp.'}
              </span>
              <a
                href={waShareInfo.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300 underline underline-offset-4 hover:text-emerald-950 dark:hover:text-emerald-100 whitespace-nowrap"
              >
                Abrir WhatsApp
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <dl
            className="grid grid-cols-12 gap-px"
            style={{ backgroundColor: adaptedColors.borderColor }}
          >
            {combinedOrderedFields.map((col, idx) => {
              const isBoldPerson = isBoldPersonField(col.name);
              const isNPartido = isNPartidoField(col.name);
              const isNum = isNumericColumn(col, result.cedulaColumn);
              const norm = normalizeColKey(col.name);

              const corePlusTerrLength =
                topCoreColumns.length +
                (territorialColumns.length > 0 ? territorialColumns.length : 2);
              const extraIdx = Math.max(0, idx - corePlusTerrLength);
              const spanClass = getFieldGridSpanClass(
                col.name,
                extraIdx,
                remainingColumns.length
              );

              let rawVal = activeRecord[col.name];
              if (norm === 'DEPARTDES') {
                rawVal = activeRecord.DEPARTAMENTO ?? activeRecord.DEPART_DES ?? 'SIN DEPARTAMENTO';
              } else if (norm === 'DISTRITODES') {
                rawVal =
                  activeRecord.DISTRITO_NOMBRE ?? activeRecord.DISTRITO_DES ?? 'SIN DISTRITO';
              }

              return (
                <div
                  key={col.name}
                  className={`${spanClass} px-2.5 py-2 sm:px-4 sm:py-2.5`}
                  style={{ backgroundColor: adaptedColors.cardBgColor }}
                >
                  <dt className="text-[10px] font-medium uppercase tracking-tight sm:tracking-wide text-neutral-500 dark:text-neutral-400 truncate sm:text-[11px]">
                    {formatFieldLabel(col.name, settings.fieldLabels)}
                  </dt>
                  <dd
                    className={`mt-0.5 text-[13px] sm:text-sm leading-snug break-words ${
                      isNum ? 'tabular-nums' : ''
                    } ${
                      isNPartido
                        ? 'font-bold'
                        : isBoldPerson
                        ? 'font-bold text-neutral-950 dark:text-white'
                        : 'font-normal text-neutral-800 dark:text-neutral-200'
                    }`}
                    style={isNPartido ? { color: adaptedColors.nPartidoColor } : undefined}
                  >
                    {formatCellValue(rawVal)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}

      {!loading && result && result.items.length > 1 && (
        <section
          className="overflow-hidden rounded-xl border"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5"
            style={{
              backgroundColor: adaptedColors.coverBgColor,
              color: adaptedColors.coverTextColor,
              borderBottom: `2px solid ${adaptedColors.coverAccentColor}`,
            }}
          >
            <h2 className="text-xs font-semibold">
              Coincidencias encontradas ({result.count})
            </h2>
            <span className="text-[11px] opacity-80 sm:text-xs">
              Selecciona una fila para ver arriba
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 font-medium text-neutral-600 dark:text-neutral-400">
                  {visibleTableColumns.map((col) => (
                    <th key={col.name} className="px-2.5 py-2 whitespace-nowrap sm:px-3.5">
                      {formatFieldLabel(col.name, settings.fieldLabels)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {result.items.map((row, rowIdx) => (
                  <tr
                    key={`${String(row[result.cedulaColumn] ?? rowIdx)}-${rowIdx}`}
                    onClick={() => setSelectedMultiRecord(row)}
                    className="cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
                  >
                    {visibleTableColumns.map((col) => {
                      const isBoldPerson = isBoldPersonField(col.name);
                      const isNPartido = isNPartidoField(col.name);
                      const isNum = isNumericColumn(col, result.cedulaColumn);
                      return (
                        <td
                          key={col.name}
                          className={`px-2.5 py-2 whitespace-nowrap max-w-[180px] sm:max-w-[220px] truncate sm:px-3.5 ${
                            isNum ? 'tabular-nums' : ''
                          } ${
                            isNPartido
                              ? 'font-bold'
                              : isBoldPerson
                              ? 'font-bold text-neutral-950 dark:text-white'
                              : 'text-neutral-800 dark:text-neutral-200'
                          }`}
                          style={isNPartido ? { color: adaptedColors.nPartidoColor } : undefined}
                        >
                          {formatCellValue(row[col.name])}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
