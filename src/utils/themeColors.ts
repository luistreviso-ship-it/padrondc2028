import type { ResolvedTheme, SiteSettings } from '../types/padron';

export interface AdaptedSiteColors {
  coverBgColor: string;
  coverTextColor: string;
  coverAccentColor: string;
  pageBgColor: string;
  cardBgColor: string;
  primaryButtonColor: string;
  primaryButtonTextColor: string;
  sidebarBgColor: string;
  nPartidoColor: string;
  borderColor: string;
  mutedBgColor: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

function parseHex(hex: string, fallback: string): RGB {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex.trim()) ? hex.trim() : fallback;
  return {
    r: Number.parseInt(clean.slice(1, 3), 16),
    g: Number.parseInt(clean.slice(3, 5), 16),
    b: Number.parseInt(clean.slice(5, 7), 16),
  };
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h /= 6;
  return { h, s, l };
}

function hslToRgb({ h, s, l }: HSL): RGB {
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: hue2rgb(p, q, h + 1 / 3) * 255,
    g: hue2rgb(p, q, h) * 255,
    b: hue2rgb(p, q, h - 1 / 3) * 255,
  };
}

function relativeLuminance(rgb: RGB): number {
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function clampLightness(hex: string, fallback: string, minL: number, maxL: number): string {
  const rgb = parseHex(hex, fallback);
  const hsl = rgbToHsl(rgb);
  const nextL = Math.max(minL, Math.min(maxL, hsl.l));
  return rgbToHex(hslToRgb({ ...hsl, l: nextL }));
}

function adaptSurface(hex: string, fallbackLight: string, fallbackDark: string, isDark: boolean): string {
  const rgb = parseHex(hex, isDark ? fallbackDark : fallbackLight);
  const hsl = rgbToHsl(rgb);

  if (!isDark) {
    // Ensure light surfaces stay bright enough in light mode even if admin picked a dark tone
    if (relativeLuminance(rgb) >= 0.5) {
      return rgbToHex(rgb);
    }
    if (hsl.s < 0.12) {
      return fallbackLight;
    }
    return rgbToHex(hslToRgb({ h: hsl.h, s: Math.min(hsl.s, 0.22), l: 0.96 }));
  }

  // In dark mode: neutral surfaces go to clean dark charcoal; tinted surfaces preserve subtle brand hue
  if (hsl.s < 0.12) {
    return fallbackDark;
  }
  const targetL = fallbackDark === '#09090B' ? 0.06 : 0.1;
  return rgbToHex(hslToRgb({ h: hsl.h, s: Math.min(hsl.s, 0.28), l: targetL }));
}

function pickBestTextOn(bgHex: string, preferredHex: string): string {
  const bg = parseHex(bgHex, '#0A0A0A');
  const preferred = parseHex(preferredHex, '#FFFFFF');
  if (contrastRatio(bg, preferred) >= 4.5) {
    return rgbToHex(preferred);
  }
  const white: RGB = { r: 255, g: 255, b: 255 };
  const black: RGB = { r: 10, g: 10, b: 10 };
  return contrastRatio(bg, white) >= contrastRatio(bg, black) ? '#FFFFFF' : '#0A0A0A';
}

export function adaptSettingsForTheme(
  settings: SiteSettings,
  theme: ResolvedTheme
): AdaptedSiteColors {
  const isDark = theme === 'dark';

  const pageBgColor = adaptSurface(settings.pageBgColor, '#F5F5F5', '#09090B', isDark);
  const cardBgColor = adaptSurface(settings.cardBgColor, '#FFFFFF', '#141417', isDark);

  // Cover & Sidebar preserve brand tones while avoiding blinding white in dark mode
  const rawCoverRgb = parseHex(settings.coverBgColor, '#0A0A0A');
  const coverBgColor =
    isDark && relativeLuminance(rawCoverRgb) > 0.35
      ? clampLightness(settings.coverBgColor, '#0A0A0A', 0.08, 0.2)
      : rgbToHex(rawCoverRgb);
  const coverTextColor = pickBestTextOn(coverBgColor, settings.coverTextColor);

  const rawSidebarRgb = parseHex(settings.sidebarBgColor, '#0A0A0A');
  const sidebarBgColor =
    isDark && relativeLuminance(rawSidebarRgb) > 0.2
      ? clampLightness(settings.sidebarBgColor, '#0A0A0A', 0.05, 0.12)
      : rgbToHex(rawSidebarRgb);

  // Accent & Button: preserve brand color, boost dark tones in dark mode for visibility
  const rawAccentRgb = parseHex(settings.coverAccentColor, '#B91C1C');
  const coverAccentColor =
    isDark && relativeLuminance(rawAccentRgb) < 0.06
      ? clampLightness(settings.coverAccentColor, '#B91C1C', 0.42, 0.58)
      : rgbToHex(rawAccentRgb);

  const rawBtnRgb = parseHex(settings.primaryButtonColor, '#B91C1C');
  const primaryButtonColor =
    isDark && relativeLuminance(rawBtnRgb) < 0.06
      ? clampLightness(settings.primaryButtonColor, '#B91C1C', 0.42, 0.56)
      : rgbToHex(rawBtnRgb);
  const primaryButtonTextColor = pickBestTextOn(primaryButtonColor, '#FFFFFF');

  // PARTIDO color: high contrast on both light and dark card backgrounds
  const cardRgb = parseHex(cardBgColor, isDark ? '#141417' : '#FFFFFF');
  const rawPartidoRgb = parseHex(settings.nPartidoColor, '#B91C1C');
  let nPartidoColor = rgbToHex(rawPartidoRgb);

  if (isDark) {
    if (contrastRatio(cardRgb, rawPartidoRgb) < 4.5) {
      const hsl = rgbToHsl(rawPartidoRgb);
      nPartidoColor = rgbToHex(
        hslToRgb({
          h: hsl.h,
          s: Math.max(hsl.s, 0.72),
          l: 0.66,
        })
      );
    }
  } else if (contrastRatio(cardRgb, rawPartidoRgb) < 4.2) {
    nPartidoColor = clampLightness(settings.nPartidoColor, '#B91C1C', 0.25, 0.42);
  }

  return {
    coverBgColor,
    coverTextColor,
    coverAccentColor,
    pageBgColor,
    cardBgColor,
    primaryButtonColor,
    primaryButtonTextColor,
    sidebarBgColor,
    nPartidoColor,
    borderColor: isDark ? '#27272A' : '#E5E5E5',
    mutedBgColor: isDark ? '#1C1C21' : '#FAFAFA',
  };
}
