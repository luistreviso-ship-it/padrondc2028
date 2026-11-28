import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../types/padron';

interface ThemeSwitcherProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

export function ThemeSwitcher({ preference, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Selector de tema"
      className="inline-flex h-8 items-center rounded-lg border border-white/20 bg-black/25 p-0.5 shrink-0"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isActive = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            title={`Tema: ${opt.label}`}
            aria-label={`Tema ${opt.label}`}
            aria-pressed={isActive}
            className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
