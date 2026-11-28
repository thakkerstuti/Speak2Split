import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, CheckCircle2, Info } from "lucide-react-native";
import { colors, fonts, radius, shadows, spacing, themed } from "../lib/theme";
import { haptic } from "../lib/haptics";

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}
type ShowToast = (t: Omit<ToastItem, "id" | "kind"> & { kind?: ToastKind }) => void;

const ToastContext = createContext<{ show: ShowToast }>({ show: () => {} });

/** `const toast = useToast(); toast.success("Saved")` — non-blocking feedback instead of an Alert. */
export function useToast() {
  const { show } = useContext(ToastContext);
  return useMemo(
    () => ({
      show,
      success: (title: string, message?: string, action?: { label: string; onPress: () => void }) =>
        show({ kind: "success", title, message, actionLabel: action?.label, onAction: action?.onPress }),
      error: (title: string, message?: string) => show({ kind: "error", title, message }),
      info: (title: string, message?: string) => show({ kind: "info", title, message }),
    }),
    [show]
  );
}

const TONES = {
  success: { get bg() { return colors.positiveSoft; }, get border() { return colors.successBorder; }, get fg() { return colors.positiveDark; }, icon: CheckCircle2 },
  error: { get bg() { return colors.negativeSoft; }, get border() { return colors.coralMuted; }, get fg() { return colors.negativeDark; }, icon: AlertCircle },
  info: { get bg() { return colors.primaryLight; }, get border() { return colors.primaryMuted; }, get fg() { return colors.primary; }, icon: Info },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const counter = useRef(0);
  const show = useCallback<ShowToast>((t) => {
    counter.current += 1;
    const kind = t.kind ?? "info";
    if (kind === "success") haptic.success();
    if (kind === "error") haptic.error();
    setToast({ ...t, kind, id: counter.current });
  }, []);
  const dismiss = useCallback((id: number) => setToast((cur) => (cur?.id === id ? null : cur)), []);
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? <ToastView key={toast.id} item={toast} onDone={() => dismiss(toast.id)} /> : null}
    </ToastContext.Provider>
  );
}

function ToastView({ item, onDone }: { item: ToastItem; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  const tone = TONES[item.kind];
  const Icon = tone.icon;
  const hold = item.kind === "error" ? 5000 : item.actionLabel ? 5000 : 2800;

  const close = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone);
  }, [anim, onDone]);

  useEffect(() => {
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 7 }).start();
    const t = setTimeout(close, hold);
    return () => clearTimeout(t);
  }, [anim, close, hold]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { top: insets.top + spacing.sm, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] },
      ]}
    >
      <Pressable
        onPress={close}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: tone.bg, borderColor: tone.border }]}
      >
        <Icon color={tone.fg} size={22} strokeWidth={2.4} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>{item.title}</Text>
          {item.message ? <Text style={styles.message} numberOfLines={3}>{item.message}</Text> : null}
        </View>
        {item.actionLabel && item.onAction ? (
          <Pressable
            hitSlop={10}
            onPress={() => {
              close();
              item.onAction?.();
            }}
          >
            <Text style={[styles.action, { color: tone.fg }]}>{item.actionLabel}</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = themed(() => ({
  wrap: { position: "absolute", left: spacing.md, right: spacing.md, zIndex: 999, elevation: 30 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm + 4,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    ...shadows.lg,
  },
  title: { fontFamily: fonts.bold, fontSize: 14 },
  message: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 2, lineHeight: 18 },
  action: { fontFamily: fonts.bold, fontSize: 14 },
}));
