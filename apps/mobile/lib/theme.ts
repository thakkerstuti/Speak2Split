/**
 * Design tokens for Speak2Split: colours (light and dark), gradients, palettes,
 * spacing, radii, shadows and type. Screens use these instead of raw values.
 * Green means someone owes you, red means you owe; Plus Jakarta Sans throughout.
 */
import { Appearance, StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";
import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

export type ThemePreference = "system" | "light" | "dark";
const THEME_KEY = "speak2split_theme";

/**
 * Live theme engine. `colors` and every `themed()` style sheet read the
 * current palette when they are accessed, so switching theme takes effect
 * immediately — no restart. The root layout re-renders the app when
 * `useThemeVersion()` changes.
 */
function readPreference(): ThemePreference {
  try {
    const v = SecureStore.getItem(THEME_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* fall through to system */
  }
  return "system";
}

let preference: ThemePreference = readPreference();
let dark = resolveDark(preference);
let version = 0;
const listeners = new Set<() => void>();

function resolveDark(pref: ThemePreference) {
  return pref === "dark" || (pref === "system" && Appearance.getColorScheme() === "dark");
}

function apply() {
  const next = resolveDark(preference);
  if (next === dark) return;
  dark = next;
  version += 1;
  listeners.forEach((l) => l());
}

// "Match phone" follows the system setting live.
Appearance.addChangeListener(() => {
  if (preference === "system") apply();
});

export function getThemePreference(): ThemePreference {
  return preference;
}

export function getIsDark(): boolean {
  return dark;
}

export function setThemePreference(pref: ThemePreference) {
  preference = pref;
  try {
    SecureStore.setItem(THEME_KEY, pref);
  } catch {
    /* ignore — preference just won't persist */
  }
  apply();
  // a preference change with the same resolved scheme still updates pickers
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Re-renders the caller when the theme changes. Returns a number that changes with the palette. */
export function useThemeVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** Current dark/light state and preference, re-rendering on change. */
export function useTheme() {
  useSyncExternalStore(subscribe, () => `${version}:${preference}`);
  return { isDark: dark, preference };
}

/** Pick a value per scheme at the moment it's read. Use inside getters or render code. */
export const tint = <T,>(light: T, dark_: T): T => (dark ? dark_ : light);

const lightColors = {
  bg: "#F8FAFD",
  bgElevated: "#FFFFFF",
  card: "#FFFFFF",
  cardTinted: "#F8FAFC",
  cardSecondary: "#F1F5F9",
  cardDark: "#0F172A",
  cardIndigo: "#1E1B4B",
  border: "#E2E8F0",
  borderSubtle: "#F1F5F9",
  textPrimary: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#94A3B8",
  primary: "#2563EB",
  primaryDark: "#1D4ED8",
  primaryDeep: "#1E1B4B",
  primaryMuted: "#DBEAFE",
  primaryLight: "#EFF6FF",
  accent: "#3B82F6",
  accentMuted: "#E0F2FE",
  cardBlue: "#2563EB",
  coral: "#EF4444",
  coralDark: "#DC2626",
  coralMuted: "#FEE2E2",
  positive: "#10B981",
  positiveDark: "#059669",
  positiveSoft: "#ECFDF5",
  negative: "#EF4444",
  negativeDark: "#DC2626",
  negativeSoft: "#FEF2F2",
  warning: "#F59E0B",
  warningSoft: "#FEF3C7",
  purple: "#8B5CF6",
  purpleSoft: "#F3E8FF",
  orange: "#F97316",
  orangeSoft: "#FFEDD5",
  onDark: "#FFFFFF",
  pillBg: "#F1F5F9",
  darkBtnBg: "#0F172A",
  // extras used by warning / success surfaces and the home hero card
  warningText: "#B45309",
  warningTextStrong: "#92400E",
  warningBorder: "#FDE68A",
  warningWash: "#FFFBEB",
  successBorder: "#A7F3D0",
  heroBg: "#1E1B4B",
  heroLabel: "#A5B4FC",
  heroCaption: "#C7D2FE",
  heroOwe: "#FCA5A5",
  heroOwed: "#6EE7B7",
  heroSkeleton: "#312E81",
  inputBg: "#F8FAFC",
  orbit: "#93C5FD",
};

const darkColors: typeof lightColors = {
  bg: "#0B1220",
  bgElevated: "#111A2E",
  card: "#141E33",
  cardTinted: "#18233B",
  cardSecondary: "#1C2942",
  cardDark: "#020617",
  cardIndigo: "#1E1B4B",
  border: "#26334D",
  borderSubtle: "#1C2740",
  textPrimary: "#F1F5F9",
  textSecondary: "#A8B3C7",
  textMuted: "#7A89A3",
  primary: "#3B82F6",
  primaryDark: "#2563EB",
  primaryDeep: "#DBEAFE",
  primaryMuted: "#1E3A8A",
  primaryLight: "#13264A",
  accent: "#60A5FA",
  accentMuted: "#0C2A44",
  cardBlue: "#3B82F6",
  coral: "#F87171",
  coralDark: "#F87171",
  coralMuted: "#5B1D26",
  positive: "#10B981",
  positiveDark: "#34D399",
  positiveSoft: "#0B2E24",
  negative: "#F87171",
  negativeDark: "#F87171",
  negativeSoft: "#3B1219",
  warning: "#F59E0B",
  warningSoft: "#3A2A0B",
  purple: "#A78BFA",
  purpleSoft: "#2E1F52",
  orange: "#FB923C",
  orangeSoft: "#3A2310",
  onDark: "#FFFFFF",
  pillBg: "#1C2942",
  darkBtnBg: "#2A3856",
  warningText: "#FBBF24",
  warningTextStrong: "#FCD34D",
  warningBorder: "#78350F",
  warningWash: "#2B2008",
  successBorder: "#065F46",
  heroBg: "#1E2A5E",
  heroLabel: "#A5B4FC",
  heroCaption: "#C7D2FE",
  heroOwe: "#FCA5A5",
  heroOwed: "#6EE7B7",
  heroSkeleton: "#2F3E80",
  inputBg: "#0F1A30",
  orbit: "#3B5BA8",
};

/** Always the current palette — reads through to light or dark on every access. */
export const colors: typeof lightColors = new Proxy({} as typeof lightColors, {
  get: (_t, key: string) => (dark ? darkColors : lightColors)[key as keyof typeof lightColors],
  ownKeys: () => Reflect.ownKeys(lightColors),
  getOwnPropertyDescriptor: (_t, key) => ({ enumerable: true, configurable: true, value: (dark ? darkColors : lightColors)[key as keyof typeof lightColors] }),
});

/** A map of style names to view, text or image styles (what StyleSheet.create accepts). */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Theme-aware replacement for StyleSheet.create: the factory re-runs when the
 * theme changes, and `styles.x` always returns the current version.
 */
export function themed<T extends NamedStyles<T> | NamedStyles<any>>(factory: () => T): T {
  let builtFor = -1;
  let cache = {} as T;
  return new Proxy({} as T, {
    get(_t, key: string) {
      if (builtFor !== version) {
        cache = StyleSheet.create(factory()) as T;
        builtFor = version;
      }
      return (cache as any)[key];
    },
  });
}

/** Brand gradients — the same in light and dark mode. */
export const gradients: Record<"brand" | "recap" | "positive" | "negative" | "speak", [string, string]> = {
  brand: ["#2563EB", "#1E1B4B"],
  recap: ["#7C3AED", "#1E1B4B"],
  positive: ["#10B981", "#047857"],
  negative: ["#F87171", "#B91C1C"],
  speak: ["#3B82F6", "#1E40AF"],
};

/** Text and glass surfaces drawn on top of a brand gradient. */
export const onGradient = {
  text: "#FFFFFF",
  muted: "rgba(255,255,255,0.82)",
  soft: "#E0E7FF",
  faint: "#C7D2FE",
  fainter: "#A5B4FC",
  violetSoft: "#EDE9FE",
  violetFaint: "#DDD6FE",
  glass: "rgba(255,255,255,0.16)",
  glassStrong: "rgba(255,255,255,0.2)",
  glassSubtle: "rgba(255,255,255,0.12)",
  glassFaint: "rgba(255,255,255,0.1)",
  border: "rgba(255,255,255,0.32)",
  divider: "rgba(255,255,255,0.15)",
  track: "rgba(255,255,255,0.18)",
  owe: "#FCA5A5",
  owed: "#6EE7B7",
};

/** Fixed brand/partner colours. */
export const brand = {
  primary: "#2563EB",
  recap: "#7C3AED",
  roast: "#F97316",
  whatsapp: "#25D366",
  ink: "#0F172A",
};

/** Dimmed backdrops behind sheets and modals. */
export const scrims = {
  sheet: "rgba(15, 23, 42, 0.45)",
  modal: "rgba(15, 23, 42, 0.55)",
};

export const confettiColors = ["#2563EB", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444", "#3B82F6"];

/** Expense category colours: icon colour + a soft background that adapts to the theme. */
export const categoryColors: Record<string, { color: string; readonly bg: string }> = {
  food: { color: "#EA580C", get bg() { return tint("#FFEDD5", "#EA580C2E"); } },
  groceries: { color: "#16A34A", get bg() { return tint("#DCFCE7", "#16A34A2E"); } },
  rent: { color: "#7C3AED", get bg() { return tint("#EDE9FE", "#7C3AED38"); } },
  electricity: { color: "#CA8A04", get bg() { return tint("#FEF9C3", "#CA8A042E"); } },
  taxi: { color: "#0284C7", get bg() { return tint("#E0F2FE", "#0284C72E"); } },
  shopping: { color: "#DB2777", get bg() { return tint("#FCE7F3", "#DB27772E"); } },
  entertainment: { color: "#9333EA", get bg() { return tint("#F3E8FF", "#9333EA33"); } },
};

/** Group type tile tints. */
export const groupTypeTints: Record<string, { readonly bg: string; readonly fg: string }> = {
  FLAT: { get bg() { return tint("#E0E7FF", "#1E2A5E"); }, get fg() { return tint("#4338CA", "#A5B4FC"); } },
  TRIP: { get bg() { return tint("#E0F2FE", "#0C2A44"); }, get fg() { return tint("#0369A1", "#7DD3FC"); } },
  FRIENDS: { get bg() { return tint("#DCFCE7", "#0B2E24"); }, get fg() { return tint("#15803D", "#86EFAC"); } },
  FAMILY: { get bg() { return tint("#FCE7F3", "#3B1A33"); }, get fg() { return tint("#BE185D", "#F9A8D4"); } },
  EVENT: { get bg() { return tint("#FEF3C7", "#3A2A0B"); }, get fg() { return tint("#B45309", "#FCD34D"); } },
  CUSTOM: { get bg() { return tint("#F1F5F9", "#1C2942"); }, get fg() { return tint("#475569", "#CBD5E1"); } },
};

/** Initial-avatar colour pairs. */
export const avatarPalette: { readonly bg: string; readonly fg: string }[] = [
  { get bg() { return tint("#DBEAFE", "#1E3A8A"); }, get fg() { return tint("#1D4ED8", "#BFDBFE"); } },
  { get bg() { return tint("#DCFCE7", "#064E3B"); }, get fg() { return tint("#15803D", "#A7F3D0"); } },
  { get bg() { return tint("#FCE7F3", "#500724"); }, get fg() { return tint("#BE185D", "#FBCFE8"); } },
  { get bg() { return tint("#FEF3C7", "#451A03"); }, get fg() { return tint("#B45309", "#FDE68A"); } },
  { get bg() { return tint("#EDE9FE", "#2E1065"); }, get fg() { return tint("#6D28D9", "#DDD6FE"); } },
  { get bg() { return tint("#E0F2FE", "#082F49"); }, get fg() { return tint("#0369A1", "#BAE6FD"); } },
  { get bg() { return tint("#FFE4E6", "#4C0519"); }, get fg() { return tint("#BE123C", "#FECDD3"); } },
];

/** Buddy (the character) — illustration palette. */
export const buddyPalette = {
  bodies: ["#6366F1", "#10B981", "#F59E0B", "#EC4899", "#06B6D4", "#8B5CF6", "#F97316", "#3B82F6", "#14B8A6", "#EF4444"],
  ink: "#0F172A",
  white: "#FFFFFF",
  cheek: "#FB7185",
  tongue: "#F87171",
  capBadge: "#F59E0B",
  bow: "#F472B6",
  bowKnot: "#DB2777",
  antennaBall: "#FACC15",
  shadow: "#0F172A",
};

export const shadows = {
  sm: {
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  md: {
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 4,
  },
  lg: {
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radius = {
  xs: 8,
  sm: 12,
  md: 18,
  lg: 24,
  xl: 32,
  pill: 999,
};

export const fonts = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
};

export const typography = {
  display: { fontSize: 32, fontFamily: fonts.extrabold, letterSpacing: -0.8 },
  title: { fontSize: 22, fontFamily: fonts.bold, letterSpacing: -0.4 },
  heading: { fontSize: 18, fontFamily: fonts.bold, letterSpacing: -0.2 },
  body: { fontSize: 15, fontFamily: fonts.medium },
  bodyRegular: { fontSize: 14, fontFamily: fonts.regular },
  caption: { fontSize: 13, fontFamily: fonts.medium },
  label: { fontSize: 12, fontFamily: fonts.semibold, letterSpacing: 0.5 },
};
