import { type ComponentRef, forwardRef } from "react";
import { Text, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import { LinearGradient } from "expo-linear-gradient";
import { fonts, gradients, onGradient, themed } from "../lib/theme";
import { categoryMeta, formatINR } from "../lib/format";
import { MonthInsight } from "../lib/insights";
import { GroupRecap } from "../lib/api";
import { awardStyle } from "../lib/awards";
import { BuddyAvatar } from "./Buddy";

/**
 * Shareable image cards. They always use the brand gradient (the same in light
 * and dark mode) so they read well on WhatsApp or Instagram.
 */

function monthLine(insight: MonthInsight): string {
  const top = insight.byCategory[0];
  if (!top) return "A quiet month";
  const label = categoryMeta(top.category).label.toLowerCase();
  const share = insight.myShare > 0 ? Math.round((top.amount / insight.myShare) * 100) : 0;
  if (insight.lastMonthShare > 0 && insight.myShare < insight.lastMonthShare) {
    const less = Math.round(((insight.lastMonthShare - insight.myShare) / insight.lastMonthShare) * 100);
    return `${less}% less than last month`;
  }
  return `${share}% went on ${label}`;
}

/** "My month" card. */
export const RecapCard = forwardRef<ComponentRef<typeof View>, { insight: MonthInsight; monthName: string; firstName: string; seed: string }>(function RecapCard(
  { insight, monthName, firstName, seed },
  ref
) {
  const top = insight.byCategory.slice(0, 3);
  const max = Math.max(1, ...top.map((c) => c.amount));
  return (
    <View ref={ref} collapsable={false} style={styles.clip}>
      <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={[styles.orb, { width: 200, height: 200, top: -80, right: -60 }]} />
        <View style={[styles.orb, { width: 140, height: 140, bottom: -60, left: -40 }]} />
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{monthName.toUpperCase()} RECAP</Text>
            <Text style={styles.name}>{firstName}'s month</Text>
          </View>
          <BuddyAvatar seed={seed} size={64} />
        </View>
        <Text style={styles.amount}>{formatINR(insight.myShare)}</Text>
        <Text style={styles.caption}>
          my share across {insight.count} {insight.count === 1 ? "expense" : "expenses"}
        </Text>
        <View style={styles.bars}>
          {top.map((c) => {
            const meta = categoryMeta(c.category);
            return (
              <View key={c.category} style={styles.barRow}>
                <View style={styles.barLabelRow}>
                  <meta.icon color={onGradient.text} size={14} strokeWidth={2.2} />
                  <Text style={styles.barLabel} numberOfLines={1}>
                    {meta.label}
                  </Text>
                </View>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${Math.max(6, (c.amount / max) * 100)}%` }]} />
                </View>
                <Text style={styles.barValue}>{formatINR(c.amount)}</Text>
              </View>
            );
          })}
        </View>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{monthLine(insight)}</Text>
        </View>
        <Text style={styles.footer}>Speak2Split · split bills by saying them</Text>
      </LinearGradient>
    </View>
  );
});

/** Group recap card: total and the top awards, each with that person's Buddy. */
export const TripRecapCard = forwardRef<ComponentRef<typeof View>, { recap: GroupRecap; seedFor: (userId: string) => string; dateLabel: string }>(function TripRecapCard(
  { recap, seedFor, dateLabel },
  ref
) {
  const topCategory = recap.categories[0];
  return (
    <View ref={ref} collapsable={false} style={styles.clip}>
      <LinearGradient colors={gradients.recap} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        <View style={[styles.orb, { width: 200, height: 200, top: -80, right: -60 }]} />
        <View style={[styles.orb, { width: 140, height: 140, bottom: -60, left: -40 }]} />
        {dateLabel ? <Text style={styles.kicker}>{dateLabel.toUpperCase()}</Text> : null}
        <Text style={styles.name}>{recap.group.name} recap</Text>
        <Text style={styles.amount}>{formatINR(recap.totalSpent)}</Text>
        <Text style={styles.caption}>
          {recap.expenseCount} expenses · {recap.memberCount} people
          {topCategory ? ` · ${topCategory.pct}% ${categoryMeta(topCategory.category).label.toLowerCase()}` : ""}
        </Text>
        <View style={styles.awardList}>
          {recap.awards.slice(0, 4).map((a) => {
            const award = awardStyle(a.key);
            return (
              <View key={a.key} style={styles.awardRow}>
                <BuddyAvatar seed={seedFor(a.userId)} size={40} />
                <View style={{ flex: 1 }}>
                  <View style={styles.awardTitleRow}>
                    <award.icon color={onGradient.text} size={14} strokeWidth={2.2} />
                    <Text style={styles.awardTitle}>{a.title}</Text>
                  </View>
                  <Text style={styles.awardWho} numberOfLines={1}>
                    {a.displayName} · {a.detail}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        <Text style={styles.footer}>Speak2Split · split bills by saying them</Text>
      </LinearGradient>
    </View>
  );
});

/** Turns a card into a PNG and opens the share sheet (WhatsApp, Instagram, …). */
export async function shareRecap(view: ComponentRef<typeof View> | null): Promise<void> {
  if (!view) throw new Error("Card isn't ready yet");
  const uri = await captureRef(view, { format: "png", quality: 1, result: "tmpfile" });
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this phone");
  await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share recap" });
}

const styles = themed(() => ({
  clip: { borderRadius: 24, overflow: "hidden" },
  card: { padding: 22, borderRadius: 24, overflow: "hidden" },
  orb: { position: "absolute", borderRadius: 999, backgroundColor: onGradient.text, opacity: 0.07 },
  headerRow: { flexDirection: "row", alignItems: "center" },
  kicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.4, color: onGradient.faint },
  name: { fontFamily: fonts.extrabold, fontSize: 22, color: onGradient.text, marginTop: 2, letterSpacing: -0.4 },
  amount: { fontFamily: fonts.extrabold, fontSize: 42, color: onGradient.text, marginTop: 14, letterSpacing: -1.4 },
  caption: { fontFamily: fonts.medium, fontSize: 14, color: onGradient.soft, marginTop: 2 },
  bars: { marginTop: 18, gap: 10 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  barLabelRow: { width: 104, flexDirection: "row", alignItems: "center", gap: 6 },
  barLabel: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: onGradient.text },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: onGradient.track, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4, backgroundColor: onGradient.owed },
  barValue: { width: 70, textAlign: "right", fontFamily: fonts.bold, fontSize: 13, color: onGradient.text },
  pill: { marginTop: 18, alignSelf: "flex-start", backgroundColor: onGradient.glass, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  pillText: { fontFamily: fonts.bold, fontSize: 13, color: onGradient.text },
  awardList: { marginTop: 16, gap: 10 },
  awardRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: onGradient.glassFaint, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 8 },
  awardTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  awardTitle: { fontFamily: fonts.bold, fontSize: 14, color: onGradient.text },
  awardWho: { fontFamily: fonts.medium, fontSize: 12, color: onGradient.soft, marginTop: 1 },
  footer: { fontFamily: fonts.medium, fontSize: 11, color: onGradient.fainter, marginTop: 18 },
}));
