import {
  AlertCircle,
  BarChart3,
  Check,
  Image as ImageIcon,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AdminAnalyticsDashboard } from './AdminAnalyticsDashboard';
import type {
  AppUser,
  ColumnInfo,
  SiteSettings,
  UserPermissions,
  UserRole,
} from '../types/padron';
import { getDefaultFieldLabel } from '../utils/format';
import type { AdaptedSiteColors } from '../utils/themeColors';

interface AdminViewProps {
  authToken: string;
  currentUser: AppUser;
  settings: SiteSettings;
  adaptedColors: AdaptedSiteColors;
  columns: ColumnInfo[];
  onSettingsSaved: (nextSettings: SiteSettings) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  consultor: 'Consultor',
  personalizado: 'Personalizado',
};

const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, UserPermissions> = {
  admin: {
    canLookup: true,
    canExplorer: true,
    canBatch: true,
    canExport: true,
    canSchema: true,
    canManageUsers: true,
    canCustomizeSite: true,
  },
  supervisor: {
    canLookup: true,
    canExplorer: true,
    canBatch: true,
    canExport: true,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
  consultor: {
    canLookup: true,
    canExplorer: false,
    canBatch: false,
    canExport: false,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
  personalizado: {
    canLookup: true,
    canExplorer: false,
    canBatch: false,
    canExport: false,
    canSchema: false,
    canManageUsers: false,
    canCustomizeSite: false,
  },
};

const PERMISSION_ITEMS: { key: keyof UserPermissions; label: string; description: string }[] = [
  { key: 'canLookup', label: 'Consulta N_CEDULA', description: 'Consultar registros individuales por cédula.' },
  { key: 'canExplorer', label: 'Explorador', description: 'Navegar y filtrar el listado completo del padrón.' },
  { key: 'canBatch', label: 'Consulta por Lote', description: 'Verificar múltiples cédulas en una sola solicitud.' },
  { key: 'canExport', label: 'Exportar CSV', description: 'Descargar listados y resultados en formato CSV.' },
  { key: 'canSchema', label: 'Esquema e Índice', description: 'Inspeccionar estructura de tablas y crear índices.' },
  { key: 'canManageUsers', label: 'Gestionar Usuarios', description: 'Crear, editar, asignar permisos y eliminar usuarios.' },
  { key: 'canCustomizeSite', label: 'Personalizar Portada y Campos', description: 'Cambiar títulos, colores y nombres de campos.' },
];

const THEME_PRESETS: {
  name: string;
  colors: Pick<
    SiteSettings,
    | 'coverBgColor'
    | 'coverTextColor'
    | 'coverAccentColor'
    | 'pageBgColor'
    | 'cardBgColor'
    | 'primaryButtonColor'
    | 'sidebarBgColor'
    | 'nPartidoColor'
  >;
}[] = [
  {
    name: 'ANR Rojo y Negro Clásico',
    colors: {
      coverBgColor: '#0A0A0A',
      coverTextColor: '#FFFFFF',
      coverAccentColor: '#B91C1C',
      pageBgColor: '#F5F5F5',
      cardBgColor: '#FFFFFF',
      primaryButtonColor: '#B91C1C',
      sidebarBgColor: '#0A0A0A',
      nPartidoColor: '#B91C1C',
    },
  },
  {
    name: 'Carmesí Institucional',
    colors: {
      coverBgColor: '#7F1D1D',
      coverTextColor: '#FFFFFF',
      coverAccentColor: '#171717',
      pageBgColor: '#F8FAFC',
      cardBgColor: '#FFFFFF',
      primaryButtonColor: '#991B1B',
      sidebarBgColor: '#171717',
      nPartidoColor: '#991B1B',
    },
  },
  {
    name: 'Grafito Sobrio',
    colors: {
      coverBgColor: '#18181B',
      coverTextColor: '#FAFAFA',
      coverAccentColor: '#DC2626',
      pageBgColor: '#F4F4F5',
      cardBgColor: '#FFFFFF',
      primaryButtonColor: '#DC2626',
      sidebarBgColor: '#18181B',
      nPartidoColor: '#DC2626',
    },
  },
];

const DEFAULT_TITLES_RESET = {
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
  contactEmail: 'luistreviso@gmail.com',
  contactWhatsapp: '',
  bannerImageUrl: '/assets/images/senator_campaign_banner_1795825955697.jpg',
  faviconImageUrl: '/assets/images/padron_anr_favicon_1795825954614.jpg',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo.'));
      }
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

async function resizeUploadedImage(
  file: File,
  maxWidth: number,
  maxHeight: number,
  outputType: 'image/jpeg' | 'image/png',
  quality = 0.86
): Promise<string> {
  const isAllowedMime = /^image\/(png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon)$/i.test(file.type);
  const isAllowedExt = /\.(png|jpe?g|webp|ico)$/i.test(file.name);
  if (!isAllowedMime && !isAllowedExt) {
    throw new Error('Formato no permitido. Usa una imagen PNG, JPG, WEBP o ICO.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
    const targetW = Math.max(1, Math.round(img.width * ratio));
    const targetH = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo procesar la imagen en el navegador.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL(outputType, quality);
  } catch (err) {
    if (/\.ico$/i.test(file.name) && file.size <= 256 * 1024) {
      return readFileAsDataUrl(file);
    }
    throw err;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function AdminView({
  authToken,
  currentUser,
  settings,
  adaptedColors,
  columns,
  onSettingsSaved,
}: AdminViewProps) {
  const canManageUsers = currentUser.role === 'admin' || currentUser.permissions.canManageUsers;
  const canCustomizeSite = currentUser.role === 'admin' || currentUser.permissions.canCustomizeSite;

  const [subTab, setSubTab] = useState<'analytics' | 'users' | 'appearance'>('analytics');

  // User management state
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [userNotice, setUserNotice] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [showUserForm, setShowUserForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [formUsername, setFormUsername] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('consultor');
  const [formActive, setFormActive] = useState(true);
  const [formPermissions, setFormPermissions] = useState<UserPermissions>(
    ROLE_DEFAULT_PERMISSIONS.consultor
  );
  const [savingUser, setSavingUser] = useState(false);

  // Site customization state
  const [draftSettings, setDraftSettings] = useState<SiteSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const fetchUsers = useCallback(async () => {
    if (!canManageUsers) return;
    setLoadingUsers(true);
    setUserError(null);
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        setUserError(json.error || 'No se pudieron cargar los usuarios.');
        return;
      }
      setUsers(json.users ?? []);
    } catch {
      setUserError('Error de red al cargar usuarios.');
    } finally {
      setLoadingUsers(false);
    }
  }, [authToken, canManageUsers]);

  useEffect(() => {
    if (subTab === 'users' && canManageUsers) {
      void fetchUsers();
    }
  }, [subTab, canManageUsers, fetchUsers]);

  const openCreateUser = () => {
    setEditingUser(null);
    setFormUsername('');
    setFormFullName('');
    setFormPassword('');
    setFormRole('consultor');
    setFormActive(true);
    setFormPermissions({ ...ROLE_DEFAULT_PERMISSIONS.consultor });
    setUserError(null);
    setUserNotice(null);
    setShowUserForm(true);
  };

  const openEditUser = (u: AppUser) => {
    setEditingUser(u);
    setFormUsername(u.username);
    setFormFullName(u.fullName);
    setFormPassword('');
    setFormRole(u.role);
    setFormActive(u.active);
    setFormPermissions({ ...u.permissions });
    setUserError(null);
    setUserNotice(null);
    setShowUserForm(true);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setFormRole(nextRole);
    setFormPermissions({ ...ROLE_DEFAULT_PERMISSIONS[nextRole] });
  };

  const handleTogglePermission = (key: keyof UserPermissions) => {
    if (formRole === 'admin') return;
    setFormPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleUserSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setUserError(null);
    setUserNotice(null);

    try {
      const url = editingUser ? `/api/admin/users/${editingUser.id}` : '/api/admin/users';
      const method = editingUser ? 'PUT' : 'POST';
      const payload = editingUser
        ? {
            fullName: formFullName.trim(),
            role: formRole,
            active: formActive,
            permissions: formPermissions,
            ...(formPassword ? { password: formPassword } : {}),
          }
        : {
            username: formUsername.trim().toLowerCase(),
            fullName: formFullName.trim(),
            password: formPassword,
            role: formRole,
            active: formActive,
            permissions: formPermissions,
          };

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setUserError(json.error || 'No se pudo guardar el usuario.');
        return;
      }

      setShowUserForm(false);
      setEditingUser(null);
      setUserNotice(
        editingUser
          ? `Usuario "${json.user.username}" actualizado correctamente.`
          : `Usuario "${json.user.username}" creado correctamente.`
      );
      await fetchUsers();
    } catch {
      setUserError('Error de red al guardar el usuario.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (id: string) => {
    setUserError(null);
    setUserNotice(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (!res.ok) {
        setUserError(json.error || 'No se pudo eliminar el usuario.');
        return;
      }
      setConfirmDeleteId(null);
      setUserNotice('Usuario eliminado correctamente.');
      await fetchUsers();
    } catch {
      setUserError('Error de red al eliminar usuario.');
    }
  };

  const customizableFieldColumns = useMemo(() => {
    const base =
      columns.length > 0
        ? columns
        : [
            'NOMBRE',
            'APELLIDO',
            'N_CEDULA',
            'DIRECCION',
            'C_FENACI',
            'ANO',
            'PARTIDO',
            'SECCIONAL',
            'FEC_AFIL',
            'DEPART_DES',
            'DISTRITO_DES',
          ].map((name, cid) => ({
            cid,
            name,
            type: 'TEXT',
            notnull: false,
            pk: false,
          }));

    const hasDepDes = base.some((c) => c.name.toUpperCase() === 'DEPART_DES');
    const hasDisDes = base.some((c) => c.name.toUpperCase() === 'DISTRITO_DES');
    const extra: ColumnInfo[] = [];
    if (!hasDepDes) {
      extra.push({ cid: -1, name: 'DEPART_DES', type: 'TEXT', notnull: false, pk: false, fromRelation: true });
    }
    if (!hasDisDes) {
      extra.push({ cid: -2, name: 'DISTRITO_DES', type: 'TEXT', notnull: false, pk: false, fromRelation: true });
    }
    return [...base, ...extra];
  }, [columns]);

  const persistSettings = async (nextSettings: SiteSettings, noticeText: string) => {
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ settings: nextSettings }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSettingsError(json.error || 'No se pudieron guardar los cambios.');
        return;
      }
      onSettingsSaved(json.settings);
      setSettingsNotice(noticeText);
    } catch {
      setSettingsError('Error de red al guardar la personalización.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    await persistSettings(draftSettings, 'Personalización guardada y aplicada en todo el sistema.');
  };

  const handleResetDefaults = () => {
    setDraftSettings({
      ...DEFAULT_TITLES_RESET,
      ...THEME_PRESETS[0].colors,
      fieldLabels: {},
    });
    setSettingsNotice('Valores restaurados en el borrador. Haz clic en "Guardar cambios" para aplicar.');
  };

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSettingsError(null);
    try {
      const dataUrl = await resizeUploadedImage(file, 1280, 460, 'image/jpeg', 0.86);
      const next = { ...draftSettings, bannerImageUrl: dataUrl };
      setDraftSettings(next);
      await persistSettings(next, 'Banner actualizado y aplicado en todo el sistema.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'No se pudo cargar el banner.');
    }
  };

  const handleFaviconUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSettingsError(null);
    try {
      const dataUrl = await resizeUploadedImage(file, 256, 256, 'image/png', 0.92);
      const next = { ...draftSettings, faviconImageUrl: dataUrl };
      setDraftSettings(next);
      await persistSettings(next, 'Favicon actualizado y aplicado en la pestaña del navegador.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'No se pudo cargar el favicon.');
    }
  };

  const handleSaveFaviconNow = async () => {
    const trimmed = draftSettings.faviconImageUrl.trim() || DEFAULT_TITLES_RESET.faviconImageUrl;
    const next = { ...draftSettings, faviconImageUrl: trimmed };
    setDraftSettings(next);
    await persistSettings(next, 'Favicon guardado y aplicado en la pestaña del navegador.');
  };

  const handleRestoreFaviconNow = async () => {
    const next = { ...draftSettings, faviconImageUrl: DEFAULT_TITLES_RESET.faviconImageUrl };
    setDraftSettings(next);
    await persistSettings(next, 'Favicon original restaurado y aplicado.');
  };

  return (
    <div className="space-y-6">
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div
          className="px-6 py-5"
          style={{
            backgroundColor: adaptedColors.coverBgColor,
            color: adaptedColors.coverTextColor,
            borderBottom: `3px solid ${adaptedColors.coverAccentColor}`,
          }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-bold tracking-tight">Panel de Administración</h1>
              <p className="mt-1 text-xs opacity-85">
                Gestión de usuarios, permisos de consulta, banner, favicon, pie de página, colores y campos.
              </p>
            </div>

            <div className="inline-flex flex-wrap rounded-lg border border-white/15 bg-black/25 p-1 shrink-0">
              <button
                type="button"
                onClick={() => setSubTab('analytics')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'analytics'
                    ? 'bg-white text-neutral-950'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Tablero y IPs
              </button>
              {canManageUsers && (
                <button
                  type="button"
                  onClick={() => setSubTab('users')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'users'
                      ? 'bg-white text-neutral-950'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Usuarios y Permisos
                </button>
              )}
              {canCustomizeSite && (
                <button
                  type="button"
                  onClick={() => setSubTab('appearance')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'appearance'
                      ? 'bg-white text-neutral-950'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  Portada, Banner y Campos
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {subTab === 'analytics' && (
        <AdminAnalyticsDashboard authToken={authToken} adaptedColors={adaptedColors} />
      )}

      {subTab === 'users' && canManageUsers && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
                Usuarios registrados ({users.length})
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Define quién puede consultar por N_CEDULA, usar el explorador, lotes o exportar CSV.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-medium transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
              style={{
                backgroundColor: adaptedColors.primaryButtonColor,
                color: adaptedColors.primaryButtonTextColor,
              }}
            >
              <Plus className="h-4 w-4" />
              Nuevo usuario
            </button>
          </div>

          {userNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{userNotice}</span>
            </div>
          )}

          {userError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertCircle className="h-4 w-4 text-red-700 dark:text-red-400 shrink-0" />
              <span>{userError}</span>
            </div>
          )}

          {showUserForm && (
            <form
              onSubmit={handleUserSubmit}
              className="rounded-xl border p-6 space-y-5"
              style={{
                backgroundColor: adaptedColors.cardBgColor,
                borderColor: adaptedColors.borderColor,
              }}
            >
              <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-neutral-100">
                  <Shield className="h-4 w-4 text-red-700 dark:text-red-400" />
                  <span>
                    {editingUser ? `Editar usuario: ${editingUser.username}` : 'Crear nuevo usuario'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowUserForm(false);
                    setEditingUser(null);
                  }}
                  className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Usuario</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUser)}
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="ej. operador1"
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 disabled:bg-neutral-100 disabled:text-neutral-500 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:disabled:bg-neutral-800 dark:disabled:text-neutral-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Nombre completo</label>
                  <input
                    type="text"
                    required
                    value={formFullName}
                    onChange={(e) => setFormFullName(e.target.value)}
                    placeholder="Nombre y Apellido"
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    {editingUser ? 'Nueva contraseña (opcional)' : 'Contraseña'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    minLength={editingUser ? 0 : 6}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={
                      editingUser ? 'Dejar vacío para mantener la actual' : 'Mínimo 6 caracteres'
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Rol de acceso</label>
                  <select
                    value={formRole}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    <option value="consultor">Consultor (Solo consulta N_CEDULA)</option>
                    <option value="supervisor">Supervisor (Consulta, Explorador, Lote y CSV)</option>
                    <option value="personalizado">Personalizado (Elegir permisos)</option>
                    <option value="admin">Administrador (Acceso total)</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Permisos asignados para consultas y administración
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {PERMISSION_ITEMS.map((perm) => {
                    const checked = formRole === 'admin' ? true : formPermissions[perm.key];
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs transition-colors ${
                          checked
                            ? 'border-neutral-300 bg-neutral-50 dark:border-neutral-600 dark:bg-neutral-800/70'
                            : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950/60'
                        } ${formRole === 'admin' ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={formRole === 'admin'}
                          onChange={() => handleTogglePermission(perm.key)}
                          className="mt-0.5 h-4 w-4 accent-red-700"
                        />
                        <div>
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">{perm.label}</div>
                          <div className="mt-0.5 text-neutral-500 dark:text-neutral-400">{perm.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 accent-red-700"
                />
                Cuenta activa (puede iniciar sesión)
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 dark:border-neutral-800 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowUserForm(false);
                    setEditingUser(null);
                  }}
                  className="h-9 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium transition-opacity hover:opacity-95 disabled:opacity-50"
                  style={{
                    backgroundColor: adaptedColors.primaryButtonColor,
                    color: adaptedColors.primaryButtonTextColor,
                  }}
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingUser ? 'Guardando...' : editingUser ? 'Guardar cambios' : 'Crear usuario'}
                </button>
              </div>
            </form>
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
                    <th className="px-4 py-3 whitespace-nowrap">Usuario</th>
                    <th className="px-4 py-3 whitespace-nowrap">Nombre</th>
                    <th className="px-4 py-3 whitespace-nowrap">Rol</th>
                    <th className="px-4 py-3 whitespace-nowrap">Permisos de consulta</th>
                    <th className="px-4 py-3 whitespace-nowrap">Estado</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                        Cargando usuarios...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                        No hay usuarios registrados.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const activePermNames = PERMISSION_ITEMS.filter(
                        (p) => u.role === 'admin' || u.permissions[p.key]
                      ).map((p) => p.label);

                      return (
                        <tr key={u.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-neutral-950 dark:text-neutral-100 whitespace-nowrap">
                            {u.username}
                          </td>
                          <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-200 whitespace-nowrap">
                            {u.fullName}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">
                            {ROLE_LABELS[u.role]}
                          </td>
                          <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400 max-w-xs">
                            {activePermNames.join(' · ') || 'Sin permisos'}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <span
                              className={
                                u.active
                                  ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                  : 'font-medium text-neutral-400 dark:text-neutral-500'
                              }
                            >
                              {u.active ? 'Activo' : 'Inactivo'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                              >
                                <Pencil className="h-3 w-3" />
                                Editar
                              </button>

                              {u.id !== currentUser.id && (
                                confirmDeleteId === u.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(u.id)}
                                      className="rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-800"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(u.id)}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Eliminar
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {subTab === 'appearance' && canCustomizeSite && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {settingsNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{settingsNotice}</span>
            </div>
          )}

          {settingsError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertCircle className="h-4 w-4 text-red-700 dark:text-red-400 shrink-0" />
              <span>{settingsError}</span>
            </div>
          )}

          {/* Titles section */}
          <section
            className="rounded-xl border p-6 space-y-4"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
                  Títulos de Portada y Página Principal
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Personaliza los encabezados de la portada de acceso, barra lateral y formulario.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restaurar valores
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Organización / Partido
                </label>
                <input
                  type="text"
                  value={draftSettings.organizationLabel}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, organizationLabel: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Movimiento / Referente
                </label>
                <input
                  type="text"
                  value={draftSettings.movementLabel}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, movementLabel: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Título principal (Portada y Encabezado)
                </label>
                <input
                  type="text"
                  value={draftSettings.mainTitle}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, mainTitle: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Subtítulo descriptivo
                </label>
                <input
                  type="text"
                  value={draftSettings.subtitle}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, subtitle: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Título de sección de consulta
                </label>
                <input
                  type="text"
                  value={draftSettings.lookupSectionTitle}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, lookupSectionTitle: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Marca en barra lateral
                </label>
                <input
                  type="text"
                  value={draftSettings.sidebarBrand}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, sidebarBrand: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Texto del botón consultar
                </label>
                <input
                  type="text"
                  value={draftSettings.lookupButtonText}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, lookupButtonText: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Pie lateral (Título)
                </label>
                <input
                  type="text"
                  value={draftSettings.sidebarFooterTitle}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, sidebarFooterTitle: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Pie lateral (Subtítulo)
                </label>
                <input
                  type="text"
                  value={draftSettings.sidebarFooterSubtitle}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, sidebarFooterSubtitle: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Texto de ayuda en buscador N_CEDULA
                </label>
                <input
                  type="text"
                  value={draftSettings.searchPlaceholder}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, searchPlaceholder: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Pie de página: Datos del programa
                </label>
                <input
                  type="text"
                  value={draftSettings.footerProgramInfo}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, footerProgramInfo: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Pie de página: Datos del desarrollador
                </label>
                <input
                  type="text"
                  value={draftSettings.footerDeveloperInfo}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, footerDeveloperInfo: e.target.value }))
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Contacto de acceso: Correo electrónico
                </label>
                <input
                  type="email"
                  value={draftSettings.contactEmail}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, contactEmail: e.target.value }))
                  }
                  placeholder="correo@ejemplo.com"
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Contacto de acceso: Número de WhatsApp
                </label>
                <input
                  type="tel"
                  value={draftSettings.contactWhatsapp}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, contactWhatsapp: e.target.value }))
                  }
                  placeholder="ej. +595 981 123456"
                  className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>
            </div>
          </section>

          {/* Banner & Favicon section */}
          <section
            className="rounded-xl border p-6 space-y-4"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
                Banner del Candidato y Favicon
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Sube una imagen desde tu dispositivo o pega una URL directa (PNG, JPG o WEBP) para actualizar la portada y el ícono del navegador.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Banner editor */}
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    <ImageIcon className="h-4 w-4 text-red-700 dark:text-red-400" />
                    Banner del Candidato
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSettings((s) => ({
                        ...s,
                        bannerImageUrl: DEFAULT_TITLES_RESET.bannerImageUrl,
                      }))
                    }
                    className="text-xs font-medium text-neutral-600 underline underline-offset-4 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100"
                  >
                    Restaurar original
                  </button>
                </div>

                <div
                  className="relative h-28 overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800"
                  style={{ backgroundColor: draftSettings.coverBgColor }}
                >
                  <img
                    src={draftSettings.bannerImageUrl}
                    alt="Vista previa banner"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-right"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800">
                    <Upload className="h-3.5 w-3.5" />
                    Subir imagen de banner
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleBannerUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                    O URL de imagen del banner
                  </label>
                  <input
                    type="text"
                    value={
                      draftSettings.bannerImageUrl.startsWith('data:')
                        ? ''
                        : draftSettings.bannerImageUrl
                    }
                    placeholder={
                      draftSettings.bannerImageUrl.startsWith('data:')
                        ? 'Imagen personalizada cargada desde archivo'
                        : 'https://...'
                    }
                    onChange={(e) =>
                      setDraftSettings((s) => ({ ...s, bannerImageUrl: e.target.value }))
                    }
                    className="mt-1 h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              </div>

              {/* Favicon editor */}
              <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    <ImageIcon className="h-4 w-4 text-red-700 dark:text-red-400" />
                    Favicon e Ícono Institucional
                  </span>
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={() => void handleRestoreFaviconNow()}
                    className="text-xs font-medium text-neutral-600 underline underline-offset-4 hover:text-neutral-950 disabled:opacity-50 dark:text-neutral-400 dark:hover:text-neutral-100"
                  >
                    Restaurar original
                  </button>
                </div>

                {/* Browser tab live preview */}
                <div className="rounded-md border border-neutral-200 bg-neutral-100 px-2.5 pt-2 dark:border-neutral-800 dark:bg-neutral-950">
                  <div className="inline-flex max-w-full items-center gap-2 rounded-t-md border border-b-0 border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <img
                      src={draftSettings.faviconImageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 rounded-xs object-cover shrink-0"
                    />
                    <span className="truncate max-w-[200px] font-medium">
                      {draftSettings.mainTitle}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-950 p-1.5 shrink-0">
                    <img
                      src={draftSettings.faviconImageUrl}
                      alt="Vista previa favicon"
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded object-cover"
                    />
                  </div>
                  <div className="space-y-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <p>Se aplica al instante en la pestaña del navegador y en la barra lateral.</p>
                    <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800">
                      <Upload className="h-3.5 w-3.5" />
                      Subir imagen de favicon
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                        onChange={(e) => void handleFaviconUpload(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                    O URL de imagen del favicon
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={
                        draftSettings.faviconImageUrl.startsWith('data:')
                          ? ''
                          : draftSettings.faviconImageUrl
                      }
                      placeholder={
                        draftSettings.faviconImageUrl.startsWith('data:')
                          ? 'Favicon personalizado cargado desde archivo'
                          : 'https://...'
                      }
                      onChange={(e) =>
                        setDraftSettings((s) => ({ ...s, faviconImageUrl: e.target.value }))
                      }
                      className="h-9 flex-1 rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleSaveFaviconNow()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-opacity hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: adaptedColors.primaryButtonColor,
                        color: adaptedColors.primaryButtonTextColor,
                      }}
                    >
                      <Save className="h-3.5 w-3.5" />
                      Aplicar favicon
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Colors section */}
          <section
            className="rounded-xl border p-6 space-y-4"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
                  Colores de Portada y Página Principal
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Elige una paleta rápida o ajusta cada color. Se adaptan automáticamente al modo claro y oscuro.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      setDraftSettings((s) => ({
                        ...s,
                        ...preset.colors,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <span
                      className="h-3 w-3 rounded-sm border border-black/15 dark:border-white/20"
                      style={{ backgroundColor: preset.colors.coverAccentColor }}
                    />
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  { key: 'coverBgColor', label: 'Fondo Portada' },
                  { key: 'coverTextColor', label: 'Texto Portada' },
                  { key: 'coverAccentColor', label: 'Borde / Acento Portada' },
                  { key: 'sidebarBgColor', label: 'Fondo Barra Lateral' },
                  { key: 'pageBgColor', label: 'Fondo Página Principal' },
                  { key: 'cardBgColor', label: 'Fondo Tarjetas' },
                  { key: 'primaryButtonColor', label: 'Color Botones Principales' },
                  { key: 'nPartidoColor', label: 'Color Campo SECCIONAL' },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">{label}</label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="color"
                      value={draftSettings[key]}
                      onChange={(e) =>
                        setDraftSettings((s) => ({ ...s, [key]: e.target.value.toUpperCase() }))
                      }
                      className="h-9 w-11 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-900"
                    />
                    <input
                      type="text"
                      value={draftSettings[key]}
                      onChange={(e) =>
                        setDraftSettings((s) => ({ ...s, [key]: e.target.value }))
                      }
                      className="h-9 flex-1 rounded-md border border-neutral-300 bg-white px-2.5 font-mono text-xs uppercase text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Field Labels section */}
          <section
            className="rounded-xl border p-6 space-y-4"
            style={{
              backgroundColor: adaptedColors.cardBgColor,
              borderColor: adaptedColors.borderColor,
            }}
          >
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <h2 className="text-base font-semibold text-neutral-950 dark:text-neutral-100">
                Títulos de los Campos
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Cambia cómo se muestran los nombres de los campos en el formulario de consulta, ficha y tablas.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {customizableFieldColumns.map((col) => {
                const defaultLabel = getDefaultFieldLabel(col.name);
                const customVal = draftSettings.fieldLabels[col.name] ?? '';
                return (
                  <div key={col.name} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">{col.name}</span>
                      <span className="text-neutral-400 dark:text-neutral-500">Por defecto: {defaultLabel}</span>
                    </div>
                    <input
                      type="text"
                      value={customVal}
                      placeholder={defaultLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftSettings((s) => {
                          const nextLabels = { ...s.fieldLabels };
                          if (val.trim().length === 0) {
                            delete nextLabels[col.name];
                          } else {
                            nextLabels[col.name] = val;
                          }
                          return { ...s, fieldLabels: nextLabels };
                        });
                      }}
                      className="mt-2 h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-sm text-neutral-950 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
                    />
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex h-11 items-center gap-2 rounded-lg px-6 text-sm font-medium transition-opacity hover:opacity-95 disabled:opacity-50"
              style={{
                backgroundColor: adaptedColors.primaryButtonColor,
                color: adaptedColors.primaryButtonTextColor,
              }}
            >
              <Save className="h-4 w-4" />
              {savingSettings ? 'Guardando configuración...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
