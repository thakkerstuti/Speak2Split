/**
 * Speak2Split Design System Tokens — Premium Fintech Visual Language:
 * Clean off-white background (#F8FAFD), crisp white elevated cards with subtle borders & soft shadows,
 * deep indigo/blue primary branding (#2563EB / #1E1B4B), vibrant emerald green (#10B981) for positive balances,
 * refined coral (#EF4444) for negative balances, and Plus Jakarta Sans geometric typography.
 */
import { Appearance } from "react-native";
import * as SecureStore from "expo-secure-store";

export type ThemePreference = "system" | "light" | "dark";
const THEME_KEY = "speak2split_theme";

/**
 * The palette is chosen once at startup (styles are created at import time),
 * so a change made in Profile takes effect the next time the app opens.
 * SecureStore.getItem is synchronous, which lets us decide before any screen loads.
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

export const themePreference: ThemePreference = readPreference();

export const isDark: boolean =
  themePreference === "dark" || (themePreference === "system" && Appearance.getColorScheme() === "dark");

export function setThemePreference(pref: ThemePreference) {
  try {
    SecureStore.setItem(THEME_KEY, pref);
  } catch {
    /* ignore — preference just won't persist */
  }
}

/** Pick a value per scheme — for colours defined outside this file. */
export const tint = <T,>(light: T, dark: T): T => (isDark ? dark : light);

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

export const colors: typeof lightColors = isDark ? darkColors : lightColors;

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
