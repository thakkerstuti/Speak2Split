import "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import { Slot, useRouter, useSegments, useRootNavigationState, usePathname, useGlobalSearchParams, ErrorBoundary } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import * as SplashScreen from "expo-splash-screen";
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { useAuthStore } from "../store/auth-store";
import { connectRealtime, disconnectRealtime } from "../lib/realtime";
import { colors, useTheme, useThemeVersion } from "../lib/theme";
import { ToastProvider } from "../components/Toast";
import { useKeyboardInset } from "../lib/useKeyboardInset";
import { View, ActivityIndicator, LogBox } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

export { ErrorBoundary };

SplashScreen.preventAutoHideAsync().catch(() => {});

// Dev-only notice: the app scheme plus the Android package name both count as
// URI schemes. Expo picks "speak2split" correctly; the warning is just noise.
LogBox.ignoreLogs(["Linking found multiple possible URI schemes"]);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

const ONBOARDING_KEY = "speak2split_has_onboarded";

function RealtimeLifecycle({ token }: { token: string | null }) {
  const refreshProfile = useAuthStore((s) => s.refreshProfile);

  useEffect(() => {
    if (token) {
      connectRealtime(token);
      refreshProfile();
    } else {
      disconnectRealtime();
    }
    return () => {
      if (!token) disconnectRealtime();
    };
  }, [token]);

  return null;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { token, hasOnboarded, isHydrated, hydrate } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();

  useEffect(() => {
    hydrate().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isHydrated || !rootNavigationState?.key) return;

    const currentSegment = (segments && segments[0]) ? segments[0] : "";

    try {
      if (!hasOnboarded) {
        if (currentSegment !== "onboarding") {
          router.replace("/onboarding");
        }
      } else if (!token) {
        if (currentSegment !== "(auth)") {
          router.replace("/(auth)/login");
        }
      } else {
        if (currentSegment !== "(tabs)") {
          router.replace("/(tabs)");
        }
      }
    } catch (e) {
      console.warn("Navigation router error:", e);
    }
  }, [token, isHydrated, hasOnboarded, segments, rootNavigationState?.key]);

  const isReady = isHydrated && !!rootNavigationState?.key;

  // The navigator (children = <Slot />) must ALWAYS be mounted. The root
  // navigation key only appears after a navigator mounts, so the loading
  // spinner is an overlay on top of it, not a replacement for it.
  return (
    <View style={{ flex: 1 }}>
      {isHydrated ? <RealtimeLifecycle token={token} /> : null}
      {children}
      {!isReady ? (
        <View
          pointerEvents="auto"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.bg,
          }}
        >
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Switching theme re-mounts the screens (so every style picks up the new
 * palette). Remember where the user was and go straight back there, so
 * changing theme on Profile keeps you on Profile.
 */
function useKeepScreenAcrossThemeChange(themeVersion: number) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const seenVersion = useRef(themeVersion);
  const last = useRef<{ pathname: string; params: Record<string, any> }>({ pathname, params });
  if (seenVersion.current === themeVersion) last.current = { pathname, params };

  useEffect(() => {
    if (seenVersion.current === themeVersion) return;
    seenVersion.current = themeVersion;
    const target = last.current;
    if (!target.pathname || target.pathname === "/") return;
    const t = setTimeout(() => {
      try {
        router.replace({ pathname: target.pathname as any, params: target.params });
      } catch {
        /* stay on home if the route can't be restored */
      }
    }, 0);
    return () => clearTimeout(t);
  }, [themeVersion]);
}

export default function RootLayout() {
  // Re-render (and re-mount the screens) whenever the theme changes, so every
  // screen picks up the new palette instantly.
  const { isDark } = useTheme();
  const themeVersion = useThemeVersion();
  useKeepScreenAcrossThemeChange(themeVersion);
  const keyboardInset = useKeyboardInset();
  const [forceReady, setForceReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    const timer = setTimeout(() => setForceReady(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError || forceReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, forceReady]);

  if (!fontsLoaded && !fontError && !forceReady) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  // Android draws edge-to-edge, so the window no longer shrinks for the
  // keyboard; pad by its height so inputs and buttons stay visible.
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg, paddingBottom: keyboardInset }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          <AuthGate>
            <Slot key={themeVersion} />
          </AuthGate>
        </ToastProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
