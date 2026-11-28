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
    <section className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
            {isMissingConfig ? (
              <Database className="h-5 w-5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-700 dark:text-red-400" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
              {isMissingConfig
                ? 'Conexión a Turso pendiente de configuración'
                : 'No se pudo establecer conexión con Turso'}
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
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
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
          {retrying ? 'Verificando...' : 'Reintentar conexión'}
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 border-t border-neutral-200 dark:border-neutral-800 pt-6 lg:grid-cols-2">
        <div>
          <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Variables requeridas en el servidor
          </h2>
          <dl className="mt-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-neutral-50 text-xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-950">
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-neutral-900 dark:text-neutral-100">TURSO_DATABASE_URL</dt>
              <dd className="text-neutral-600 dark:text-neutral-400">URL libsql:// de tu base en Turso</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-neutral-900 dark:text-neutral-100">TURSO_AUTH_TOKEN</dt>
              <dd className="text-neutral-600 dark:text-neutral-400">Token de lectura o escritura</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="font-mono font-medium text-neutral-900 dark:text-neutral-100">TURSO_TABLE_NAME</dt>
              <dd className="text-neutral-600 dark:text-neutral-400">Opcional (detección automática)</dd>
            </div>
          </dl>
        </div>

        <div>
          <h2 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Índice recomendado en Turso para N_CEDULA
          </h2>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200">
{`CREATE INDEX IF NOT EXISTS idx_padron_n_cedula
ON tu_tabla_padron (N_CEDULA);`}
          </pre>
        </div>
      </div>
    </section>
  );
}
