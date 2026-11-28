import { AlertCircle, Database, RefreshCw } from 'lucide-react';
import type { PadronStatus } from '../types/padron';

interface ConnectionNoticeProps {
  status: PadronStatus;
  onRetry: () => void;
  retrying: boolean;
}

export function ConnectionNotice({ status, onRetry, retrying }: ConnectionNoticeProps) {
  const isMissingConfig = !status.configured;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            {isMissingConfig ? (
              <Database className="h-5 w-5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-700" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              {isMissingConfig
                ? 'Conexión a Turso pendiente de configuración'
                : 'No se pudo establecer conexión con Turso'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {isMissingConfig
                ? 'Agrega las credenciales de tu base de datos Turso en las variables de entorno del servidor (panel Secrets) para habilitar las consultas en tiempo real.'
                : status.error ||
                  status.warning ||
                  'Verifica que la URL y el token de acceso en Turso sean válidos.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
          {retrying ? 'Verificando...' : 'Reintentar conexión'}
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 lg:grid-cols-2">
        <div>
          <h2 className="text-xs font-semibold text-slate-900">
            Variables requeridas en el servidor
          </h2>
          <dl className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 text-xs">
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-slate-900">TURSO_DATABASE_URL</dt>
              <dd className="text-slate-600">URL libsql:// de tu base en Turso</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-slate-900">TURSO_AUTH_TOKEN</dt>
              <dd className="text-slate-600">Token de lectura o escritura</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-slate-900">TURSO_TABLE_NAME</dt>
              <dd className="text-slate-600">Opcional (detección automática)</dd>
            </div>
          </dl>
        </div>

        <div>
          <h2 className="text-xs font-semibold text-slate-900">
            Índice recomendado en Turso para N_CEDULA
          </h2>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
{`CREATE INDEX IF NOT EXISTS idx_padron_n_cedula
ON tu_tabla_padron (N_CEDULA);`}
          </pre>
        </div>
      </div>
    </section>
  );
}
