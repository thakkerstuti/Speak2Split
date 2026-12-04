import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { useAuthStore } from "../store/auth-store";
import { colors, fonts, shadows, spacing, themed } from "../lib/theme";
import { firstName } from "../lib/format";
import { haptic } from "../lib/haptics";
import { BuddyAvatar, useBuddySeed } from "./Buddy";
import { useToast } from "./Toast";

// Once per app launch: Buddy pops up and waves. After that Buddy just sits there.
let greetedThisLaunch = false;
let hiddenThisLaunch = false;

/** Floating Buddy on Home — waves hello when the app opens; tap to talk. */
export function BuddyLauncher({ tucked = false }: { tucked?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const user = useAuthStore((s) => s.user);
  const seed = useBuddySeed(user?.id);
  const [hidden, setHidden] = useState(hiddenThisLaunch);
  const [waving, setWaving] = useState(false);
  const [bubble, setBubble] = useState(false);
  // After the hello, Buddy settles into a smaller size so it doesn't cover content.
  const [compact, setCompact] = useState(greetedThisLaunch);

  const rise = useSharedValue(greetedThisLaunch ? 0 : 220);
  useEffect(() => {
    if (greetedThisLaunch || hidden) return;
    greetedThisLaunch = true;
    rise.value = withDelay(600, withSpring(0, { damping: 13, stiffness: 110 }));
    const t1 = setTimeout(() => {
      setWaving(true);
      setBubble(true);
      haptic.tap();
    }, 1100);
    const t2 = setTimeout(() => setWaving(false), 3200);
    const t3 = setTimeout(() => {
      setBubble(false);
      setCompact(true);
    }, 5600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [hidden, rise]);

  // Tucked: slide mostly off the right edge and fade a little while the page scrolls.
  const tuck = useSharedValue(0);
  useEffect(() => {
    tuck.value = withTiming(tucked ? 1 : 0, { duration: tucked ? 180 : 320 });
  }, [tucked, tuck]);
  const size = useSharedValue(compact ? 1 : 0);
  useEffect(() => {
    size.value = withTiming(compact ? 1 : 0, { duration: 420 });
  }, [compact, size]);
  const riseStyle = useAnimatedStyle(() => ({
    opacity: 1 - tuck.value * 0.35,
    transform: [
      { translateY: rise.value + size.value * 58 },
      { translateX: tuck.value * 56 + size.value * 14 },
      { scale: (1 - tuck.value * 0.12) * (1 - size.value * 0.26) },
    ],
  }));
  const press = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  if (hidden || !user) return null;
  const bottom = 60 + Math.max(insets.bottom, 10) + spacing.md;

  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { bottom }, riseStyle]}>
      {bubble && !tucked ? (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(220)} style={styles.bubble}>
          <Text style={styles.bubbleTitle}>Hi {firstName(user.displayName)}</Text>
          <Text style={styles.bubbleText}>I'm Buddy. Tap me if you have a question about your money.</Text>
          <View style={styles.bubbleTail} />
        </Animated.View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Talk to Buddy, your money helper"
        accessibilityHint="Long press to hide Buddy until you reopen the app"
        onPressIn={() => (press.value = withTiming(0.9, { duration: 90 }))}
        onPressOut={() => (press.value = withSpring(1, { damping: 8 }))}
        onPress={() => {
          haptic.press();
          setBubble(false);
          router.push("/(tabs)/assistant");
        }}
        onLongPress={() => {
          haptic.select();
          hiddenThisLaunch = true;
          setHidden(true);
          toast.info("Buddy is hidden", "Buddy will be back next time you open the app.");
        }}
      >
        <Animated.View style={[styles.button, pressStyle]}>
          <BuddyAvatar seed={seed} size={74} waving={waving} talking={waving} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = themed(() => ({
  wrap: { position: "absolute", right: spacing.md, alignItems: "flex-end", zIndex: 20 },
  button: { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  bubble: {
    maxWidth: 230,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 6,
    marginRight: 22,
    ...shadows.md,
  },
  bubbleTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  bubbleText: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2, lineHeight: 17 },
  bubbleTail: {
    position: "absolute",
    bottom: -7,
    right: 26,
    width: 14,
    height: 14,
    backgroundColor: colors.card,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    transform: [{ rotate: "45deg" }],
  },
}));
