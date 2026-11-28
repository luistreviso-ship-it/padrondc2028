import { AlertCircle, KeyRound, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { AppUser, SiteSettings } from '../types/padron';

interface AuthGateProps {
  needsSetup: boolean;
  settings: SiteSettings;
  onAuthenticated: (token: string, user: AppUser, settings: SiteSettings) => void;
}

export function AuthGate({ needsSetup, settings, onAuthenticated }: AuthGateProps) {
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
      className="flex min-h-screen items-center justify-center px-4 py-10"
      style={{ backgroundColor: settings.pageBgColor }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-neutral-200 shadow-sm"
        style={{ backgroundColor: settings.cardBgColor }}
      >
        <div
          className="relative overflow-hidden px-6 py-6"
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
              alt="Banner campaña Dani Centurión Senador 2028"
              referrerPolicy="no-referrer"
              onError={() => setBannerError(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${settings.coverBgColor} 35%, rgba(10,10,10,0.55) 100%)`,
            }}
          />
          <div className="relative z-10">
            <div
              className="text-xs font-semibold tracking-wide"
              style={{
                color:
                  settings.coverAccentColor === settings.coverBgColor
                    ? settings.coverTextColor
                    : '#FCA5A5',
              }}
            >
              {settings.organizationLabel}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight" style={{ textWrap: 'balance' }}>
              {settings.mainTitle}
            </h1>
            <p className="mt-1.5 text-xs opacity-90">{settings.movementLabel}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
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
            <p className="text-xs leading-relaxed text-neutral-600">
              Crea la primera cuenta de Administrador para habilitar el control de usuarios,
              roles de consulta y personalización del sistema.
            </p>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-neutral-700">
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
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
            />
          </div>

          {needsSetup && (
            <div>
              <label htmlFor="auth-fullname" className="block text-xs font-medium text-neutral-700">
                Nombre completo
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nombre y Apellido"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-neutral-700">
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
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-neutral-700"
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
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 focus:border-red-700 focus:outline-none focus:ring-2 focus:ring-red-700/15"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-50"
            style={{ backgroundColor: settings.primaryButtonColor }}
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
        </form>

        <footer className="border-t border-neutral-200 bg-neutral-50 px-6 py-2.5 text-[11px] text-neutral-600 flex flex-wrap items-center justify-between gap-2">
          <span>{settings.footerProgramInfo}</span>
          <span className="font-medium text-neutral-800">{settings.footerDeveloperInfo}</span>
        </footer>
      </div>
    </div>
  );
}
