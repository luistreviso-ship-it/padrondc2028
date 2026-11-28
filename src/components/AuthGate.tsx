import { AlertCircle, KeyRound, Lock, Mail, MessageCircle, ShieldCheck, UserPlus } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { AppUser, SiteSettings } from '../types/padron';
import type { AdaptedSiteColors } from '../utils/themeColors';

interface AuthGateProps {
  needsSetup: boolean;
  settings: SiteSettings;
  adaptedColors: AdaptedSiteColors;
  onAuthenticated: (token: string, user: AppUser, settings: SiteSettings) => void;
}

export function AuthGate({
  needsSetup,
  settings,
  adaptedColors,
  onAuthenticated,
}: AuthGateProps) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState(false);

  useEffect(() => {
    setBannerError(false);
  }, [settings.bannerImageUrl]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup && password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = needsSetup
        ? { username: username.trim(), fullName: fullName.trim(), password }
        : { username: username.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'No se pudo completar la autenticación.');
        return;
      }
      onAuthenticated(json.token, json.user, json.settings ?? settings);
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center px-3 py-5 sm:px-4 sm:py-10"
      style={{ backgroundColor: adaptedColors.pageBgColor }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border shadow-sm"
        style={{
          backgroundColor: adaptedColors.cardBgColor,
          borderColor: adaptedColors.borderColor,
        }}
      >
        <div
          className="relative overflow-hidden px-5 py-5 sm:px-6 sm:py-6"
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
              alt="Banner campaña Dani Centurión Senador 2028"
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${adaptedColors.coverBgColor} 35%, rgba(10,10,10,0.55) 100%)`,
            }}
          />
          <div className="relative z-10">
            <div
              className="text-xs font-semibold tracking-wide"
              style={{
                color:
                  adaptedColors.coverAccentColor === adaptedColors.coverBgColor
                    ? adaptedColors.coverTextColor
                    : '#FCA5A5',
              }}
            >
              {settings.organizationLabel}
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight" style={{ textWrap: 'balance' }}>
              {settings.mainTitle}
            </h1>
            <p className="mt-1.5 text-xs opacity-90">{settings.movementLabel}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            {needsSetup ? (
              <ShieldCheck className="h-4 w-4 text-red-700 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-red-700 shrink-0" />
            )}
            <span>
              {needsSetup
                ? 'Configurar Administrador Inicial'
                : 'Iniciar sesión para consultar el padrón'}
            </span>
          </div>

          {needsSetup && (
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Crea la primera cuenta de Administrador para habilitar el control de usuarios,
              roles de consulta y personalización del sistema.
            </p>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Usuario
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej. admin"
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-base sm:text-sm text-neutral-950 dark:text-neutral-100 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
            />
          </div>

          {needsSetup && (
            <div>
              <label htmlFor="auth-fullname" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Nombre completo
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nombre y Apellido"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-base sm:text-sm text-neutral-950 dark:text-neutral-100 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Contraseña
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              required
              minLength={needsSetup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsSetup ? 'Mínimo 8 caracteres' : 'Ingresa tu contraseña'}
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-base sm:text-sm text-neutral-950 dark:text-neutral-100 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                Confirmar contraseña
              </label>
              <input
                id="auth-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite la contraseña"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-base sm:text-sm text-neutral-950 dark:text-neutral-100 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-900 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-opacity hover:opacity-95 disabled:opacity-50"
            style={{
              backgroundColor: adaptedColors.primaryButtonColor,
              color: adaptedColors.primaryButtonTextColor,
            }}
          >
            {needsSetup ? (
              <>
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Creando administrador...' : 'Crear Administrador e Ingresar'}
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Verificando...' : 'Ingresar al sistema'}
              </>
            )}
          </button>

          {!needsSetup && (() => {
            const email = settings.contactEmail?.trim() || '';
            const rawWhatsapp = settings.contactWhatsapp?.trim() || '';
            const whatsappDigits = rawWhatsapp.replace(/\D/g, '');
            const accessMsg = encodeURIComponent(
              `Hola, solicito acceso al sistema ${settings.mainTitle}.`
            );
            const mailtoHref = email
              ? `mailto:${email}?subject=${encodeURIComponent(`Solicitud de acceso - ${settings.mainTitle}`)}&body=${accessMsg}`
              : 'mailto:?subject=Solicitud%20de%20acceso';
            const whatsappHref = whatsappDigits
              ? `https://wa.me/${whatsappDigits}?text=${accessMsg}`
              : `https://wa.me/?text=${accessMsg}`;

            return (
              <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-2.5">
                <div className="text-center">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Contacto de acceso
                  </div>
                  <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    ¿Solicitas usuario o permisos? Comunícate directamente:
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href={mailtoHref}
                    className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900/90 px-3 py-2 text-xs font-medium text-neutral-900 dark:text-neutral-100 transition-colors hover:bg-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <Mail className="h-3.5 w-3.5 text-red-500 shrink-0" />
                    <span className="truncate">
                      {email ? email : 'Correo electrónico'}
                    </span>
                  </a>

                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-3 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-900/60"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {rawWhatsapp ? `WhatsApp · ${rawWhatsapp}` : 'WhatsApp'}
                    </span>
                  </a>
                </div>
              </div>
            );
          })()}
        </form>

        <footer
          className="border-t px-5 py-2.5 text-[11px] text-neutral-600 dark:text-neutral-400 sm:px-6 flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: adaptedColors.mutedBgColor,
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
