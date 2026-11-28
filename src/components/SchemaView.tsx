import { AlertCircle, CheckCircle2, Database, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { PadronStatus } from '../types/padron';

interface SchemaViewProps {
  authToken: string;
  status: PadronStatus;
  activeTable: string;
  onChangeTable: (table: string) => void;
  onRefreshStatus: (table?: string) => Promise<void>;
}

export function SchemaView({
  authToken,
  status,
  activeTable,
  onChangeTable,
  onRefreshStatus,
}: SchemaViewProps) {
  const [creatingIndex, setCreatingIndex] = useState(false);
  const [indexMessage, setIndexMessage] = useState<string | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);

  const handleEnsureIndex = async () => {
    if (!activeTable) return;
    setCreatingIndex(true);
    setIndexMessage(null);
    setIndexError(null);

    try {
      const res = await fetch('/api/padron/ensure-index', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ table: activeTable }),
      });
      const json = await res.json();
      if (!res.ok) {
        setIndexError(json.error || 'No se pudo crear el índice en Turso.');
        return;
      }
      setIndexMessage(
        `Índice "${json.indexName}" verificado correctamente en ${json.elapsedMs} ms.`
      );
      await onRefreshStatus(activeTable);
    } catch {
      setIndexError('Error de red al intentar crear el índice.');
    } finally {
      setCreatingIndex(false);
    }
  };

  const columns = status.columns ?? [];
  const indexes = status.indexes ?? [];
  const tables = status.tables ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Esquema e Índice en Turso
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Inspección en vivo de tablas, columnas e índices sobre{' '}
              <span className="font-mono text-slate-900">
                {status.cedulaColumn || 'N_CEDULA'}
              </span>
              .
            </p>
          </div>

          <button
            type="button"
            onClick={() => onRefreshStatus(activeTable)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 text-slate-600" />
            Actualizar esquema
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-4">
            <div className="text-xs text-slate-500">Tabla seleccionada</div>
            {tables.length > 1 ? (
              <select
                value={activeTable}
                onChange={(e) => onChangeTable(e.target.value)}
                aria-label="Seleccionar tabla de Turso"
                className="mt-1.5 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-sm font-medium text-slate-900"
              >
                {tables.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name} {t.hasCedulaColumn ? `(${t.cedulaColumn})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-1.5 font-mono text-base font-semibold text-slate-900">
                {activeTable || '—'}
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Registros totales</div>
            <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
              {typeof status.totalRows === 'number'
                ? status.totalRows.toLocaleString('es-ES')
                : '—'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Estado del índice N_CEDULA</div>
            <div className="mt-1.5 flex items-center gap-2">
              {status.hasCedulaIndex ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span className="text-sm font-medium text-emerald-800">
                    Indexado ({status.cedulaColumn})
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
                  <span className="text-sm font-medium text-amber-800">
                    {status.cedulaColumn
                      ? `Sin índice en ${status.cedulaColumn}`
                      : 'Columna N_CEDULA no detectada'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {status.cedulaColumn && !status.hasCedulaIndex && (
          <div className="mt-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-amber-900">
              Crear un índice sobre <span className="font-mono font-semibold">{status.cedulaColumn}</span>{' '}
              acelera las consultas exactas y por lote en tablas grandes.
            </div>
            <button
              type="button"
              disabled={creatingIndex}
              onClick={handleEnsureIndex}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="h-3.5 w-3.5" />
              {creatingIndex ? 'Creando índice...' : `Crear índice en ${status.cedulaColumn}`}
            </button>
          </div>
        )}

        {status.relation && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            Relación territorial activa:{' '}
            <span className="font-mono font-medium text-slate-900">
              {status.relation.sourceTable} ({status.relation.sourceDepartCol},{' '}
              {status.relation.sourceDistritoCol})
            </span>{' '}
            →{' '}
            <span className="font-mono font-medium text-slate-900">
              {status.relation.lookupTable}
            </span>{' '}
            ({[status.relation.departDesCol, status.relation.distritoDesCol]
              .filter(Boolean)
              .join(', ')})
          </div>
        )}

        {indexMessage && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
            {indexMessage}
          </div>
        )}
        {indexError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {indexError}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Columnas detectadas ({columns.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                  <th className="px-4 py-2.5">Columna</th>
                  <th className="px-4 py-2.5">Tipo</th>
                  <th className="px-4 py-2.5">Restricciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {columns.map((col) => (
                  <tr key={col.name}>
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                      {col.name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {col.type || 'ANY'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {[
                        col.pk ? 'PRIMARY KEY' : null,
                        col.notnull ? 'NOT NULL' : null,
                        col.name === status.cedulaColumn ? 'Índice de consulta' : null,
                        col.fromRelation && status.relation
                          ? `Relación ${status.relation.lookupTable}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Índices registrados ({indexes.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                  <th className="px-4 py-2.5">Índice</th>
                  <th className="px-4 py-2.5">Columnas</th>
                  <th className="px-4 py-2.5">Tipo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {indexes.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                      No hay índices secundarios registrados en esta tabla.
                    </td>
                  </tr>
                ) : (
                  indexes.map((idx) => (
                    <tr key={idx.name}>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                        {idx.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {idx.columns.join(', ') || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {idx.unique ? 'UNIQUE' : 'INDEX'} · {idx.origin}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
