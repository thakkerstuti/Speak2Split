import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from "react-native-svg";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import * as SecureStore from "expo-secure-store";
import { buddyPalette } from "../lib/theme";

/**
 * Buddy — each user's own little character. Generated in code from the user's
 * id (no image AI, no cost): the same user always gets the same Buddy, and
 * "New look" in Profile picks another variant.
 */

const BODY = buddyPalette.bodies;
const INK = buddyPalette.ink;
const P = buddyPalette;

export interface BuddyTraits {
  body: string;
  shape: 0 | 1 | 2; // round, squircle, egg
  eyes: 0 | 1 | 2; // dots, ovals, happy
  mouth: 0 | 1 | 2; // smile, grin, small o
  accessory: 0 | 1 | 2 | 3 | 4 | 5; // none, cap, headphones, glasses, bow, antenna
  cheeks: boolean;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buddyTraits(seed: string): BuddyTraits {
  const h = hash(seed || "buddy");
  const pick = (n: number, shift: number) => Math.floor(h / 7 ** shift) % n;
  return {
    body: BODY[pick(BODY.length, 0)],
    shape: pick(3, 1) as BuddyTraits["shape"],
    eyes: pick(3, 2) as BuddyTraits["eyes"],
    mouth: pick(3, 3) as BuddyTraits["mouth"],
    accessory: pick(6, 4) as BuddyTraits["accessory"],
    cheeks: pick(2, 5) === 1,
  };
}

// ---- "New look": a per-device variant, stored next to the theme preference ----
const VARIANT_KEY = "speak2split_buddy_variant";
let variant = (() => {
  try {
    return Number(SecureStore.getItem(VARIANT_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
})();
const variantListeners = new Set<() => void>();
export function nextBuddyLook() {
  variant += 1;
  try {
    SecureStore.setItem(VARIANT_KEY, String(variant));
  } catch {
    /* not persisted — fine */
  }
  variantListeners.forEach((l) => l());
}
/** Seed for this user's Buddy (user id + chosen look). */
export function useBuddySeed(userId?: string | null): string {
  const v = useSyncExternalStore(
    (l) => {
      variantListeners.add(l);
      return () => variantListeners.delete(l);
    },
    () => variant
  );
  return `${userId ?? "guest"}:${v}`;
}

function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amount)));
  return `rgb(${c((n >> 16) & 255)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

/**
 * The character. `waving` plays a 3-wave hello; `talking` animates the mouth.
 */
export function BuddyAvatar({
  seed,
  size = 96,
  waving = false,
  talking = false,
  style,
}: {
  seed: string;
  size?: number;
  waving?: boolean;
  talking?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = buddyTraits(seed);
  const [blink, setBlink] = useState(false);
  const [mouthOpen, setMouthOpen] = useState(false);

  // Blink every few seconds.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const loop = () => {
      timer = setTimeout(() => {
        if (!alive) return;
        setBlink(true);
        setTimeout(() => alive && setBlink(false), 140);
        loop();
      }, 2600 + Math.random() * 2400);
    };
    loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  // Mouth flaps while talking.
  useEffect(() => {
    if (!talking) {
      setMouthOpen(false);
      return;
    }
    const id = setInterval(() => setMouthOpen((o) => !o), 170);
    return () => clearInterval(id);
  }, [talking]);

  // Gentle idle bob.
  const bob = useSharedValue(0);
  useEffect(() => {
    bob.value = withRepeat(withSequence(withTiming(-3, { duration: 1300, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.sin) })), -1);
  }, [bob]);
  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value * (size / 96) }] }));

  // Waving arm: pivots at the shoulder (bottom of the arm view).
  const REST = 150;
  const arm = useSharedValue(REST);
  const lastWave = useRef(false);
  useEffect(() => {
    if (waving && !lastWave.current) {
      arm.value = withSequence(
        withTiming(20, { duration: 260, easing: Easing.out(Easing.back(1.5)) }),
        withRepeat(withSequence(withTiming(48, { duration: 170 }), withTiming(6, { duration: 170 })), 3, false),
        withTiming(20, { duration: 140 }),
        withTiming(REST, { duration: 420, easing: Easing.inOut(Easing.quad) })
      );
    }
    lastWave.current = waving;
  }, [waving, arm]);
  const armStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${arm.value}deg` }] }));

  const light = shade(t.body, 0.22);
  const dark = shade(t.body, -0.18);
  const eyeY = t.shape === 2 ? 56 : 58;

  const eyes = blink ? (
    <G stroke={INK} strokeWidth={3} strokeLinecap="round">
      <Line x1={41} y1={eyeY} x2={51} y2={eyeY} />
      <Line x1={69} y1={eyeY} x2={79} y2={eyeY} />
    </G>
  ) : t.eyes === 0 ? (
    <G>
      <Circle cx={46} cy={eyeY} r={5.5} fill={INK} />
      <Circle cx={74} cy={eyeY} r={5.5} fill={INK} />
      <Circle cx={47.8} cy={eyeY - 2} r={1.7} fill={P.white} />
      <Circle cx={75.8} cy={eyeY - 2} r={1.7} fill={P.white} />
    </G>
  ) : t.eyes === 1 ? (
    <G>
      <Ellipse cx={46} cy={eyeY} rx={6} ry={8} fill={P.white} />
      <Ellipse cx={74} cy={eyeY} rx={6} ry={8} fill={P.white} />
      <Circle cx={47} cy={eyeY + 1} r={3.6} fill={INK} />
      <Circle cx={75} cy={eyeY + 1} r={3.6} fill={INK} />
    </G>
  ) : (
    <G stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none">
      <Path d={`M40 ${eyeY + 2} Q46 ${eyeY - 6} 52 ${eyeY + 2}`} />
      <Path d={`M68 ${eyeY + 2} Q74 ${eyeY - 6} 80 ${eyeY + 2}`} />
    </G>
  );

  const my = eyeY + 18;
  const mouth =
    talking && mouthOpen ? (
      <G>
        <Ellipse cx={60} cy={my + 1} rx={8} ry={6.5} fill={INK} />
        <Ellipse cx={60} cy={my + 4} rx={4.5} ry={2.5} fill={P.tongue} />
      </G>
    ) : t.mouth === 1 && !talking ? (
      <G>
        <Path d={`M48 ${my - 2} Q60 ${my + 12} 72 ${my - 2} Z`} fill={INK} />
        <Path d={`M53 ${my + 3} Q60 ${my + 8} 67 ${my + 3}`} fill={P.tongue} />
      </G>
    ) : t.mouth === 2 && !talking ? (
      <Ellipse cx={60} cy={my} rx={4} ry={4.8} fill={INK} />
    ) : (
      <Path d={`M49 ${my - 2} Q60 ${my + 8} 71 ${my - 2}`} stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    );

  const body =
    t.shape === 0 ? (
      <Circle cx={60} cy={68} r={40} fill={t.body} />
    ) : t.shape === 1 ? (
      <Rect x={20} y={28} width={80} height={80} rx={30} fill={t.body} />
    ) : (
      <Ellipse cx={60} cy={68} rx={36} ry={44} fill={t.body} />
    );
  const topY = t.shape === 2 ? 24 : 28;

  const accessory =
    t.accessory === 1 ? (
      <G>
        <Path d={`M30 ${topY + 14} Q60 ${topY - 16} 90 ${topY + 14} Z`} fill={INK} />
        <Rect x={58} y={topY + 8} width={40} height={7} rx={3.5} fill={INK} />
        <Circle cx={60} cy={topY - 2} r={4} fill={P.capBadge} />
      </G>
    ) : t.accessory === 2 ? (
      <G>
        <Path d={`M24 ${topY + 34} Q60 ${topY - 24} 96 ${topY + 34}`} stroke={INK} strokeWidth={5} fill="none" strokeLinecap="round" />
        <Rect x={14} y={topY + 26} width={14} height={22} rx={7} fill={INK} />
        <Rect x={92} y={topY + 26} width={14} height={22} rx={7} fill={INK} />
      </G>
    ) : t.accessory === 3 && !blink ? (
      <G stroke={INK} strokeWidth={2.6} fill="none">
        <Circle cx={46} cy={eyeY} r={10} />
        <Circle cx={74} cy={eyeY} r={10} />
        <Line x1={56} y1={eyeY} x2={64} y2={eyeY} />
      </G>
    ) : t.accessory === 4 ? (
      <G fill={P.bow}>
        <Path d={`M74 ${topY + 6} L88 ${topY - 4} L88 ${topY + 16} Z`} />
        <Path d={`M74 ${topY + 6} L60 ${topY - 4} L60 ${topY + 16} Z`} />
        <Circle cx={74} cy={topY + 6} r={4} fill={P.bowKnot} />
      </G>
    ) : t.accessory === 5 ? (
      <G>
        <Line x1={60} y1={topY + 2} x2={60} y2={topY - 14} stroke={dark} strokeWidth={3} strokeLinecap="round" />
        <Circle cx={60} cy={topY - 16} r={5.5} fill={P.antennaBall} />
      </G>
    ) : null;

  const armW = size * 0.2;
  const armH = size * 0.34;

  return (
    <Animated.View style={[{ width: size, height: size }, bobStyle, style]}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Ellipse cx={60} cy={114} rx={28} ry={4} fill={P.shadow} opacity={0.12} />
        {/* left arm (static) */}
        <Ellipse cx={23} cy={82} rx={8} ry={13} fill={dark} transform="rotate(25 23 82)" />
        {body}
        <Ellipse cx={60} cy={86} rx={22} ry={16} fill={light} opacity={0.55} />
        {t.cheeks ? (
          <G fill={P.cheek} opacity={0.45}>
            <Circle cx={36} cy={eyeY + 12} r={5} />
            <Circle cx={84} cy={eyeY + 12} r={5} />
          </G>
        ) : null}
        {eyes}
        {mouth}
        {accessory}
      </Svg>
      {/* right arm: pivots at the shoulder so it can wave */}
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", left: size * 0.73, top: size * 0.62 - armH, width: armW, height: armH, transformOrigin: "50% 100%" },
          armStyle,
        ]}
      >
        <Svg width={armW} height={armH} viewBox="0 0 24 40">
          <Rect x={7} y={10} width={10} height={30} rx={5} fill={dark} />
          <Circle cx={12} cy={9} r={8} fill={t.body} stroke={dark} strokeWidth={2} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

export function BuddyFace(props: { seed: string; size?: number }) {
  return (
    <View style={{ width: props.size ?? 40, height: props.size ?? 40 }}>
      <BuddyAvatar seed={props.seed} size={props.size ?? 40} />
    </View>
  );
}
