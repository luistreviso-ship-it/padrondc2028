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

interface LookupViewProps {
  authToken: string;
  settings: SiteSettings;
  status: PadronStatus;
  activeTable: string;
  onGoToSchema: () => void;
  canAccessSchema: boolean;
}

interface RecentSearch {
  cedula: string;
  foundCount: number;
}

export function LookupView({
  authToken,
  settings,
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
    <div className="space-y-3.5">
      {/* Banner del Candidato a Senador + Buscador compacto en una sola vista */}
      <section
        className="overflow-hidden rounded-xl border border-neutral-200 shadow-xs"
        style={{ backgroundColor: settings.cardBgColor }}
      >
        <div
          className="relative overflow-hidden px-5 py-4 sm:px-6"
          style={{
            backgroundColor: settings.coverBgColor,
            color: settings.coverTextColor,
            borderBottom: `3px solid ${settings.coverAccentColor}`,
          }}
        >
          {!bannerError && (
            <img
              src={
                settings.bannerImageUrl ||
                '/src/assets/images/senator_campaign_banner_1795825955697.jpg'
              }
              alt="Banner del candidato a Senador Dani Centurión 2028"
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-55"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${settings.coverBgColor} 38%, rgba(10,10,10,0.45) 100%)`,
            }}
          />

          <div className="relative z-10 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
                <span style={{ color: '#FCA5A5' }}>{settings.organizationLabel}</span>
                <span className="opacity-50" aria-hidden="true">
                  ·
                </span>
                <span className="opacity-95">{settings.movementLabel}</span>
              </div>
              <h1
                className="text-lg font-bold tracking-tight sm:text-xl"
                style={{ textWrap: 'balance' }}
              >
                {settings.mainTitle}
              </h1>
              <p className="text-xs opacity-85">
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
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0"
              >
                <AlertCircle className="h-3.5 w-3.5" />
                Índice en {cedulaColumn} pendiente · Configurar
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5 px-5 py-3.5 sm:px-6">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                id="lookup-cedula-input"
                ref={inputRef}
                type="text"
                value={cedulaInput}
                onChange={(e) => setCedulaInput(e.target.value)}
                placeholder={settings.searchPlaceholder}
                aria-label={`${settings.lookupSectionTitle} (${cedulaColumn})`}
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white pl-10 pr-9 font-mono text-sm text-neutral-950 placeholder:font-sans placeholder:text-xs placeholder:text-neutral-400 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
              {cedulaInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !status.connected}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ backgroundColor: settings.primaryButtonColor }}
            >
              <Search className="h-3.5 w-3.5" />
              {loading ? 'Consultando...' : settings.lookupButtonText}
            </button>
          </div>

          {recentSearches.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
              <span>Recientes:</span>
              {recentSearches.map((item, idx) => (
                <button
                  key={`${item.cedula}-${idx}`}
                  type="button"
                  onClick={() => {
                    setCedulaInput(item.cedula);
                    void executeLookup(item.cedula);
                  }}
                  className="font-mono text-neutral-700 underline decoration-neutral-300 underline-offset-4 hover:text-red-700 hover:decoration-red-700 tabular-nums"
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
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <div>{error}</div>
        </div>
      )}

      {loading && (
        <div
          className="rounded-xl border border-neutral-200 p-4"
          style={{ backgroundColor: settings.cardBgColor }}
        >
          <div className="h-4 w-44 animate-pulse rounded bg-neutral-200" />
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((cell) => (
              <div key={cell} className="space-y-1.5">
                <div className="h-3 w-16 animate-pulse rounded bg-neutral-100" />
                <div className="h-4 w-28 animate-pulse rounded bg-neutral-100" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && result && result.count === 0 && (
        <section
          className="rounded-xl border border-neutral-200 px-5 py-6 text-center"
          style={{ backgroundColor: settings.cardBgColor }}
        >
          <p className="text-sm font-semibold text-neutral-950">
            No se encontraron registros para el número consultado
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Tiempo de consulta:{' '}
            <span className="font-mono tabular-nums">{result.queryTimeMs} ms</span>
          </p>
        </section>
      )}

      {!loading && activeRecord && result && (
        <section
          className="overflow-hidden rounded-xl border border-neutral-200 shadow-xs"
          style={{ backgroundColor: settings.cardBgColor }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
            style={{
              backgroundColor: settings.coverBgColor,
              color: settings.coverTextColor,
              borderBottom: `2px solid ${settings.coverAccentColor}`,
            }}
          >
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate sm:text-lg">
                {activeFullName || 'Registro localizado'}
              </h2>
            </div>

            <div className="flex items-center gap-3 shrink-0">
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
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waSharing ? 'Generando PNG...' : 'Enviar por WhatsApp (PNG)'}
              </button>

              <span className="text-xs font-medium text-emerald-400 whitespace-nowrap tabular-nums">
                {result.queryTimeMs} ms
              </span>
            </div>
          </div>

          {waShareError && (
            <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-800">
              {waShareError}
            </div>
          )}

          {waShareInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-xs text-emerald-950">
              <span>
                {waShareInfo.method === 'webshare'
                  ? 'Ficha PNG compartida correctamente.'
                  : waShareInfo.copiedImage
                  ? 'Imagen PNG descargada y copiada al portapapeles (pégala con Ctrl+V en WhatsApp).'
                  : 'Imagen PNG descargada. Adjúntala en el chat de WhatsApp.'}
              </span>
              <a
                href={waShareInfo.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline underline-offset-4 hover:text-emerald-950 whitespace-nowrap"
              >
                Abrir WhatsApp
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {combinedOrderedFields.map((col) => {
              const isBoldPerson = isBoldPersonField(col.name);
              const isNPartido = isNPartidoField(col.name);
              const isNum = isNumericColumn(col, result.cedulaColumn);
              const norm = normalizeColKey(col.name);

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
                  className="border-b border-r border-neutral-200 px-4 py-2.5"
                >
                  <dt className="text-[11px] font-medium text-neutral-500 truncate">
                    {formatFieldLabel(col.name, settings.fieldLabels)}
                  </dt>
                  <dd
                    className={`mt-0.5 text-sm leading-snug break-words ${
                      isNum ? 'tabular-nums' : ''
                    } ${
                      isNPartido
                        ? 'font-bold'
                        : isBoldPerson
                        ? 'font-bold text-neutral-950'
                        : 'text-neutral-900'
                    }`}
                    style={isNPartido ? { color: settings.nPartidoColor } : undefined}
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
          className="overflow-hidden rounded-xl border border-neutral-200"
          style={{ backgroundColor: settings.cardBgColor }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
            style={{
              backgroundColor: settings.coverBgColor,
              color: settings.coverTextColor,
              borderBottom: `2px solid ${settings.coverAccentColor}`,
            }}
          >
            <h2 className="text-xs font-semibold">
              Coincidencias encontradas ({result.count})
            </h2>
            <span className="text-xs opacity-80 tabular-nums">
              {result.queryTimeMs} ms · Selecciona una fila para ver arriba
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 font-medium text-neutral-600">
                  {visibleTableColumns.map((col) => (
                    <th key={col.name} className="px-3.5 py-2 whitespace-nowrap">
                      {formatFieldLabel(col.name, settings.fieldLabels)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {result.items.map((row, rowIdx) => (
                  <tr
                    key={`${String(row[result.cedulaColumn] ?? rowIdx)}-${rowIdx}`}
                    onClick={() => setSelectedMultiRecord(row)}
                    className="cursor-pointer transition-colors hover:bg-neutral-50"
                  >
                    {visibleTableColumns.map((col) => {
                      const isBoldPerson = isBoldPersonField(col.name);
                      const isNPartido = isNPartidoField(col.name);
                      const isNum = isNumericColumn(col, result.cedulaColumn);
                      return (
                        <td
                          key={col.name}
                          className={`px-3.5 py-2 whitespace-nowrap max-w-[220px] truncate ${
                            isNum ? 'tabular-nums' : ''
                          } ${
                            isNPartido
                              ? 'font-bold'
                              : isBoldPerson
                              ? 'font-bold text-neutral-950'
                              : 'text-neutral-900'
                          }`}
                          style={isNPartido ? { color: settings.nPartidoColor } : undefined}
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
