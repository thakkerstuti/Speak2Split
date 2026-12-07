import { ReactNode, useEffect, useState } from "react";
import { Pressable, PressableProps, StyleProp, Text, TextStyle, View, ViewStyle, StyleSheet } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Check } from "lucide-react-native";
import { haptic } from "../lib/haptics";
import { colors, shadows, themed, gradients, onGradient, confettiColors } from "../lib/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pressable that springs down slightly while pressed and gives a light haptic
 * tick. Use it for anything tappable that should feel physical.
 */
export function PressableScale({
  children,
  style,
  onPress,
  scaleTo = 0.96,
  hapticStyle = "tap",
  disabled,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  hapticStyle?: "tap" | "press" | "select" | "none";
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        scale.value = withSpring(scaleTo, { damping: 18, stiffness: 320 });
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 14, stiffness: 260 });
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (hapticStyle !== "none") haptic[hapticStyle]();
        onPress?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Fades and slides children up on mount. `index` staggers lists. */
export function FadeIn({
  children,
  index = 0,
  delay = 0,
  style,
  step = 60,
}: {
  children: ReactNode;
  index?: number;
  /** Extra wait (ms) before the stagger starts. */
  delay?: number;
  style?: StyleProp<ViewStyle>;
  step?: number;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(delay + Math.min(index, 10) * step).duration(420).springify().damping(18)} style={style}>
      {children}
    </Animated.View>
  );
}

/** Brand gradient card used for hero surfaces. */
export function GradientCard({
  children,
  style,
  colors = gradients.brand,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  colors?: readonly [string, string, ...string[]];
}) {
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.gradient, style]}>
      {/* soft decorative orbs */}
      <View pointerEvents="none" style={[styles.orb, { width: 180, height: 180, top: -70, right: -50, opacity: 0.12 }]} />
      <View pointerEvents="none" style={[styles.orb, { width: 120, height: 120, bottom: -50, left: -30, opacity: 0.08 }]} />
      {children}
    </LinearGradient>
  );
}

/**
 * Counts up to `value` when it changes. `format` turns the running number
 * into text (e.g. formatINR). Uses JS timing so it works on any architecture.
 */
export function CountUp({
  value,
  format,
  style,
  duration = 700,
}: {
  value: number;
  format: (n: number) => string;
  style?: StyleProp<TextStyle>;
  duration?: number;
}) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const from = shown;
    const to = value;
    if (from === to) return;
    const start = Date.now();
    let frame: ReturnType<typeof requestAnimationFrame>;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(t >= 1 ? to : from + (to - from) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <Text style={style}>{format(Math.round(shown * 100) / 100)}</Text>;
}

/** Expanding ring that pulses behind a round button (e.g. the mic). */
export function PulseRing({ size, color, delay = 0 }: { size: number; color: string; delay?: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false));
  }, [delay, progress]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - progress.value),
    transform: [{ scale: 1 + progress.value * 0.6 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]}
    />
  );
}

/** Horizontal bar that grows to `fraction` (0..1) on mount. */
export function GrowBar({ fraction, color, height = 8, delay = 0 }: { fraction: number; color: string; height?: number; delay?: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withDelay(delay, withTiming(Math.max(0, Math.min(1, fraction)), { duration: 650, easing: Easing.out(Easing.cubic) }));
  }, [fraction, delay, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: colors.cardSecondary, overflow: "hidden" }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, style]} />
    </View>
  );
}

const CONFETTI = confettiColors;

/** One confetti piece flying out from the centre. */
function ConfettiPiece({ angle, dist, color, w, i }: { angle: number; dist: number; color: string; w: number; i: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(i * 12, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [p, i]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.15 ? p.value / 0.15 : p.value > 0.8 ? (1 - p.value) / 0.2 : 1,
    transform: [
      { translateX: Math.cos(angle) * dist * p.value },
      { translateY: (Math.sin(angle) * dist + 18) * p.value },
      { rotate: `${(i % 2 ? 1 : -1) * 220 * p.value}deg` },
    ],
  }));
  return <Animated.View style={[{ position: "absolute", width: w, height: w * 1.6, borderRadius: 2, backgroundColor: color }, style]} />;
}

/** Green check that pops in with a ring pulse and a small confetti burst — shown after saving. */
export function SuccessBurst({ size = 84, confetti = true }: { size?: number; confetti?: boolean }) {
  const pop = useSharedValue(0);
  const ring = useSharedValue(0);
  useEffect(() => {
    pop.value = withSpring(1, { damping: 9, stiffness: 180 });
    ring.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [pop, ring]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.35 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 1.1 }] }));
  const pieces = Array.from({ length: 14 }, (_, i) => ({
    angle: (i / 14) * Math.PI * 2 + (i % 2) * 0.2,
    dist: size * (0.85 + (i % 3) * 0.22),
    color: CONFETTI[i % CONFETTI.length],
    w: 6 + (i % 3) * 2,
  }));
  const box = size * 2.6;
  return (
    <View style={{ width: box, height: box, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: colors.positive }, ringStyle]} />
      {confetti ? pieces.map((p, i) => <ConfettiPiece key={i} i={i} {...p} />) : null}
      <Animated.View
        style={[
          { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.positive, alignItems: "center", justifyContent: "center" },
          shadows.md,
          popStyle,
        ]}
      >
        <Check color={colors.onDark} size={size * 0.5} strokeWidth={3.2} />
      </Animated.View>
    </View>
  );
}

const styles = themed(() => ({
  gradient: { borderRadius: 24, padding: 22, overflow: "hidden" },
  orb: { position: "absolute", borderRadius: 999, backgroundColor: onGradient.text },
}));
