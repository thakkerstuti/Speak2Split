import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, ActivityIndicator, RefreshControl } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { PartyPopper, ChevronRight, MessageCircle, Mail, Trash2, Download, Mic, UserPlus, ShoppingCart, LayoutTemplate, FileText, ArrowRight, Receipt, CheckCircle2, Repeat } from "lucide-react-native";
import { groupsApi, settlementsApi, expensesApi, exportsApi, contactsApi, SuggestedSettlement } from "../../../lib/api";
import { useAuthStore } from "../../../store/auth-store";
import { useGroupRealtime } from "../../../lib/useGroupRealtime";
import { colors, spacing, radius, fonts, shadows, themed, gradients, onGradient, brand } from "../../../lib/theme";
import { formatINR, formatShortDate, firstName } from "../../../lib/format";
import { Avatar, Button, Card, CategoryIcon, Chip, EmptyState, IconButton, ScreenHeader, SectionHeader, Sheet, Skeleton } from "../../../components/ui";
import { CountUp, FadeIn, GradientCard, PressableScale } from "../../../components/motion";
import { haptic } from "../../../lib/haptics";
import { SwipeRow } from "../../../components/SwipeRow";
import { useToast } from "../../../components/Toast";
import { groupMessage, openWhatsApp } from "../../../lib/whatsapp";
import { GroupMember } from "../../../lib/api";

