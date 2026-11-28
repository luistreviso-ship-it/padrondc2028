import {
  Download,
  FileSpreadsheet,
  Layers,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Table2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminView } from './components/AdminView';
import { AuthGate } from './components/AuthGate';
import { BatchView } from './components/BatchView';
import { ConnectionNotice } from './components/ConnectionNotice';
import { ExplorerView } from './components/ExplorerView';
import { LookupView } from './components/LookupView';
import { SchemaView } from './components/SchemaView';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import type {
  ActiveTab,
  AppUser,
  AuthStateResponse,
  PadronStatus,
  ResolvedTheme,
  SiteSettings,
  ThemePreference,
} from './types/padron';
import { adaptSettingsForTheme } from './utils/themeColors';

const DEFAULT_SETTINGS: SiteSettings = {
  organizationLabel: 'ANR - Partido Colorado',
  movementLabel: 'Movimiento Colorado Añetete / Arnoldo Wiens Presidente 2028',
  mainTitle: 'Padrón General 2026 - Dani Centurión Senador 2028',
  subtitle: 'Consulta directa indexada por N_CEDULA',
  sidebarBrand: 'ANR · Partido Colorado',
  sidebarFooterTitle: 'Movimiento Colorado Añetete',
  sidebarFooterSubtitle: 'Arnoldo Wiens Presidente 2028',
  lookupSectionTitle: 'Consulta de Padrón',
  lookupButtonText: 'Consultar',
  searchPlaceholder: 'Ingresa número de N_CEDULA (ej. 1234567)',
  footerProgramInfo: 'Padrón General 2026 · Sistema de Consulta Electoral',
  footerDeveloperInfo: 'Desarrollado por Luis Treviso',
  bannerImageUrl: '/assets/images/senator_campaign_banner_1795825955697.jpg',
  faviconImageUrl: '/assets/images/padron_anr_favicon_1795825954614.jpg',
  coverBgColor: '#0A0A0A',
  coverTextColor: '#FFFFFF',
  coverAccentColor: '#B91C1C',
  pageBgColor: '#F5F5F5',
  cardBgColor: '#FFFFFF',
  primaryButtonColor: '#B91C1C',
  sidebarBgColor: '#0A0A0A',
  nPartidoColor: '#B91C1C',
  fieldLabels: {},
};

const TAB_TITLES: Record<ActiveTab, string> = {
  lookup: 'Consulta directa',
  explorer: 'Explorador del padrón',
  batch: 'Verificación por lote',
  schema: 'Esquema e índice',
  admin: 'Administración',
};

const THEME_STORAGE_KEY = 'padron_theme_mode';

function readStoredThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export default function App() {
  const [authToken, setAuthToken] = useState<string>('');
  const [authUser, setAuthUser] = useState<AppUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [tursoConfigured, setTursoConfigured] = useState(true);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);

  const [themePreference, setThemePreference] = useState<ThemePreference>(readStoredThemePreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('lookup');
  const [status, setStatus] = useState<PadronStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [activeTable, setActiveTable] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: ResolvedTheme =
    themePreference === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePreference;

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage errors
    }
  }, [themePreference]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const adaptedColors = useMemo(
    () => adaptSettingsForTheme(settings, resolvedTheme),
    [settings, resolvedTheme]
  );

  useEffect(() => {
    document.title = settings.mainTitle;
  }, [settings.mainTitle]);

  useEffect(() => {
    const rawHref =
      settings.faviconImageUrl || '/assets/images/padron_anr_favicon_1795825954614.jpg';
    const normalizedHref = rawHref.startsWith('/src/assets/')
      ? rawHref.replace(/^\/src\/assets\//, '/assets/')
      : rawHref;

    let finalHref = normalizedHref;
    let iconType = '';
    const dataMimeMatch = normalizedHref.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
    if (dataMimeMatch) {
      iconType = dataMimeMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMimeMatch[1].toLowerCase();
    } else {
      const lower = normalizedHref.toLowerCase();
      if (lower.includes('.png')) iconType = 'image/png';
      else if (lower.includes('.webp')) iconType = 'image/webp';
      else if (lower.includes('.ico')) iconType = 'image/x-icon';
      else if (lower.includes('.jpg') || lower.includes('.jpeg')) iconType = 'image/jpeg';

      // Bust browser icon cache on non-data URLs so changes show immediately in tabs
      if (/^(https?:\/\/|\/)/i.test(normalizedHref)) {
        const sep = normalizedHref.includes('?') ? '&' : '?';
        finalHref = `${normalizedHref}${sep}v=${encodeURIComponent(normalizedHref.slice(-24))}_${Date.now()}`;
      }
    }

    document
      .querySelectorAll<HTMLLinkElement>(
        'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
      )
      .forEach((el) => el.remove());

    const rels: ('icon' | 'shortcut icon' | 'apple-touch-icon')[] = [
      'icon',
      'shortcut icon',
      'apple-touch-icon',
    ];
    rels.forEach((rel) => {
      const link = document.createElement('link');
      link.rel = rel;
      if (iconType && rel !== 'apple-touch-icon') {
        link.type = iconType;
      }
      link.href = finalHref;
      document.head.appendChild(link);
    });
  }, [settings.faviconImageUrl]);

  const loadAuthState = useCallback(async (tokenOverride?: string) => {
    setLoadingAuth(true);
    try {
      const headers: Record<string, string> = {};
      const tokenToUse = tokenOverride ?? '';
      if (tokenToUse) {
        headers.Authorization = `Bearer ${tokenToUse}`;
      }
      const res = await fetch('/api/auth/state', { headers });
      const data = (await res.json()) as AuthStateResponse;
      setTursoConfigured(data.configured);
      setNeedsSetup(data.needsSetup);
      if (data.settings) {
        setSettings(data.settings);
      }
      if (data.authenticated && data.user) {
        setAuthUser(data.user);
      } else {
        setAuthUser(null);
        setAuthToken('');
      }
    } catch {
      setTursoConfigured(false);
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    void loadAuthState();
  }, [loadAuthState]);

  const loadCount = useCallback(
    async (tableName: string, token: string, forceRefresh = false) => {
      try {
        const params = new URLSearchParams({ table: tableName });
        if (forceRefresh) params.set('refresh', '1');
        const res = await fetch(`/api/padron/count?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as { table: string; totalRows: number };
        setStatus((prev) =>
          prev && prev.activeTable === json.table
            ? { ...prev, totalRows: json.totalRows }
            : prev
        );
      } catch {
        // Non-critical background count
      }
    },
    []
  );

  const loadStatus = useCallback(
    async (token: string, requestedTable?: string, forceRefresh = false) => {
      if (!token) return;
      setLoadingStatus(true);
      try {
        const params = new URLSearchParams();
        if (requestedTable) params.set('table', requestedTable);
        if (forceRefresh) params.set('refresh', '1');
        const qs = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`/api/padron/status${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setAuthToken('');
          setAuthUser(null);
          return;
        }
        const data = (await res.json()) as PadronStatus;
        setStatus(data);
        if (data.activeTable) {
          setActiveTable(data.activeTable);
          if (typeof data.totalRows !== 'number') {
            void loadCount(data.activeTable, token, forceRefresh);
          }
        }
      } catch {
        setStatus({
          configured: true,
          connected: false,
          error: 'No se pudo contactar al servidor backend.',
        });
      } finally {
        setLoadingStatus(false);
      }
    },
    [loadCount]
  );

  useEffect(() => {
    if (authToken && authUser) {
      void loadStatus(authToken);
    }
  }, [authToken, authUser, loadStatus]);

  const navItems = useMemo(() => {
    if (!authUser) return [];
    const perms = authUser.permissions;
    const isAdmin = authUser.role === 'admin';
    const items: { id: ActiveTab; label: string; icon: typeof Search }[] = [];
    if (isAdmin || perms.canLookup) {
      items.push({ id: 'lookup', label: 'Consulta N_CEDULA', icon: Search });
    }
    if (isAdmin || perms.canExplorer) {
      items.push({ id: 'explorer', label: 'Explorador', icon: Table2 });
    }
    if (isAdmin || perms.canBatch) {
      items.push({ id: 'batch', label: 'Consulta por Lote', icon: FileSpreadsheet });
    }
    if (isAdmin || perms.canSchema) {
      items.push({ id: 'schema', label: 'Esquema e Índice', icon: Layers });
    }
    if (isAdmin || perms.canManageUsers || perms.canCustomizeSite) {
      items.push({ id: 'admin', label: 'Administración', icon: ShieldCheck });
    }
    return items;
  }, [authUser]);

  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((item) => item.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [navItems, activeTab]);

  const handleAuthenticated = (token: string, user: AppUser, nextSettings: SiteSettings) => {
    setAuthToken(token);
    setAuthUser(user);
    setNeedsSetup(false);
    setSettings(nextSettings);
  };

  const handleLogout = async () => {
    if (authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    setAuthToken('');
    setAuthUser(null);
    setStatus(null);
  };

  const handleChangeTable = async (tableName: string) => {
    setActiveTable(tableName);
    await loadStatus(authToken, tableName);
  };

  const handleExportCurrentTable = async () => {
    if (!activeTable || !authToken) return;
    try {
      const res = await fetch(`/api/padron/export?table=${encodeURIComponent(activeTable)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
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
      // Ignore transient download error
    }
  };

  if (loadingAuth) {
    return (
      <div
        className="flex min-h-screen items-center justify-center p-6"
        style={{ backgroundColor: adaptedColors.pageBgColor }}
      >
        <div
          className="w-full max-w-md rounded-xl border p-6"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <div className="h-5 w-48 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-4 h-10 w-full animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
        </div>
      </div>
    );
  }

  if (!tursoConfigured) {
    return (
      <div
        className="min-h-screen p-6 sm:p-10"
        style={{ backgroundColor: adaptedColors.pageBgColor }}
      >
        <div className="mx-auto max-w-3xl">
          <ConnectionNotice
            status={{ configured: false, connected: false }}
            onRetry={() => void loadAuthState()}
            retrying={loadingAuth}
          />
        </div>
      </div>
    );
  }

  if (!authUser || !authToken) {
    return (
      <AuthGate
        needsSetup={needsSetup}
        settings={settings}
        adaptedColors={adaptedColors}
        themePreference={themePreference}
        onThemeChange={setThemePreference}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const canExport = authUser.role === 'admin' || authUser.permissions.canExport;
  const canSchema = authUser.role === 'admin' || authUser.permissions.canSchema;
  const isConnectedWithTable = Boolean(status?.connected && activeTable);

  return (
    <div
      className="min-h-screen text-neutral-950 dark:text-neutral-100 lg:flex"
      style={{ backgroundColor: adaptedColors.pageBgColor }}
    >
      {/* Desktop Sidebar */}
      <aside
        className="hidden w-64 shrink-0 flex-col border-r border-neutral-800 text-white lg:flex"
        style={{ backgroundColor: adaptedColors.sidebarBgColor }}
      >
        <div
          className="flex h-12 items-center gap-2.5 px-4"
          style={{ borderBottom: `2px solid ${adaptedColors.coverAccentColor}` }}
        >
          <img
            src={
              (settings.faviconImageUrl || '/assets/images/padron_anr_favicon_1795825954614.jpg').replace(
                /^\/src\/assets\//,
                '/assets/'
              )
            }
            alt="Escudo ANR"
            referrerPolicy="no-referrer"
            className="h-6 w-6 rounded-sm object-cover shrink-0"
          />
          <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap truncate">
            {settings.sidebarBrand}
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navegación principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-white'
                    : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: adaptedColors.primaryButtonColor,
                        color: adaptedColors.primaryButtonTextColor,
                      }
                    : undefined
                }
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-white' : 'text-neutral-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 text-xs text-neutral-300">
          <div className="font-semibold text-white">{settings.sidebarFooterTitle}</div>
          <div className="mt-0.5 font-medium" style={{ color: '#FCA5A5' }}>
            {settings.sidebarFooterSubtitle}
          </div>
          <div className="mt-3 border-t border-white/10 pt-2.5 text-neutral-400">
            <div className="font-medium text-neutral-200 truncate">{authUser.fullName}</div>
            <div className="font-mono text-[11px] text-neutral-400 truncate">
              @{authUser.username} · {authUser.role}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="flex h-full w-64 flex-col border-r border-neutral-800 text-white"
            style={{ backgroundColor: adaptedColors.sidebarBgColor }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex h-12 items-center justify-between px-4"
              style={{ borderBottom: `2px solid ${adaptedColors.coverAccentColor}` }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <img
                  src={
                    (
                      settings.faviconImageUrl ||
                      '/assets/images/padron_anr_favicon_1795825954614.jpg'
                    ).replace(/^\/src\/assets\//, '/assets/')
                  }
                  alt="Escudo ANR"
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 rounded-sm object-cover shrink-0"
                />
                <span className="font-display text-sm font-bold text-white truncate">
                  {settings.sidebarBrand}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap ${
                      isActive
                        ? ''
                        : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                    }`}
                    style={
                      isActive
                        ? {
                            backgroundColor: adaptedColors.primaryButtonColor,
                            color: adaptedColors.primaryButtonTextColor,
                          }
                        : undefined
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-4 text-xs text-neutral-300">
              <div className="font-semibold text-white">{settings.sidebarFooterTitle}</div>
              <div className="mt-0.5 font-medium" style={{ color: '#FCA5A5' }}>
                {settings.sidebarFooterSubtitle}
              </div>
              <div className="mt-3 border-t border-white/10 pt-2.5 text-neutral-400">
                <div className="font-medium text-neutral-200 truncate">{authUser.fullName}</div>
                <div className="font-mono text-[11px] text-neutral-400 truncate">
                  @{authUser.username} · {authUser.role}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex h-12 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5 lg:px-6"
          style={{
            backgroundColor: adaptedColors.coverBgColor,
            color: adaptedColors.coverTextColor,
            borderBottom: `2px solid ${adaptedColors.coverAccentColor}`,
          }}
        >
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/15 text-white/80 hover:bg-white/10 hover:text-white lg:hidden shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
              <span className="sm:hidden font-semibold truncate">
                {settings.organizationLabel}
              </span>
              <span className="hidden sm:inline font-medium truncate">
                {settings.mainTitle}
              </span>
              <span className="hidden sm:inline opacity-60" aria-hidden="true">
                /
              </span>
              <span className="hidden sm:inline font-medium opacity-85 truncate">
                {TAB_TITLES[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeSwitcher preference={themePreference} onChange={setThemePreference} />

            {isConnectedWithTable && canExport && (
              <button
                type="button"
                onClick={() => void handleExportCurrentTable()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 sm:px-3 text-xs font-medium text-white transition-colors hover:bg-white/15 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" style={{ color: '#FCA5A5' }} />
                <span className="hidden sm:inline">Exportar CSV</span>
                <span className="sm:hidden">CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-2 sm:px-2.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/15 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-2.5 sm:p-4 lg:p-5">
          {activeTab === 'admin' ? (
            <AdminView
              authToken={authToken}
              currentUser={authUser}
              settings={settings}
              adaptedColors={adaptedColors}
              columns={status?.columns ?? []}
              onSettingsSaved={(next) => setSettings(next)}
            />
          ) : loadingStatus && !status ? (
            <div
              className="rounded-xl border p-5"
              style={{
                backgroundColor: adaptedColors.cardBgColor,
                borderColor: adaptedColors.borderColor,
              }}
            >
              <div className="h-5 w-56 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
              <div className="mt-4 h-10 w-full animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
            </div>
          ) : !status || !status.configured || !status.connected || !activeTable ? (
            <ConnectionNotice
              status={
                status ?? {
                  configured: false,
                  connected: false,
                }
              }
              onRetry={() => void loadStatus(authToken, activeTable || undefined)}
              retrying={loadingStatus}
            />
          ) : (
            <>
              {activeTab === 'lookup' && (
                <LookupView
                  authToken={authToken}
                  settings={settings}
                  adaptedColors={adaptedColors}
                  status={status}
                  activeTable={activeTable}
                  onGoToSchema={() => setActiveTab('schema')}
                  canAccessSchema={canSchema}
                />
              )}
              {activeTab === 'explorer' && (
                <ExplorerView
                  authToken={authToken}
                  settings={settings}
                  adaptedColors={adaptedColors}
                  canExport={canExport}
                  status={status}
                  activeTable={activeTable}
                />
              )}
              {activeTab === 'batch' && (
                <BatchView
                  authToken={authToken}
                  settings={settings}
                  adaptedColors={adaptedColors}
                  canExport={canExport}
                  status={status}
                  activeTable={activeTable}
                />
              )}
              {activeTab === 'schema' && (
                <SchemaView
                  authToken={authToken}
                  status={status}
                  activeTable={activeTable}
                  onChangeTable={handleChangeTable}
                  onRefreshStatus={(tbl) => loadStatus(authToken, tbl, true)}
                />
              )}
            </>
          )}
        </main>

        <footer
          className="border-t px-3 py-2 text-[10px] text-neutral-600 dark:text-neutral-400 sm:px-5 sm:text-[11px] lg:px-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
          style={{
            backgroundColor: adaptedColors.cardBgColor,
            borderColor: adaptedColors.borderColor,
          }}
        >
          <span>{settings.footerProgramInfo}</span>
          <span className="font-medium text-neutral-800 dark:text-neutral-200">{settings.footerDeveloperInfo}</span>
        </footer>
      </div>
    </div>
  );
}
