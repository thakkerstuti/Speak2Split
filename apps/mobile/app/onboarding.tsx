import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Dimensions, Animated, Easing, Pressable, type FlatList } from "react-native";
import { useRouter } from "expo-router";
import { Home, DollarSign, CalendarCheck, BarChart3, Wallet, Users, Mic, CheckCircle2, HandCoins } from "lucide-react-native";
import { useAuthStore } from "../store/auth-store";
import { colors, spacing, radius, typography, fonts, shadows, themed } from "../lib/theme";
import { Button } from "../components/ui";
import { ThemeToggle } from "../components/ThemeToggle";

const { width } = Dimensions.get("window");

const SLIDES = [
  {
    title: "Split Money Made\nSimple for Roommates",
    subtitle: "Whether it's rent, groceries, or weekend plans, keep everyone on the same page. Add, split, and settle with just a tap.",
  },
  {
    title: "Just Say the\nExpense Out Loud",
    subtitle: '"I paid 2400 for electricity" — Speak2Split understands the amount, who paid, and who\'s splitting it. No typing needed.',
  },
  {
    title: "See Balances,\nSettle Instantly",
    subtitle: "Always know who owes what. Settle up in one tap, and everyone in the group sees it update in real time.",
  },
];

/** Gentle up-and-down float for hero elements. */
function useFloat(delay = 0, amplitude = 6) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1800, delay, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  return { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -amplitude] }) }] };
}

function Badge({ style, icon: Icon, solid, delay }: { style: object; icon: any; solid?: boolean; delay: number }) {
  const float = useFloat(delay, 7);
  return (
    <Animated.View
      style={[
        styles.floatingBadge,
        style,
        solid ? { backgroundColor: colors.primary } : { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
        float,
      ]}
    >
      <Icon color={solid ? colors.onDark : colors.primary} size={18} strokeWidth={2.4} />
    </Animated.View>
  );
}

function HeroSplit() {
  return (
    <View style={styles.orbitCircle}>
      <View style={styles.centerCard}>
        <Home color={colors.primary} size={42} strokeWidth={2} />
        <Users color={colors.primary} size={20} />
      </View>
      <Badge style={{ top: 6, left: 18 }} icon={DollarSign} solid delay={0} />
      <Badge style={{ top: 6, right: 18 }} icon={CalendarCheck} delay={300} />
      <Badge style={{ bottom: 20, right: 10 }} icon={BarChart3} solid delay={600} />
      <Badge style={{ bottom: 20, left: 10 }} icon={Wallet} delay={900} />
    </View>
  );
}

function HeroVoice() {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const ring = (offset: number) => {
    const p = Animated.modulo(Animated.add(pulse, offset), 1);
    return {
      opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
      transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 2.3] }) }],
    };
  };
  const float = useFloat(200, 5);
  return (
    <View style={styles.heroBox}>
      <Animated.View style={[styles.ring, ring(0)]} />
      <Animated.View style={[styles.ring, ring(0.5)]} />
      <View style={styles.bigMic}>
        <Mic color={colors.onDark} size={44} strokeWidth={2.2} />
      </View>
      <Animated.View style={[styles.bubble, { top: 8, right: 0 }, float]}>
        <Text style={styles.bubbleText}>Say who paid what</Text>
      </Animated.View>
      <Animated.View style={[styles.bubble, styles.bubbleResult, { bottom: 10, left: 0 }, float]}>
        <CheckCircle2 color={colors.positiveDark} size={16} />
        <Text style={[styles.bubbleText, { color: colors.positiveDark }]}>Split for you</Text>
      </Animated.View>
    </View>
  );
}

function HeroSettle() {
  const float = useFloat(0, 6);
  const float2 = useFloat(500, 6);
  return (
    <View style={styles.heroBox}>
      <Animated.View style={[styles.balanceChip, { top: 20, left: 0 }, float]}>
        <HandCoins color={colors.positiveDark} size={20} />
        <View>
          <Text style={styles.chipTitle}>A friend owes you</Text>
          <Text style={[styles.chipAmount, { color: colors.positiveDark }]}>₹600</Text>
        </View>
      </Animated.View>
      <Animated.View style={[styles.balanceChip, { bottom: 24, right: 0 }, float2]}>
        <CheckCircle2 color={colors.primary} size={20} />
        <View>
          <Text style={styles.chipTitle}>Goa trip</Text>
          <Text style={[styles.chipAmount, { color: colors.primary }]}>All settled</Text>
        </View>
      </Animated.View>
      <View style={styles.settleCircle}>
        <CheckCircle2 color={colors.onDark} size={54} strokeWidth={2.2} />
      </View>
    </View>
  );
}

