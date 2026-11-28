import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import type {
  ListResponse,
  PadronRecord,
  PadronStatus,
  SiteSettings,
} from '../types/padron';
import {
  formatCellValue,
  formatFieldLabel,
  isNumericColumn,
  sortPadronColumns,
} from '../utils/format';

import type { AdaptedSiteColors } from '../utils/themeColors';

interface ExplorerViewProps {
  authToken: string;
  settings: SiteSettings;
  adaptedColors: AdaptedSiteColors;
  canExport: boolean;
  status: PadronStatus;
  activeTable: string;
}

export function ExplorerView({
  authToken,
  settings,
  adaptedColors,
  canExport,
  status,
  activeTable,
}: ExplorerViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [searchCol, setSearchCol] = useState<string>(status.cedulaColumn || '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortDir, setSortDir] = useState<'ASC' | 'DESC'>('ASC');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ListResponse | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSearchCol(status.cedulaColumn || status.columns?.[0]?.name || '');
    setPage(1);
  }, [activeTable, status.cedulaColumn, status.columns]);

  const fetchList = useCallback(async () => {
    if (!status.connected || !activeTable) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        table: activeTable,
        page: String(page),
        pageSize: String(pageSize),
        sortDir,
      });
      if (appliedSearch) {
        params.set('q', appliedSearch);
      }
      if (searchCol) {
        params.set('searchCol', searchCol);
      }

      const res = await fetch(`/api/padron/list?${params.toString()}`, {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'No se pudo cargar el listado del padrón.');
        return;
      }
      setData(json as ListResponse);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Error de conexión al consultar el padrón.');
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [authToken, status.connected, activeTable, page, pageSize, sortDir, appliedSearch, searchCol]);

  useEffect(() => {
    fetchList();
    return () => abortRef.current?.abort();
  }, [fetchList]);

  const handleFilterSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleExportCsv = async () => {
    if (!canExport) return;
    const params = new URLSearchParams({ table: activeTable });
    if (appliedSearch) params.set('q', appliedSearch);
    if (searchCol) params.set('searchCol', searchCol);
    try {
      const res = await fetch(`/api/padron/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error || 'No se pudo exportar el archivo CSV.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `padron_${activeTable}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setError('Error de red al exportar CSV.');
    }
  };

  const rawColumns = data?.columns ?? status.columns ?? [];
  const cedulaColumn = data?.cedulaColumn ?? status.cedulaColumn ?? null;
  const columns = sortPadronColumns(rawColumns, cedulaColumn, true);

  return (
    <div className="space-y-5">
      <section
        className="rounded-xl border p-5"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Explorador del Padrón
            </h1>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              Tabla <span className="font-mono text-neutral-800 dark:text-neutral-200">{activeTable}</span> · Ordenado por{' '}
              <span className="font-mono text-neutral-800 dark:text-neutral-200">
                {cedulaColumn || columns[0]?.name || '—'}
              </span>
              {data ? ` · ${data.total.toLocaleString('es-ES')} registros encontrados` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'ASC' ? 'DESC' : 'ASC'))}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              {sortDir === 'ASC' ? (
                <ArrowUp className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
              ) : (
                <ArrowDown className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
              )}
              {cedulaColumn || 'Índice'} {sortDir}
            </button>

            {canExport && (
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={!data || data.total === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />
                Exportar CSV
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleFilterSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <select
            value={searchCol}
            onChange={(e) => setSearchCol(e.target.value)}
            aria-label="Columna de filtrado"
            className="h-10 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 focus:border-red-700 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 sm:w-52"
          >
            {columns.map((col) => (
              <option key={col.name} value={col.name}>
                Filtrar por {col.name}
              </option>
            ))}
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                searchCol === cedulaColumn
                  ? `Prefijo de ${searchCol}...`
                  : `Buscar texto en ${searchCol}...`
              }
              className="h-10 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-3 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
            />
          </div>

          <button
            type="submit"
            className="h-10 rounded-lg px-4 text-xs font-medium transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
            style={{
              backgroundColor: adaptedColors.primaryButtonColor,
              color: adaptedColors.primaryButtonTextColor,
            }}
          >
            Aplicar filtro
          </button>

          {appliedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
              className="h-10 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              Limpiar
            </button>
          )}
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          {error}
        </div>
      )}

      <section
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                {columns.map((col) => (
                  <th key={col.name} className="px-4 py-3 whitespace-nowrap">
                    {formatFieldLabel(col.name, settings.fieldLabels)}
                    {col.name === cedulaColumn ? ' (Índice)' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {loading &&
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    {columns.map((col) => (
                      <td key={col.name} className="px-4 py-3">
                        <div className="h-4 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                      </td>
                    ))}
                  </tr>
                ))}

              {!loading && data && data.items.length === 0 && (
                <tr>
                  <td
                    colSpan={Math.max(columns.length, 1)}
                    className="px-6 py-12 text-center text-sm text-neutral-500 dark:text-neutral-400"
                  >
                    No hay registros que coincidan con el criterio actual.
                  </td>
                </tr>
              )}

              {!loading &&
                data &&
                data.items.map((row, rowIdx) => (
                  <tr
                    key={`${String(cedulaColumn ? row[cedulaColumn] : rowIdx)}-${rowIdx}`}
                    className="transition-colors hover:bg-red-50/40 dark:hover:bg-neutral-800/40"
                  >
                    {columns.map((col) => (
                      <td
                        key={col.name}
                        className={`px-4 py-2.5 text-neutral-800 dark:text-neutral-200 whitespace-nowrap max-w-[260px] truncate ${
                          isNumericColumn(col, cedulaColumn)
                            ? 'font-mono tabular-nums font-medium text-neutral-900 dark:text-neutral-100'
                            : ''
                        }`}
                      >
                        {formatCellValue(row[col.name])}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950/60 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-xs text-neutral-600 dark:text-neutral-400">
            <label htmlFor="page-size-select" className="whitespace-nowrap">
              Filas por página
            </label>
            <select
              id="page-size-select"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 rounded-md border border-neutral-300 bg-white px-2 text-xs text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            {data && (
              <span className="tabular-nums">
                Página {data.page} de {Math.max(data.totalPages, 1)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Anterior
            </button>
            <button
              type="button"
              disabled={loading || !data || page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              Siguiente
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
