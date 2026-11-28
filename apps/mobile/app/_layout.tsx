import "react-native-gesture-handler";
import { useEffect, useState } from "react";
import { Slot, useRouter, useSegments, useRootNavigationState, ErrorBoundary } from "expo-router";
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
import { colors, isDark } from "../lib/theme";
import { ToastProvider } from "../components/Toast";
import { View, ActivityIndicator } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

export { ErrorBoundary };

SplashScreen.preventAutoHideAsync().catch(() => {});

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

export default function RootLayout() {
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

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          <AuthGate>
            <Slot />
          </AuthGate>
        </ToastProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
