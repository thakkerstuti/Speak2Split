import * as Haptics from "expo-haptics";

/**
 * Small, safe wrappers around expo-haptics. Haptics are a nice-to-have: they
 * must never throw (e.g. on devices without a vibrator or in a dev client that
 * was built before the module was added).
 */
const run = (fn: () => Promise<void>) => {
  try {
    fn().catch(() => {});
  } catch {
    // module unavailable — ignore
  }
};

export const haptic = {
  /** Light tick for ordinary taps. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Firmer press for primary actions like the mic. */
  press: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** Selection change (chips, tabs). */
  select: () => run(() => Haptics.selectionAsync()),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