const HEROES = [HeroSplit, HeroVoice, HeroSettle];

export default function OnboardingScreen() {
  const router = useRouter();
  const scrollRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const [index, setIndex] = useState(0);

  const finish = async () => {
    await useAuthStore.getState().setOnboarded(true);
    router.replace("/(auth)/login");
  };

  const next = () => {
    if (index < SLIDES.length - 1) {
      scrollRef.current?.scrollToOffset({ offset: (index + 1) * width, animated: true });
      setIndex(index + 1);
    } else {
      finish();
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.skipRow}>
        <ThemeToggle />
        {index < SLIDES.length - 1 ? (
          <Pressable style={styles.skipPill} onPress={finish} hitSlop={12}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        ) : (
          <View style={{ height: 36 }} />
        )}
      </View>

      <Animated.FlatList
        ref={scrollRef}
        data={SLIDES}
        keyExtractor={(_, i) => String(i)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: false })}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }: { item: (typeof SLIDES)[number]; index: number }) => {
          const Hero = HEROES[i];
          const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
          return (
            <View style={[styles.slide, { width }]}>
              <Animated.View
                style={[
                  styles.illustrationWrap,
                  {
                    opacity: scrollX.interpolate({ inputRange, outputRange: [0, 1, 0], extrapolate: "clamp" }),
                    transform: [
                      { scale: scrollX.interpolate({ inputRange, outputRange: [0.8, 1, 0.8], extrapolate: "clamp" }) },
                      { translateX: scrollX.interpolate({ inputRange, outputRange: [width * 0.25, 0, -width * 0.25], extrapolate: "clamp" }) },
                    ],
                  },
                ]}
              >
                <Hero />
              </Animated.View>
              <Animated.View style={{ alignItems: "center", opacity: scrollX.interpolate({ inputRange, outputRange: [0, 1, 0], extrapolate: "clamp" }) }}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.subtitle}>{item.subtitle}</Text>
              </Animated.View>
            </View>
          );
        }}
      />

      <View style={styles.footer}>
        <View style={styles.dotsRow}>
          {SLIDES.map((_, i) => {
            const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
            return (
              <Animated.View
                key={i}
                style={[
                  styles.dot,
                  {
                    width: scrollX.interpolate({ inputRange, outputRange: [8, 24, 8], extrapolate: "clamp" }),
                    backgroundColor: scrollX.interpolate({ inputRange, outputRange: [colors.border, colors.primary, colors.border], extrapolate: "clamp" }),
                  },
                ]}
              />
            );
          })}
        </View>
        <Button label={index === SLIDES.length - 1 ? "Get started" : "Next"} onPress={next} />
      </View>
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  skipRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.xl + 10 },
  skipPill: { backgroundColor: colors.primaryMuted, paddingHorizontal: 20, paddingVertical: 8, borderRadius: radius.pill },
  skipText: { color: colors.primary, fontFamily: fonts.bold, fontSize: 14 },
  slide: { flex: 1, paddingHorizontal: spacing.xl, alignItems: "center", paddingTop: spacing.md },
  illustrationWrap: { width: 280, height: 280, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  heroBox: { width: 280, height: 280, alignItems: "center", justifyContent: "center" },

  orbitCircle: {
    width: 250,
    height: 250,
    borderRadius: 125,
    borderWidth: 2,
    borderColor: colors.orbit,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  centerCard: {
    width: 140,
    height: 140,
    borderRadius: 24,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.accent,
    gap: 8,
    ...shadows.md,
  },
  floatingBadge: { position: "absolute", width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", ...shadows.md },

  ring: { position: "absolute", width: 110, height: 110, borderRadius: 55, backgroundColor: colors.primary },
  bigMic: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  bubble: {
    position: "absolute",
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    ...shadows.md,
  },
  bubbleResult: { backgroundColor: colors.positiveSoft, borderColor: colors.successBorder },
  bubbleText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },

  settleCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.positive,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.lg,
  },
  balanceChip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...shadows.md,
  },
  chipTitle: { fontFamily: fonts.medium, fontSize: 11, color: colors.textSecondary },
  chipAmount: { fontFamily: fonts.extrabold, fontSize: 15 },

  title: { ...typography.display, fontSize: 26, color: colors.textPrimary, textAlign: "center", lineHeight: 34 },
  subtitle: { ...typography.bodyRegular, color: colors.textSecondary, textAlign: "center", marginTop: spacing.md, lineHeight: 22, paddingHorizontal: spacing.xs },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl + 10, paddingTop: spacing.md },
  dotsRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: spacing.xl },
  dot: { height: 8, borderRadius: 4 },
}));
