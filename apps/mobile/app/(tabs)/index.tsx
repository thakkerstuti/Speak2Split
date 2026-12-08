import { type ComponentRef, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Bell, Mic, Camera, Edit3, ChevronRight, Users, HandCoins, TrendingDown, TrendingUp, Sparkles } from "lucide-react-native";
import { groupsApi, settlementsApi, expensesApi, notificationsApi } from "../../lib/api";
import { useAuthStore } from "../../store/auth-store";
import { colors, spacing, radius, fonts, shadows, themed, onGradient } from "../../lib/theme";
import { formatINR, formatShortDate, firstName, categoryMeta } from "../../lib/format";
import { monthInsight } from "../../lib/insights";
import { Avatar, AvatarStack, Button, Card, CategoryIcon, EmptyState, IconButton, SectionHeader, Sheet, Skeleton } from "../../components/ui";
import { CountUp, FadeIn, GradientCard, GrowBar, PressableScale, PulseRing } from "../../components/motion";
import { ThemeToggle } from "../../components/ThemeToggle";
import { BuddyLauncher } from "../../components/BuddyLauncher";
import { RecapCard, shareRecap } from "../../components/RecapCard";
import { useBuddySeed } from "../../components/Buddy";
import { useToast } from "../../components/Toast";
import { Share2 } from "lucide-react-native";