const WHATSAPP_GREEN = brand.whatsapp;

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
  const toast = useToast();
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [settling, setSettling] = useState<SuggestedSettlement | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [memberSheet, setMemberSheet] = useState<GroupMember | null>(null);
  const [method, setMethod] = useState("UPI");
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useGroupRealtime(groupId);

  const groupQuery = useQuery({ queryKey: ["group", groupId], queryFn: () => groupsApi.detail(groupId!), enabled: !!groupId });
  const balancesQuery = useQuery({ queryKey: ["balances", groupId], queryFn: () => settlementsApi.balances(groupId!), enabled: !!groupId });
  const expensesQuery = useQuery({ queryKey: ["expenses", groupId], queryFn: () => expensesApi.listForGroup(groupId!), enabled: !!groupId });

  const members = (groupQuery.data?.members ?? []).filter((m) => m.status === "ACTIVE");
  const myRole = members.find((m) => m.id === me?.id)?.role;
  // Your People list gives each member's saved phone/email (also for guests without the app).
  const peopleQuery = useQuery({ queryKey: ["contacts"], queryFn: contactsApi.list });
  const contactFor = (userId: string) => peopleQuery.data?.find((c) => c.targetUserId === userId);
  /** What this member owes you / you owe them, from the suggested settle-up payments. */
  const pairWith = (userId: string) => {
    const s = balancesQuery.data?.suggestedSettlements ?? [];
    const theyOweMe = s.filter((x) => x.fromUserId === userId && x.toUserId === me?.id).reduce((t, x) => t + Number(x.amount), 0);
    const iOweThem = s.filter((x) => x.fromUserId === me?.id && x.toUserId === userId).reduce((t, x) => t + Number(x.amount), 0);
    return { theyOweMe, iOweThem };
  };
  const messageOnWhatsApp = async (m: { id: string; displayName?: string }) => {
    const text = groupMessage({ toName: m.displayName, myName: me?.displayName, groupName: groupQuery.data?.name ?? "our group", ...pairWith(m.id) });
    try {
      await openWhatsApp(text, contactFor(m.id)?.phone);
    } catch {
      toast.error("Couldn't open WhatsApp", "Is WhatsApp installed on this phone?");
    }
  };
  const canDelete = (e: any) => String(e.createdById) === me?.id || myRole === "OWNER" || myRole === "ADMIN";
  /** Real name for avatars (initials), even for you — the label still says "You". */
  const avatarName = (id: string) => (id === me?.id ? me?.displayName : members.find((m) => m.id === id)?.displayName) ?? nameOf(id);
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
    onSuccess: (added: any) => {
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      setAddMemberOpen(false);
      setMemberEmail("");
      toast.success(`${added?.displayName ?? "Member"} added`, "Let them know on WhatsApp?", {
        label: "WhatsApp",
        onPress: () => added?.id && messageOnWhatsApp({ id: String(added.id), displayName: added.displayName }),
      });
    },
    onError: (err: any) => toast.error("Couldn't add member", err?.response?.data?.error ?? err?.message ?? "Please try again."),
  });

  // Records the payment and immediately marks it complete so balances update.
  const settleMutation = useMutation({
    mutationFn: async (s: SuggestedSettlement) => {
      const created = await settlementsApi.create({ groupId: groupId!, toUserId: s.toUserId, amount: s.amount, method });
      const id = created?.id ?? created?._id;
      if (id) await settlementsApi.complete(String(id));
      return created;
    },
    onSuccess: (_created, s) => {
      setSettling(null);
      refreshAll();
      toast.success("Payment recorded", `${formatINR(s.amount)} to ${firstName(s.toDisplayName)} — balances updated.`);
    },
    onError: (err: any) => toast.error("Couldn't record payment", err?.response?.data?.error ?? "Please try again."),
  });

  const restoreExpense = async (id: string) => {
    try {
      await expensesApi.restore(id);
      refreshAll();
      toast.success("Expense restored");
    } catch (err: any) {
      toast.error("Couldn't undo", err?.response?.data?.error ?? "Please try again.");
    }
  };

  const deleteMutation = useMutation({
    mutationFn: (e: any) => expensesApi.remove(String(e.id)),
    onSuccess: (_d, e: any) => {
      setDetail(null);
      refreshAll();
      toast.success("Expense deleted", `${e.title} · ${formatINR(e.amount)}`, { label: "Undo", onPress: () => restoreExpense(String(e.id)) });
    },
    onError: (err: any) => toast.error("Couldn't delete", err?.response?.data?.error ?? "Please try again."),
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
            colors={myBalance > 0.009 ? gradients.positive : myBalance < -0.009 ? gradients.negative : gradients.brand}
          >
            <Text style={styles.balanceLabel}>YOUR BALANCE IN THIS GROUP</Text>
            {balancesQuery.isLoading ? (
              <Skeleton width={140} height={34} style={{ marginTop: 8, backgroundColor: onGradient.glassStrong }} />
            ) : Math.abs(myBalance) < 0.01 ? (
              <Text style={styles.balanceAmount}>All settled</Text>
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

        {/* Group recap ("Wrapped") */}
        {(expensesQuery.data?.length ?? 0) >= 2 ? (
          <PressableScale
            style={styles.recapBanner}
            onPress={() => router.push({ pathname: "/(tabs)/groups/recap", params: { groupId } })}
            accessibilityRole="button"
            accessibilityLabel="Open the group recap"
          >
            <View style={styles.recapIcon}>
              <PartyPopper color={brand.recap} size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.recapTitle}>{groupQuery.data?.name ?? "Group"} recap</Text>
              <Text style={styles.recapSub}>Awards, totals and where the money went</Text>
            </View>
            <ChevronRight color={colors.textMuted} size={18} />
          </PressableScale>
        ) : null}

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
                  {s.toUserId === me?.id ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remind ${firstName(s.fromDisplayName)} on WhatsApp`}
                      onPress={() => messageOnWhatsApp({ id: s.fromUserId, displayName: s.fromDisplayName })}
                      style={({ pressed }) => [styles.remindChip, pressed && { opacity: 0.7 }]}
                      hitSlop={6}
                    >
                      <MessageCircle color={WHATSAPP_GREEN} size={15} strokeWidth={2.4} />
                      <Text style={styles.remindText}>Remind</Text>
                    </Pressable>
                  ) : null}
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
              <Pressable
                key={m.id}
                style={({ pressed }) => [styles.memberTile, pressed && { opacity: 0.7 }]}
                disabled={m.id === me?.id}
                onPress={() => setMemberSheet(m)}
                accessibilityRole="button"
                accessibilityLabel={`${m.displayName}: message or remind`}
              >
                <Avatar name={m.displayName} size={44} />
                <Text style={styles.memberName} numberOfLines={1}>{m.id === me?.id ? "You" : firstName(m.displayName)}</Text>
                <Text style={[styles.memberBal, { color: bal > 0.009 ? colors.positiveDark : bal < -0.009 ? colors.negativeDark : colors.textMuted }]}>
                  {Math.abs(bal) < 0.01 ? "settled" : formatINR(bal, { sign: true })}
                </Text>
                {m.isGuest ? <Text style={styles.guestTag}>no app yet</Text> : null}
              </Pressable>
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
                <SwipeRow enabled={canDelete(e)} onDelete={() => deleteMutation.mutate(e)}>
                <Pressable
                  onPress={() => setDetail(e)}
                  accessibilityRole="button"
                  accessibilityHint="Opens details. Swipe left to delete."
                  style={({ pressed }) => [styles.expenseRow, { backgroundColor: colors.card }, i < expensesQuery.data.length - 1 && styles.divider, pressed && { opacity: 0.7 }]}
                >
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
                </Pressable>
                </SwipeRow>
                </FadeIn>
              );
            })
          )}
        </Card>
      </ScrollView>

      {/* Member sheet: WhatsApp + what email they get */}
      <Sheet
        visible={!!memberSheet}
        onClose={() => setMemberSheet(null)}
        title={memberSheet?.displayName ?? ""}
        subtitle={memberSheet?.isGuest ? "Added from your People — doesn't use Speak2Split yet" : "Uses Speak2Split"}
      >
        {memberSheet
          ? (() => {
              const { theyOweMe, iOweThem } = pairWith(memberSheet.id);
              const contact = contactFor(memberSheet.id);
              const email = memberSheet.isGuest ? contact?.email : memberSheet.email;
              return (
                <View>
                  <View style={styles.memberSheetBal}>
                    <Text style={styles.sheetLabel}>BETWEEN YOU TWO</Text>
                    <Text
                      style={[
                        styles.memberSheetAmount,
                        { color: theyOweMe > 0.009 ? colors.positiveDark : iOweThem > 0.009 ? colors.negativeDark : colors.textPrimary },
                      ]}
                    >
                      {theyOweMe > 0.009
                        ? `Owes you ${formatINR(theyOweMe)}`
                        : iOweThem > 0.009
                          ? `You owe ${formatINR(iOweThem)}`
                          : "All settled"}
                    </Text>
                  </View>
                  <Button
                    label={theyOweMe > 0.009 ? "Remind on WhatsApp" : "Message on WhatsApp"}
                    icon={MessageCircle}
                    onPress={() => messageOnWhatsApp(memberSheet)}
                    style={{ marginTop: spacing.md, backgroundColor: WHATSAPP_GREEN, borderColor: WHATSAPP_GREEN }}
                  />
                  <Text style={styles.memberHint}>
                    {contact?.phone
                      ? `Opens your WhatsApp chat with ${firstName(memberSheet.displayName)} with the message written — you just tap Send.`
                      : `No phone number saved for ${firstName(memberSheet.displayName)}, so WhatsApp will ask which chat to send it to.`}
                  </Text>
                  <View style={styles.emailRow}>
                    <Mail color={colors.textMuted} size={16} />
                    <Text style={styles.emailText}>
                      {memberSheet.isGuest
                        ? email
                          ? `Gets an email at ${email} when added to a group and whenever an expense includes them.`
                          : "No email saved — add one in People to send them expense emails automatically."
                        : "Gets updates in the Speak2Split app."}
                    </Text>
                  </View>
                </View>
              );
            })()
          : null}
      </Sheet>

      {/* Expense detail sheet */}
      <Sheet
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.title ?? ""}
        subtitle={
          detail
            ? `${formatShortDate(detail.expenseDate)}${detail.source === "VOICE" ? " · added by voice" : detail.source === "RECEIPT_OCR" ? " · from a scanned bill" : ""}`
            : undefined
        }
      >
        {detail ? (
          <View>
            <Text style={styles.detailAmount}>{formatINR(detail.amount)}</Text>
            <Text style={styles.sheetLabel}>PAID BY</Text>
            {(detail.payers ?? []).map((p: any) => (
              <View key={String(p.userId)} style={styles.detailRow}>
                <Avatar name={avatarName(String(p.userId))} size={30} />
                <Text style={styles.detailName}>{nameOf(String(p.userId))}</Text>
                <Text style={styles.detailValue}>{formatINR(p.amountPaid)}</Text>
              </View>
            ))}
            <Text style={[styles.sheetLabel, { marginTop: spacing.md }]}>SPLIT BETWEEN</Text>
            {(detail.participants ?? []).map((p: any) => (
              <View key={String(p.userId)} style={styles.detailRow}>
                <Avatar name={avatarName(String(p.userId))} size={30} />
                <Text style={styles.detailName}>{nameOf(String(p.userId))}</Text>
                <Text style={styles.detailValue}>{formatINR(p.shareAmount)}</Text>
              </View>
            ))}
            {detail.notes ? <Text style={styles.detailNotes}>{detail.notes}</Text> : null}
            {canDelete(detail) ? (
              <Button
                label="Delete expense"
                variant="danger"
                icon={Trash2}
                loading={deleteMutation.isPending}
                onPress={() => deleteMutation.mutate(detail)}
                style={{ marginTop: spacing.lg }}
              />
            ) : (
              <Text style={styles.detailNotes}>Only the person who added this, or a group admin, can delete it.</Text>
            )}
          </View>
        ) : null}
      </Sheet>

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

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120 },

  balanceLabel: { fontFamily: fonts.bold, fontSize: 11, color: onGradient.muted, letterSpacing: 1 },
  balanceAmount: { fontFamily: fonts.extrabold, fontSize: 34, marginTop: 6, letterSpacing: -1, color: colors.onDark },
  balanceCaption: { fontFamily: fonts.medium, fontSize: 13, color: onGradient.muted, marginTop: 2 },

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

  recapBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    ...shadows.sm,
  },
  recapIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.purpleSoft, alignItems: "center", justifyContent: "center" },
  recapTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  recapSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  memberTile: { width: 76, alignItems: "center" },
  guestTag: { fontFamily: fonts.semibold, fontSize: 10, color: colors.textMuted, marginTop: 2 },
  remindChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  remindText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  memberSheetBal: { backgroundColor: colors.cardSecondary, borderRadius: radius.md, padding: spacing.md },
  memberSheetAmount: { fontFamily: fonts.extrabold, fontSize: 22, marginTop: 4 },
  memberHint: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, marginTop: spacing.sm, lineHeight: 19, textAlign: "center" },
  emailRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  emailText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  memberName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textPrimary, marginTop: 6 },
  memberBal: { fontFamily: fonts.bold, fontSize: 11, marginTop: 1 },

  expenseRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12 },
  expenseTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  expenseMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  expenseDiffLabel: { fontFamily: fonts.semibold, fontSize: 11 },
  expenseDiff: { fontFamily: fonts.bold, fontSize: 15 },
  expenseNeutral: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },

  detailAmount: { fontFamily: fonts.extrabold, fontSize: 34, color: colors.textPrimary, letterSpacing: -1, marginBottom: spacing.md },
  detailRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingVertical: 6 },
  detailName: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.textPrimary },
  detailValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  detailNotes: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, marginTop: spacing.md, lineHeight: 19 },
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
}));
