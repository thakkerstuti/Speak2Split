import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator, RefreshControl } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Download, Mic, UserPlus, ShoppingCart, LayoutTemplate, FileText, ArrowRight, Receipt, CheckCircle2, Repeat } from "lucide-react-native";
import { groupsApi, settlementsApi, expensesApi, exportsApi, contactsApi, SuggestedSettlement } from "../../../lib/api";
import { useAuthStore } from "../../../store/auth-store";
import { useGroupRealtime } from "../../../lib/useGroupRealtime";
import { colors, spacing, radius, fonts, shadows } from "../../../lib/theme";
import { formatINR, formatShortDate, firstName } from "../../../lib/format";
import { Avatar, Button, Card, CategoryIcon, Chip, EmptyState, IconButton, ScreenHeader, SectionHeader, Sheet, Skeleton } from "../../../components/ui";
import { CountUp, FadeIn, GradientCard, PressableScale } from "../../../components/motion";
import { haptic } from "../../../lib/haptics";

const METHODS = [
  { id: "UPI", label: "UPI" },
  { id: "CASH", label: "Cash" },
  { id: "BANK_TRANSFER", label: "Bank" },
  { id: "OTHER", label: "Other" },
];

export default function GroupDetailScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [settling, setSettling] = useState<SuggestedSettlement | null>(null);
  const [method, setMethod] = useState("UPI");
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useGroupRealtime(groupId);

  const groupQuery = useQuery({ queryKey: ["group", groupId], queryFn: () => groupsApi.detail(groupId!), enabled: !!groupId });
  const balancesQuery = useQuery({ queryKey: ["balances", groupId], queryFn: () => settlementsApi.balances(groupId!), enabled: !!groupId });
  const expensesQuery = useQuery({ queryKey: ["expenses", groupId], queryFn: () => expensesApi.listForGroup(groupId!), enabled: !!groupId });

  const members = (groupQuery.data?.members ?? []).filter((m) => m.status === "ACTIVE");
  const nameOf = (id: string) => (id === me?.id ? "You" : members.find((m) => m.id === id)?.displayName ?? "Someone");
  const myBalance = balancesQuery.data?.balances.find((b) => b.userId === me?.id)?.netBalance ?? 0;

  const refreshAll = () => {
    for (const key of [["balances", groupId], ["expenses", groupId], ["group", groupId]]) queryClient.invalidateQueries({ queryKey: key });
    for (const key of ["all-balances", "groups-balances-list"]) queryClient.invalidateQueries({ queryKey: [key] });
  };

  const addMemberMutation = useMutation({
    mutationFn: async () => {
      const input = memberEmail.trim();
      if (input.includes("@")) return groupsApi.addMember(groupId!, input);
      // A name: match one of your People. Those without an account join as guests.
      // Names alone can clash, so ambiguous matches ask for more detail.
      const needle = input.toLowerCase();
      const memberIds = new Set(members.map((m) => m.id));
      const people = await contactsApi.list();
      const exact = people.filter((c) => c.displayName.toLowerCase() === needle || c.firstName?.toLowerCase() === needle);
      const matches = exact.length ? exact : people.filter((c) => c.displayName.toLowerCase().includes(needle));
      if (matches.length === 1) {
        const c = matches[0];
        if (c.targetUserId && memberIds.has(c.targetUserId)) throw new Error(`${c.displayName} is already in this group.`);
        return groupsApi.addMemberByContact(groupId!, c.id);
      }
      if (matches.length > 1) {
        throw new Error(`More than one person matches "${input}" (${matches.map((c) => c.displayName).join(", ")}). Type the full name or their email.`);
      }
      throw new Error(`"${input}" isn't in your People yet. Add them on the People screen (name + phone), then add them here.`);
    },
    onSuccess: () => {
      haptic.success();
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      setAddMemberOpen(false);
      setMemberEmail("");
    },
    onError: (err: any) => Alert.alert("Couldn't add member", err?.response?.data?.error ?? err?.message ?? "Please try again."),
  });

  // Records the payment and immediately marks it complete so balances update.
  const settleMutation = useMutation({
    mutationFn: async (s: SuggestedSettlement) => {
      const created = await settlementsApi.create({ groupId: groupId!, toUserId: s.toUserId, amount: s.amount, method });
      const id = created?.id ?? created?._id;
      if (id) await settlementsApi.complete(String(id));
      return created;
    },
    onSuccess: () => {
      haptic.success();
      setSettling(null);
      refreshAll();
    },
    onError: (err: any) => Alert.alert("Couldn't record payment", err?.response?.data?.error ?? "Please try again."),
  });

  const exportPdf = async () => {
    if (!groupId || !token) return;
    setExporting(true);
    try {
      const safeName = (groupQuery.data?.name ?? "group").replace(/[^a-z0-9-_ ]/gi, "").trim() || "group";
      const fileUri = `${FileSystem.documentDirectory}${safeName}_report.pdf`;
      const result = await FileSystem.downloadAsync(exportsApi.groupPdfUrl(groupId), fileUri, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (result.status !== 200) throw new Error(`Server returned ${result.status}`);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { mimeType: "application/pdf", dialogTitle: "Speak2Split report" });
      } else {
        Alert.alert("Downloaded", `Saved to ${result.uri}`);
      }
    } catch (err: any) {
      Alert.alert("Export failed", String(err?.message ?? err));
    } finally {
      setExporting(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([groupQuery.refetch(), balancesQuery.refetch(), expensesQuery.refetch()]);
    setRefreshing(false);
  };

  const speak = () =>
    router.push({ pathname: "/(tabs)/add-expense", params: { mode: "voice", groupId: groupId!, autostart: String(Date.now()) } });

  const suggestions = balancesQuery.data?.suggestedSettlements ?? [];

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={groupQuery.data?.name ?? " "}
        subtitle={groupQuery.data ? `${members.length} ${members.length === 1 ? "member" : "members"}` : undefined}
        large={false}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/groups"))}
        right={exporting ? <ActivityIndicator color={colors.primary} /> : <IconButton icon={Download} label="Export PDF report" onPress={exportPdf} />}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Balance */}
        <FadeIn index={0}>
          <GradientCard
            colors={myBalance > 0.009 ? ["#10B981", "#047857"] : myBalance < -0.009 ? ["#F87171", "#B91C1C"] : ["#2563EB", "#1E1B4B"]}
          >
            <Text style={styles.balanceLabel}>YOUR BALANCE IN THIS GROUP</Text>
            {balancesQuery.isLoading ? (
              <Skeleton width={140} height={34} style={{ marginTop: 8, backgroundColor: "rgba(255,255,255,0.2)" }} />
            ) : Math.abs(myBalance) < 0.01 ? (
              <Text style={styles.balanceAmount}>All settled ✨</Text>
            ) : (
              <CountUp value={Math.abs(myBalance)} format={(n) => formatINR(n)} style={styles.balanceAmount} />
            )}
            {Math.abs(myBalance) >= 0.01 ? (
              <Text style={styles.balanceCaption}>{myBalance > 0 ? "you are owed in total" : "you owe in total"}</Text>
            ) : (
              <Text style={styles.balanceCaption}>Nobody owes you and you owe nobody</Text>
            )}
          </GradientCard>
        </FadeIn>

        <View style={styles.actionsRow}>
          <Button label="Add by voice" icon={Mic} onPress={speak} full={false} style={{ flex: 1 }} />
          <Button label="Member" icon={UserPlus} variant="secondary" onPress={() => setAddMemberOpen(true)} full={false} style={{ paddingHorizontal: spacing.md }} />
        </View>

        <View style={styles.toolsRow}>
          {[
            { icon: Repeat, label: "Recurring", path: "/(tabs)/groups/recurring", tint: colors.primary, bg: colors.primaryLight },
            { icon: ShoppingCart, label: "Shopping", path: "/(tabs)/groups/shopping-list", tint: colors.positiveDark, bg: colors.positiveSoft },
            { icon: LayoutTemplate, label: "Templates", path: "/(tabs)/groups/templates", tint: colors.purple, bg: colors.purpleSoft },
            { icon: FileText, label: "Docs", path: "/(tabs)/groups/documents", tint: colors.orange, bg: colors.orangeSoft },
          ].map((t) => (
            <PressableScale
              key={t.label}
              style={styles.toolTile}
              onPress={() => router.push({ pathname: t.path as any, params: { groupId } })}
              accessibilityRole="button"
              accessibilityLabel={t.label}
            >
              <View style={[styles.toolIcon, { backgroundColor: t.bg }]}>
                <t.icon color={t.tint} size={18} strokeWidth={2.4} />
              </View>
              <Text style={styles.toolLabel}>{t.label}</Text>
            </PressableScale>
          ))}
        </View>

        {/* Settle up */}
        <SectionHeader title="Settle up" />
        <Card padded={false} style={{ paddingHorizontal: spacing.md }}>
          {balancesQuery.isLoading ? (
            <View style={{ paddingVertical: spacing.md, gap: spacing.sm }}>
              <Skeleton height={36} />
              <Skeleton height={36} />
            </View>
          ) : suggestions.length === 0 ? (
            <View style={styles.settledRow}>
              <CheckCircle2 color={colors.positive} size={20} />
              <Text style={styles.settledText}>Everyone's settled up</Text>
            </View>
          ) : (
            suggestions.map((s, i) => {
              const mine = s.fromUserId === me?.id;
              return (
                <View key={`${s.fromUserId}-${s.toUserId}`} style={[styles.settleRow, i < suggestions.length - 1 && styles.divider]}>
                  <Avatar name={s.fromDisplayName} size={30} />
                  <ArrowRight color={colors.textMuted} size={14} />
                  <Avatar name={s.toDisplayName} size={30} />
                  <View style={{ flex: 1, marginLeft: 4 }}>
                    <Text style={styles.settleText} numberOfLines={1}>
                      {mine ? "You" : firstName(s.fromDisplayName)} → {s.toUserId === me?.id ? "you" : firstName(s.toDisplayName)}
                    </Text>
                    <Text style={styles.settleAmount}>{formatINR(s.amount)}</Text>
                  </View>
                  {mine ? <Button label="Settle" size="md" full={false} onPress={() => setSettling(s)} /> : null}
                </View>
              );
            })
          )}
        </Card>

        {/* Members */}
        <SectionHeader title="Members" actionLabel="Add" onAction={() => setAddMemberOpen(true)} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md }}>
          {members.map((m) => {
            const bal = balancesQuery.data?.balances.find((b) => b.userId === m.id)?.netBalance ?? 0;
            return (
              <View key={m.id} style={styles.memberTile}>
                <Avatar name={m.displayName} size={44} />
                <Text style={styles.memberName} numberOfLines={1}>{m.id === me?.id ? "You" : firstName(m.displayName)}</Text>
                <Text style={[styles.memberBal, { color: bal > 0.009 ? colors.positiveDark : bal < -0.009 ? colors.negativeDark : colors.textMuted }]}>
                  {Math.abs(bal) < 0.01 ? "settled" : formatINR(bal, { sign: true })}
                </Text>
              </View>
            );
          })}
        </ScrollView>

        {/* Expenses */}
        <SectionHeader title="Expenses" />
        <Card padded={false} style={{ paddingHorizontal: spacing.md }}>
          {expensesQuery.isLoading ? (
            <View style={{ paddingVertical: spacing.md, gap: spacing.sm }}>
              <Skeleton height={42} />
              <Skeleton height={42} />
              <Skeleton height={42} />
            </View>
          ) : !expensesQuery.data?.length ? (
            <EmptyState icon={Receipt} title="No expenses yet" body="Tap “Add by voice” and say what you spent." />
          ) : (
            expensesQuery.data.map((e: any, i: number) => {
              const myShare = Number(e.participants?.find((p: any) => String(p.userId) === me?.id)?.shareAmount ?? 0);
              const myPaid = Number(e.payers?.find((p: any) => String(p.userId) === me?.id)?.amountPaid ?? 0);
              const diff = myPaid - myShare;
              const payerName = e.payers?.length > 1 ? `${e.payers.length} people` : nameOf(String(e.payers?.[0]?.userId));
              return (
                <FadeIn key={e.id} index={i} step={40}>
                <View style={[styles.expenseRow, i < expensesQuery.data.length - 1 && styles.divider]}>
                  <CategoryIcon category={e.category} size={42} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.expenseTitle} numberOfLines={1}>{e.title}</Text>
                    <Text style={styles.expenseMeta} numberOfLines={1}>
                      {payerName} paid {formatINR(e.amount)} · {formatShortDate(e.expenseDate)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    {Math.abs(diff) < 0.01 ? (
                      <Text style={styles.expenseNeutral}>{myShare > 0 ? "even" : "not involved"}</Text>
                    ) : (
                      <>
                        <Text style={[styles.expenseDiffLabel, { color: diff > 0 ? colors.positiveDark : colors.negativeDark }]}>
                          {diff > 0 ? "you lent" : "you borrowed"}
                        </Text>
                        <Text style={[styles.expenseDiff, { color: diff > 0 ? colors.positiveDark : colors.negativeDark }]}>{formatINR(Math.abs(diff))}</Text>
                      </>
                    )}
                  </View>
                </View>
                </FadeIn>
              );
            })
          )}
        </Card>
      </ScrollView>

      {/* Settle sheet */}
      <Sheet
        visible={!!settling}
        onClose={() => setSettling(null)}
        title={settling ? `Pay ${firstName(settling.toDisplayName)} ${formatINR(settling.amount)}` : ""}
        subtitle="Record this once you've actually paid. It will update everyone's balance."
      >
        <Text style={styles.sheetLabel}>HOW DID YOU PAY?</Text>
        <View style={styles.methodRow}>
          {METHODS.map((m) => (
            <Chip key={m.id} label={m.label} selected={method === m.id} onPress={() => setMethod(m.id)} />
          ))}
        </View>
        <Button
          label="Mark as paid"
          icon={CheckCircle2}
          onPress={() => settling && settleMutation.mutate(settling)}
          loading={settleMutation.isPending}
          style={{ marginTop: spacing.lg }}
        />
      </Sheet>

      {/* Add member sheet */}
      <Sheet
        visible={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Add a member"
        subtitle="Type a name from your People, or the email they use for Speak2Split."
      >
        <TextInput
          style={styles.input}
          placeholder="Avni or friend@example.com"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          value={memberEmail}
          onChangeText={setMemberEmail}
          onSubmitEditing={() => memberEmail.trim() && addMemberMutation.mutate()}
        />
        <Button
          label="Add to group"
          onPress={() => addMemberMutation.mutate()}
          loading={addMemberMutation.isPending}
          disabled={!memberEmail.trim()}
          style={{ marginTop: spacing.lg }}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120 },

  balanceLabel: { fontFamily: fonts.bold, fontSize: 11, color: "rgba(255,255,255,0.8)", letterSpacing: 1 },
  balanceAmount: { fontFamily: fonts.extrabold, fontSize: 34, marginTop: 6, letterSpacing: -1, color: colors.onDark },
  balanceCaption: { fontFamily: fonts.medium, fontSize: 13, color: "rgba(255,255,255,0.85)", marginTop: 2 },

  actionsRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  toolsRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  toolTile: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    ...shadows.sm,
  },
  toolIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  toolLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textPrimary },

  settledRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md },
  settledText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textSecondary },
  settleRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12 },
  settleText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textPrimary },
  settleAmount: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary, marginTop: 1 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },

  memberTile: { width: 76, alignItems: "center" },
  memberName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textPrimary, marginTop: 6 },
  memberBal: { fontFamily: fonts.bold, fontSize: 11, marginTop: 1 },

  expenseRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12 },
  expenseTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  expenseMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  expenseDiffLabel: { fontFamily: fonts.semibold, fontSize: 11 },
  expenseDiff: { fontFamily: fonts.bold, fontSize: 15 },
  expenseNeutral: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },

  sheetLabel: { fontFamily: fonts.bold, fontSize: 11, color: colors.textMuted, letterSpacing: 0.8 },
  methodRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  input: {
    backgroundColor: colors.cardTinted,
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textPrimary,
  },
});