export default function DashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  // Buddy slides to the edge while you scroll, so it never covers what you're reading.
  const [buddyTucked, setBuddyTucked] = useState(false);
  const untuckTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tuckBuddy = () => {
    clearTimeout(untuckTimer.current);
    setBuddyTucked(true);
  };
  const untuckBuddySoon = () => {
    clearTimeout(untuckTimer.current);
    untuckTimer.current = setTimeout(() => setBuddyTucked(false), 900);
  };
  const [sharingRecap, setSharingRecap] = useState(false);
  const recapRef = useRef<ComponentRef<typeof View>>(null);
  const buddySeed = useBuddySeed(user?.id);
  const toast = useToast();

  const groupsQuery = useQuery({ queryKey: ["groups"], queryFn: groupsApi.list });
  const groupsKey = groupsQuery.data ? groupsQuery.data.map((g) => g.id).join(",") : "";

  const balancesQuery = useQuery({
    queryKey: ["all-balances", groupsKey],
    queryFn: async () => {
      if (!groupsQuery.data) return [];
      return Promise.all(
        groupsQuery.data.map((g) =>
          settlementsApi
            .balances(g.id)
            .then((b) => ({ group: g, ...b }))
            .catch(() => ({ group: g, balances: [], suggestedSettlements: [] }))
        )
      );
    },
    enabled: !!groupsQuery.data,
  });

  // Every expense across your groups: the newest feed "Recent activity", all of
  // them feed the "This month" breakdown.
  const allExpensesQuery = useQuery({
    queryKey: ["all-recent-expenses", groupsKey],
    queryFn: async () => {
      if (!groupsQuery.data) return [];
      const all = await Promise.all(
        groupsQuery.data.map((g) =>
          expensesApi
            .listForGroup(g.id)
            .then((list: any[]) => list.map((e) => ({ ...e, groupName: g.name, groupId: g.id })))
            .catch(() => [])
        )
      );
      return all.flat().sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime());
    },
    enabled: !!groupsQuery.data,
  });
  const recent = (allExpensesQuery.data ?? []).slice(0, 6);
  const insight = useMemo(() => monthInsight(allExpensesQuery.data ?? [], user?.id), [allExpensesQuery.data, user?.id]);

  const notificationsQuery = useQuery({ queryKey: ["notifications"], queryFn: notificationsApi.list });
  const unread = notificationsQuery.data?.filter((n) => !n.readAt).length ?? 0;

  const summary = useMemo(() => {
    let youOwe = 0;
    let youAreOwed = 0;
    for (const g of balancesQuery.data ?? []) {
      for (const s of g.suggestedSettlements ?? []) {
        if (s.fromUserId === user?.id) youOwe += Number(s.amount || 0);
        if (s.toUserId === user?.id) youAreOwed += Number(s.amount || 0);
      }
    }
    return { youOwe, youAreOwed, net: youAreOwed - youOwe };
  }, [balancesQuery.data, user?.id]);

  const owedToMe = useMemo(() => {
    for (const g of balancesQuery.data ?? []) {
      const s = g.suggestedSettlements?.find((x) => x.toUserId === user?.id);
      if (s) return { ...s, groupName: g.group.name, groupId: g.group.id };
    }
    return null;
  }, [balancesQuery.data, user?.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([groupsQuery.refetch(), balancesQuery.refetch(), allExpensesQuery.refetch(), notificationsQuery.refetch()]);
    setRefreshing(false);
  };

  const speak = () =>
    router.push({ pathname: "/(tabs)/add-expense", params: { mode: "voice", autostart: String(Date.now()), groupId: "" } });
  const loadingBalances = groupsQuery.isLoading || (balancesQuery.isLoading && !!groupsQuery.data?.length);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const monthName = new Date().toLocaleDateString("en-IN", { month: "long" });
  const topCategory = insight.byCategory[0]?.amount ?? 0;
  const vsLastMonth = insight.lastMonthShare > 0 ? (insight.myShare - insight.lastMonthShare) / insight.lastMonthShare : null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={styles.container}
        onScrollBeginDrag={tuckBuddy}
        onScrollEndDrag={untuckBuddySoon}
        onMomentumScrollBegin={tuckBuddy}
        onMomentumScrollEnd={untuckBuddySoon}
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {/* Header */}
        <FadeIn index={0} style={styles.header}>
          <Pressable onPress={() => router.push("/(tabs)/profile")} accessibilityLabel="Open profile">
            <Avatar name={user?.displayName} uri={user?.avatarUrl} size={44} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {firstName(user?.displayName)}
            </Text>
          </View>
          <ThemeToggle />
          <IconButton icon={Search} label="Search" onPress={() => router.push("/(tabs)/search")} />
          <IconButton icon={Bell} label="Notifications" badge={unread} onPress={() => router.push("/(tabs)/notifications")} />
        </FadeIn>

        {/* Balance */}
        <FadeIn index={1} style={styles.pad}>
          <GradientCard style={shadows.lg}>
            <Text style={styles.balanceLabel}>YOUR NET BALANCE</Text>
            {loadingBalances ? (
              <Skeleton width={170} height={40} style={{ marginVertical: 10, backgroundColor: onGradient.divider }} />
            ) : (
              <CountUp value={summary.net} format={(n) => formatINR(n, { sign: true })} style={styles.balanceAmount} />
            )}
            <Text style={styles.balanceCaption}>
              {summary.net > 0.009 ? "Overall, friends owe you" : summary.net < -0.009 ? "Overall, you owe friends" : "You're all settled up"}
            </Text>
            <View style={styles.balanceSplit}>
              <View style={styles.balancePill}>
                <View style={[styles.pillDot, { backgroundColor: onGradient.owe }]} />
                <View>
                  <Text style={styles.splitLabel}>YOU OWE</Text>
                  <Text style={styles.splitValue}>{formatINR(summary.youOwe)}</Text>
                </View>
              </View>
              <View style={styles.balancePill}>
                <View style={[styles.pillDot, { backgroundColor: onGradient.owed }]} />
                <View>
                  <Text style={styles.splitLabel}>YOU'RE OWED</Text>
                  <Text style={styles.splitValue}>{formatINR(summary.youAreOwed)}</Text>
                </View>
              </View>
            </View>
          </GradientCard>
        </FadeIn>

        {/* Voice-first quick add */}
        <FadeIn index={2} style={styles.pad}>
          <PressableScale onPress={speak} hapticStyle="press" style={styles.speakCard} accessibilityRole="button" accessibilityLabel="Add expense by voice">
            <View style={styles.speakMicWrap}>
              <PulseRing size={56} color={colors.primary} />
              <PulseRing size={56} color={colors.primary} delay={900} />
              <View style={styles.speakMic}>
                <Mic color={colors.onDark} size={26} strokeWidth={2.4} />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.speakTitle}>Just say it</Text>
              <Text style={styles.speakSub}>“Dinner 1200 with Rahul and Aisha”</Text>
            </View>
            <ChevronRight color={colors.primary} size={20} />
          </PressableScale>
          <View style={styles.quickRow}>
            <QuickAction
              icon={Camera}
              label="Scan bill"
              tint={colors.orange}
              bg={colors.orangeSoft}
              onPress={() => router.push({ pathname: "/(tabs)/add-expense", params: { mode: "receipt", groupId: "" } })}
            />
            <QuickAction
              icon={Edit3}
              label="Type it"
              tint={colors.purple}
              bg={colors.purpleSoft}
              onPress={() => router.push({ pathname: "/(tabs)/add-expense", params: { mode: "manual", groupId: "" } })}
            />
            <QuickAction icon={Users} label="Groups" tint={colors.positiveDark} bg={colors.positiveSoft} onPress={() => router.push("/(tabs)/groups")} />
          </View>
        </FadeIn>

        {/* Someone owes you */}
        {owedToMe ? (
          <FadeIn index={3} style={styles.pad}>
            <Card onPress={() => router.push(`/(tabs)/groups/${owedToMe.groupId}`)} style={styles.owedCard}>
              <View style={styles.owedIcon}>
                <HandCoins color={colors.positiveDark} size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.owedTitle}>
                  {firstName(owedToMe.fromDisplayName)} owes you {formatINR(owedToMe.amount)}
                </Text>
                <Text style={styles.owedSub}>in {owedToMe.groupName} · tap to settle</Text>
              </View>
              <ChevronRight color={colors.textMuted} size={18} />
            </Card>
          </FadeIn>
        ) : null}

        {/* This month */}
        {insight.count > 0 ? (
          <FadeIn index={4} style={styles.pad}>
            <SectionHeader title={`${monthName} so far`} actionLabel="Share" onAction={() => setRecapOpen(true)} />
            <Card>
              <View style={styles.monthTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.monthLabel}>Your share</Text>
                  <CountUp value={insight.myShare} format={(n) => formatINR(n)} style={styles.monthAmount} />
                  <Text style={styles.monthSub}>
                    across {insight.count} {insight.count === 1 ? "expense" : "expenses"}
                  </Text>
                </View>
                {vsLastMonth !== null ? (
                  <View style={[styles.trendPill, { backgroundColor: vsLastMonth > 0 ? colors.negativeSoft : colors.positiveSoft }]}>
                    {vsLastMonth > 0 ? (
                      <TrendingUp color={colors.negativeDark} size={14} strokeWidth={2.6} />
                    ) : (
                      <TrendingDown color={colors.positiveDark} size={14} strokeWidth={2.6} />
                    )}
                    <Text style={[styles.trendText, { color: vsLastMonth > 0 ? colors.negativeDark : colors.positiveDark }]}>
                      {Math.abs(Math.round(vsLastMonth * 100))}% vs last month
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={{ gap: 12, marginTop: spacing.md }}>
                {insight.byCategory.slice(0, 4).map((c, i) => {
                  const meta = categoryMeta(c.category);
                  return (
                    <View key={c.category} style={styles.catRow}>
                      <CategoryIcon category={c.category} size={32} />
                      <View style={{ flex: 1, gap: 6 }}>
                        <View style={styles.catLine}>
                          <Text style={styles.catName}>{meta.label}</Text>
                          <Text style={styles.catAmount}>{formatINR(c.amount)}</Text>
                        </View>
                        <GrowBar fraction={topCategory ? c.amount / topCategory : 0} color={meta.color} delay={150 + i * 90} />
                      </View>
                    </View>
                  );
                })}
              </View>
            </Card>
          </FadeIn>
        ) : null}

        {/* Groups */}
        <View style={styles.pad}>
          <SectionHeader title="Your groups" actionLabel="See all" onAction={() => router.push("/(tabs)/groups")} />
        </View>
        {groupsQuery.isLoading ? (
          <View style={[styles.pad, { flexDirection: "row", gap: spacing.md }]}>
            <Skeleton width={200} height={128} radius={20} />
            <Skeleton width={200} height={128} radius={20} />
          </View>
        ) : groupsQuery.data?.length === 0 ? (
          <View style={styles.pad}>
            <Card>
              <EmptyState
                icon={Users}
                title="Start your first group"
                body="Flatmates, a trip, family — split everything in one place."
                actionLabel="Create group"
                onAction={() => router.push("/(tabs)/groups")}
              />
            </Card>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
            {groupsQuery.data?.map((group, i) => {
              const gb = balancesQuery.data?.find((b) => b.group.id === group.id);
              const mine = gb?.balances?.find((b) => b.userId === user?.id)?.netBalance ?? 0;
              const names = gb?.balances?.map((b) => b.displayName) ?? [];
              const tone = mine > 0.009 ? colors.positiveDark : mine < -0.009 ? colors.negativeDark : colors.textSecondary;
              return (
                <FadeIn key={group.id} index={i} step={70}>
                  <PressableScale style={styles.groupCard} onPress={() => router.push(`/(tabs)/groups/${group.id}`)}>
                    <View style={[styles.groupAccent, { backgroundColor: tone }]} />
                    <Text style={styles.groupName} numberOfLines={1}>
                      {group.name}
                    </Text>
                    <Text style={[styles.groupBalance, { color: tone }]}>
                      {mine > 0.009 ? `You're owed ${formatINR(mine)}` : mine < -0.009 ? `You owe ${formatINR(-mine)}` : "Settled up"}
                    </Text>
                    <View style={styles.groupFooter}>
                      {names.length ? <AvatarStack names={names} size={26} /> : <View />}
                      <PressableScale
                        hitSlop={8}
                        hapticStyle="press"
                        style={styles.groupAdd}
                        onPress={() =>
                          router.push({ pathname: "/(tabs)/add-expense", params: { mode: "voice", groupId: group.id, autostart: String(Date.now()) } })
                        }
                        accessibilityLabel={`Add expense to ${group.name}`}
                      >
                        <Mic color={colors.primary} size={14} strokeWidth={2.6} />
                        <Text style={styles.groupAddText}>Add</Text>
                      </PressableScale>
                    </View>
                  </PressableScale>
                </FadeIn>
              );
            })}
          </ScrollView>
        )}

        {/* Recent activity */}
        <View style={styles.pad}>
          <SectionHeader title="Recent activity" />
          <Card padded={false} style={{ paddingHorizontal: spacing.md }}>
            {allExpensesQuery.isLoading || groupsQuery.isLoading ? (
              <View style={{ paddingVertical: spacing.md, gap: spacing.md }}>
                <Skeleton height={42} />
                <Skeleton height={42} />
                <Skeleton height={42} />
              </View>
            ) : !recent.length ? (
              <EmptyState icon={Sparkles} title="No expenses yet" body="Tap the mic and say what you spent — that's it." />
            ) : (
              recent.map((e: any, i: number) => {
                const share = e.participants?.find((p: any) => String(p.userId) === user?.id)?.shareAmount;
                const iPaid = e.payers?.some((p: any) => String(p.userId) === user?.id);
                return (
                  <FadeIn key={e.id} index={i}>
                    <Pressable
                      onPress={() => router.push(`/(tabs)/groups/${e.groupId}`)}
                      style={({ pressed }) => [styles.expenseRow, i < recent.length - 1 && styles.expenseDivider, pressed && { opacity: 0.6 }]}
                    >
                      <CategoryIcon category={e.category} size={42} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.expenseTitle} numberOfLines={1}>
                          {e.title}
                        </Text>
                        <Text style={styles.expenseMeta} numberOfLines={1}>
                          {e.groupName} · {formatShortDate(e.expenseDate)}
                          {e.source === "VOICE" ? " · Voice" : e.source === "RECEIPT_OCR" ? " · Scanned" : e.source === "RECURRING" ? " · Recurring" : ""}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={styles.expenseAmount}>{formatINR(e.amount)}</Text>
                        {share != null ? (
                          <Text style={[styles.expenseShare, { color: iPaid ? colors.positiveDark : colors.textSecondary }]}>
                            {iPaid ? "you paid" : `your share ${formatINR(share)}`}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  </FadeIn>
                );
              })
            )}
          </Card>
        </View>
      </ScrollView>
      <BuddyLauncher tucked={buddyTucked} />

      {/* Shareable month recap */}
      <Sheet visible={recapOpen} onClose={() => setRecapOpen(false)} title="Your month, as a card" subtitle="Share it on WhatsApp, Instagram or anywhere.">
        <RecapCard ref={recapRef} insight={insight} monthName={monthName} firstName={firstName(user?.displayName)} seed={buddySeed} />
        <Button
          label="Share card"
          icon={Share2}
          loading={sharingRecap}
          style={{ marginTop: spacing.lg }}
          onPress={async () => {
            setSharingRecap(true);
            try {
              await shareRecap(recapRef.current);
            } catch (err: any) {
              toast.error("Couldn't share the card", String(err?.message ?? err));
            } finally {
              setSharingRecap(false);
            }
          }}
        />
      </Sheet>
    </View>
  );
}

function QuickAction({ icon: Icon, label, onPress, tint, bg }: { icon: any; label: string; onPress: () => void; tint: string; bg: string }) {
  return (
    <PressableScale onPress={onPress} style={styles.quickAction} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.quickIcon, { backgroundColor: bg }]}>
        <Icon color={tint} size={18} strokeWidth={2.4} />
      </View>
      <Text style={styles.quickActionText}>{label}</Text>
    </PressableScale>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingHorizontal: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  greeting: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  name: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.textPrimary, letterSpacing: -0.5 },

  balanceLabel: { fontFamily: fonts.bold, fontSize: 11, color: onGradient.faint, letterSpacing: 1.2 },
  balanceAmount: { fontFamily: fonts.extrabold, fontSize: 40, color: colors.onDark, marginTop: 8, letterSpacing: -1.2 },
  balanceCaption: { fontFamily: fonts.medium, fontSize: 13, color: onGradient.soft, marginTop: 2 },
  balanceSplit: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  balancePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: onGradient.glassSubtle,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  splitLabel: { fontFamily: fonts.bold, fontSize: 10, color: onGradient.faint, letterSpacing: 0.8 },
  splitValue: { fontFamily: fonts.bold, fontSize: 17, marginTop: 2, color: colors.onDark },

  speakCard: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primaryMuted,
    ...shadows.md,
  },
  speakMicWrap: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
  speakMic: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  speakTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.textPrimary },
  speakSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  quickRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm + 2 },
  quickAction: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
  },
  quickIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  quickActionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textPrimary },

  owedCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md, borderColor: colors.successBorder, backgroundColor: colors.positiveSoft },
  owedIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.positiveSoft, alignItems: "center", justifyContent: "center" },
  owedTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  owedSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },

  monthTop: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  monthLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary },
  monthAmount: { fontFamily: fonts.extrabold, fontSize: 28, color: colors.textPrimary, letterSpacing: -0.8, marginTop: 2 },
  monthSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
  trendPill: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  trendText: { fontFamily: fonts.bold, fontSize: 11 },
  catRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 4 },
  catLine: { flexDirection: "row", justifyContent: "space-between" },
  catName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textPrimary },
  catAmount: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },

  groupCard: {
    width: 214,
    minHeight: 132,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: spacing.md,
    paddingLeft: spacing.md + 4,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "space-between",
    overflow: "hidden",
    ...shadows.sm,
  },
  groupAccent: { position: "absolute", left: 0, top: 16, bottom: 16, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  groupName: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
  groupBalance: { fontFamily: fonts.semibold, fontSize: 13, marginTop: 4 },
  groupFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md },
  groupAdd: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primaryLight, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  groupAddText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },

  expenseRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12 },
  expenseDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  expenseTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  expenseMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  expenseAmount: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  expenseShare: { fontFamily: fonts.semibold, fontSize: 11, marginTop: 2 },
}));
