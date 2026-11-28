import { Activity, AlertCircle, Calendar, Globe, RefreshCw, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminAnalyticsResponse } from '../types/padron';
import type { AdaptedSiteColors } from '../utils/themeColors';

interface AdminAnalyticsDashboardProps {
  authToken: string;
  adaptedColors: AdaptedSiteColors;
}

function formatDateTimeShort(isoOrMs: string): string {
  if (!isoOrMs) return '—';
  const parsed = new Date(isoOrMs);
  if (Number.isNaN(parsed.getTime())) return isoOrMs;
  return new Intl.DateTimeFormat('es-PY', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function summarizeUserAgent(ua: string): string {
  if (!ua) return 'Navegador web';
  const clean = ua.trim();
  if (/iPhone|iPad/i.test(clean)) return 'iOS · Safari/Móvil';
  if (/Android/i.test(clean)) return 'Android · Móvil';
  if (/Edg\//i.test(clean)) return 'Microsoft Edge';
  if (/Chrome\//i.test(clean)) return 'Google Chrome';
  if (/Firefox\//i.test(clean)) return 'Mozilla Firefox';
  if (/Safari\//i.test(clean)) return 'Safari';
  return clean.slice(0, 32);
}

export function AdminAnalyticsDashboard({
  authToken,
  adaptedColors,
}: AdminAnalyticsDashboardProps) {
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await fetch(`/api/admin/analytics?days=${days}&_t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Cache-Control': 'no-cache',
          },
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'No se pudieron cargar las métricas de consultas e IPs.');
          return;
        }
        setData(json as AdminAnalyticsResponse);
        setLastUpdatedAt(
          new Intl.DateTimeFormat('es-PY', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(new Date())
        );
      } catch {
        setError('Error de red al consultar el tablero de métricas.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authToken, days]
  );

  useEffect(() => {
    void fetchAnalytics(false);
    const intervalId = window.setInterval(() => {
      void fetchAnalytics(true);
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [fetchAnalytics]);

  const gridStroke = '#27272A';
  const axisTickColor = '#A1A1AA';
  const tooltipBg = '#18181B';
  const tooltipBorder = '#3F3F46';
  const tooltipText = '#FAFAFA';

  return (
    <div className="space-y-5">
      {/* Controls & KPI strip */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
              Actividad de Consultas y Conexiones por IP
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Seguimiento en tiempo real (actualización automática cada 15s){lastUpdatedAt ? ` · Última lectura ${lastUpdatedAt}` : ''}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-800 dark:bg-neutral-950">
              {([7, 14, 30] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDays(option)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    days === option
                      ? 'bg-white text-neutral-950 shadow-2xs dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100'
                  }`}
                >
                  {option} días
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => void fetchAnalytics(false)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 divide-y divide-neutral-200 dark:divide-neutral-800 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Activity className="h-3.5 w-3.5" style={{ color: adaptedColors.primaryButtonColor }} />
              Consultas ({days}d)
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-neutral-950 dark:text-white tabular-nums">
              {data ? data.summary.totalQueries.toLocaleString('es-ES') : '—'}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Calendar className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Consultas hoy
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-neutral-950 dark:text-white tabular-nums">
              {data ? data.summary.todayQueries.toLocaleString('es-ES') : '—'}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Sesiones / IPs activas
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-neutral-950 dark:text-white tabular-nums">
              {data ? data.summary.activeConnectionsCount.toLocaleString('es-ES') : '—'}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <Globe className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              IPs únicas detectadas
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-neutral-950 dark:text-white tabular-nums">
              {data ? data.summary.uniqueIpsCount.toLocaleString('es-ES') : '—'}
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertCircle className="h-4 w-4 text-red-700 dark:text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Queries by date AreaChart */}
        <section
          className="rounded-xl border p-5"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-neutral-950 dark:text-neutral-100">
                Cantidad de Consultas por Fecha
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Desglose diario entre Cédula directa, Explorador y Lotes.
              </p>
            </div>
          </div>

          <div className="h-72 w-full min-w-0">
            {loading && !data ? (
              <div className="flex h-full items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                Cargando gráfico de consultas...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart
                  data={data?.queriesByDate ?? []}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="gradLookup" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={adaptedColors.primaryButtonColor} stopOpacity={0.35} />
                      <stop offset="95%" stopColor={adaptedColors.primaryButtonColor} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284C7" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0284C7" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      color: tooltipText,
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Area
                    type="monotone"
                    dataKey="lookup"
                    name="Consulta N_CEDULA"
                    stroke={adaptedColors.primaryButtonColor}
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#gradLookup)"
                  />
                  <Area
                    type="monotone"
                    dataKey="explorer"
                    name="Explorador"
                    stroke="#0284C7"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#gradTotal)"
                  />
                  <Area
                    type="monotone"
                    dataKey="batch"
                    name="Por Lote"
                    stroke="#16A34A"
                    strokeWidth={2}
                    fillOpacity={0.12}
                    fill="#16A34A"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Connected IPs BarChart */}
        <section
          className="rounded-xl border p-5"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-neutral-950 dark:text-neutral-100">
                IPs Conectados y Consultas por IP
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Direcciones IP con sesiones activas y volumen de consultas realizadas.
              </p>
            </div>
          </div>

          <div className="h-72 w-full min-w-0">
            {loading && !data ? (
              <div className="flex h-full items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                Cargando gráfico de IPs...
              </div>
            ) : !data || data.ipActivity.length === 0 ? (
              <div className="flex h-full items-center justify-center text-center text-xs text-neutral-500 dark:text-neutral-400 px-6">
                Aún no hay actividad registrada en este período. Realiza una consulta para comenzar a visualizar IPs.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={data.ipActivity}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="ip"
                    width={118}
                    tick={{ fontSize: 11, fill: axisTickColor, fontFamily: 'IBM Plex Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      color: tooltipText,
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="queries"
                    name="Consultas realizadas"
                    fill={adaptedColors.primaryButtonColor}
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  />
                  <Bar
                    dataKey="activeSessions"
                    name="Sesiones activas"
                    fill="#0284C7"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Connected IPs live table */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div className="border-b border-neutral-200 dark:border-neutral-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-neutral-950 dark:text-neutral-100">
            Sesiones e IPs Conectados ({data?.activeSessions.length ?? 0})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 font-medium text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                <th className="px-4 py-2.5 whitespace-nowrap">Dirección IP</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Usuario</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Rol</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Dispositivo / Cliente</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Última actividad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {!data || data.activeSessions.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400"
                  >
                    No hay sesiones activas registradas en este momento.
                  </td>
                </tr>
              ) : (
                data.activeSessions.map((session, idx) => (
                  <tr
                    key={`${session.ip}-${session.username}-${idx}`}
                    className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-neutral-950 dark:text-neutral-100 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                        {session.ip || 'desconocida'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-neutral-900 dark:text-neutral-200 whitespace-nowrap">
                      <span className="font-medium">{session.fullName}</span>{' '}
                      <span className="font-mono text-neutral-500 dark:text-neutral-400">
                        (@{session.username})
                      </span>
                    </td>
                    <td className="px-4 py-2.5 capitalize text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                      {session.role}
                    </td>
                    <td className="px-4 py-2.5 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {summarizeUserAgent(session.userAgent)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-neutral-600 dark:text-neutral-400 whitespace-nowrap tabular-nums">
                      {formatDateTimeShort(session.lastSeenAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
