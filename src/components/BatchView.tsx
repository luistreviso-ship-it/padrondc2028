import { AlertCircle, Download, FileText, Upload } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useState } from 'react';
import type {
  BatchResponse,
  PadronRecord,
  PadronStatus,
  SiteSettings,
} from '../types/padron';
import {
  downloadRecordsCsv,
  formatCellValue,
  formatFieldLabel,
  isNumericColumn,
  pickSummaryColumns,
} from '../utils/format';

import type { AdaptedSiteColors } from '../utils/themeColors';

interface BatchViewProps {
  authToken: string;
  settings: SiteSettings;
  adaptedColors: AdaptedSiteColors;
  canExport: boolean;
  status: PadronStatus;
  activeTable: string;
}

export function BatchView({
  authToken,
  settings,
  adaptedColors,
  canExport,
  status,
  activeTable,
}: BatchViewProps) {
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BatchResponse | null>(null);

  const cedulaColumn = status.cedulaColumn || 'N_CEDULA';

  const parseCedulas = (text: string): string[] => {
    const tokens = text
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return Array.from(new Set(tokens)).slice(0, 200);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.split(',')[0]?.trim() ?? '')
      .filter((token) => token.length > 0 && token.toUpperCase() !== cedulaColumn.toUpperCase());
    setRawText(lines.slice(0, 200).join('\n'));
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cedulas = parseCedulas(rawText);
    if (cedulas.length === 0) {
      setError('Pega o carga al menos un número de cédula para consultar el lote.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/padron/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ cedulas, table: activeTable }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'No se pudo procesar la consulta por lote.');
        return;
      }
      setResult(json as BatchResponse);
    } catch {
      setError('Error de red al consultar el lote en Turso.');
    } finally {
      setLoading(false);
    }
  };

  const parsedPreviewCount = parseCedulas(rawText).length;
  const visibleCols = result
    ? pickSummaryColumns(result.columns, result.cedulaColumn, 13)
    : [];

  return (
    <div className="space-y-6">
      <section
        className="rounded-xl border p-6"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              Verificación por Lote ({cedulaColumn})
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Consulta simultánea de hasta 200 cédulas mediante sentencia indexada{' '}
              <span className="font-mono text-neutral-800 dark:text-neutral-200">IN (...)</span>.
            </p>
          </div>

          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />
            Cargar TXT / CSV
            <input
              type="file"
              accept=".txt,.csv"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Ingresa una lista de ${cedulaColumn} separadas por salto de línea o coma...`}
            className="w-full rounded-lg border border-neutral-300 bg-white p-3.5 font-mono text-sm text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              {parsedPreviewCount} cédulas únicas detectadas (máximo 200 por lote)
            </span>

            <div className="flex items-center gap-2.5">
              {rawText && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setResult(null);
                    setError(null);
                  }}
                  className="h-10 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
                >
                  Limpiar
                </button>
              )}
              <button
                type="submit"
                disabled={loading || !status.connected}
                className="inline-flex h-10 items-center gap-2 rounded-lg px-5 text-xs font-medium transition-opacity hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: adaptedColors.primaryButtonColor,
                  color: adaptedColors.primaryButtonTextColor,
                }}
              >
                <FileText className="h-3.5 w-3.5" />
                {loading ? 'Verificando...' : 'Verificar lote'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-5">
          <div
            className="grid grid-cols-1 divide-y divide-neutral-200 rounded-xl border dark:divide-neutral-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="px-6 py-4">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Solicitadas</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {result.totalRequested}
              </div>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs text-emerald-700 dark:text-emerald-400">Encontradas en padrón</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {result.matchedCount}
              </div>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs text-amber-700 dark:text-amber-400">Sin coincidencia</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                {result.missingCount}
              </div>
            </div>
          </div>

          {result.missingCedulas.length > 0 && (
            <section
              className="rounded-xl border p-5"
              style={{
                backgroundColor: adaptedColors.cardBgColor,
                borderColor: adaptedColors.borderColor,
              }}
            >
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Cédulas no localizadas ({result.missingCount})
              </h2>
              <p className="mt-2 font-mono text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 tabular-nums">
                {result.missingCedulas.join(' · ')}
              </p>
            </section>
          )}

          <section
            className="overflow-hidden rounded-xl border"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 px-5 py-4">
              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Registros localizados ({result.matchedCount})
              </div>

              {canExport && result.items.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadRecordsCsv(
                      result.items,
                      result.columns,
                      `lote_${result.table}.csv`
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />
                  Exportar coincidencias
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                    {visibleCols.map((col) => (
                      <th key={col.name} className="px-4 py-3 whitespace-nowrap">
                        {formatFieldLabel(col.name, settings.fieldLabels)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {result.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(visibleCols.length, 1)}
                        className="px-6 py-10 text-center text-sm text-neutral-500 dark:text-neutral-400"
                      >
                        Ninguna de las cédulas ingresadas arrojó coincidencia en {result.table}.
                      </td>
                    </tr>
                  ) : (
                    result.items.map((row, idx) => (
                      <tr
                        key={`${String(row[result.cedulaColumn] ?? idx)}-${idx}`}
                        className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                      >
                        {visibleCols.map((col) => (
                          <td
                            key={col.name}
                            className={`px-4 py-2.5 text-neutral-800 dark:text-neutral-200 whitespace-nowrap max-w-[240px] truncate ${
                              isNumericColumn(col, result.cedulaColumn)
                                ? 'font-mono font-medium tabular-nums text-neutral-900 dark:text-neutral-100'
                                : ''
                            }`}
                          >
                            {formatCellValue(row[col.name])}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
