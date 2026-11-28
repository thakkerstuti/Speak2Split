import { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, Alert, RefreshControl, Pressable } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Plus, Repeat, Pause, Play, Trash2, CalendarClock, Check } from "lucide-react-native";
import { recurringApi, groupsApi, RecurringExpense, RecurringFrequency } from "../../../lib/api";
import { useAuthStore } from "../../../store/auth-store";
import { colors, spacing, radius, fonts, themed } from "../../../lib/theme";
import { CATEGORIES, formatINR, firstName } from "../../../lib/format";
import { haptic } from "../../../lib/haptics";
import { Avatar, Button, Card, CategoryIcon, Chip, EmptyState, IconButton, ScreenHeader, Sheet, Skeleton } from "../../../components/ui";
import { FadeIn } from "../../../components/motion";

const FREQUENCIES: { id: RecurringFrequency; label: string; every: string }[] = [
  { id: "WEEKLY", label: "Weekly", every: "every week" },
  { id: "BIWEEKLY", label: "Every 2 weeks", every: "every 2 weeks" },
  { id: "MONTHLY", label: "Monthly", every: "every month" },
  { id: "YEARLY", label: "Yearly", every: "every year" },
  { id: "DAILY", label: "Daily", every: "every day" },
];

type StartChoice = "today" | "tomorrow" | "nextMonth";
const START_CHOICES: { id: StartChoice; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "nextMonth", label: "1st of next month" },
];

function startDateFor(choice: StartChoice): Date {
  const now = new Date();
  if (choice === "today") return now;
  if (choice === "tomorrow") return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0);
  return new Date(now.getFullYear(), now.getMonth() + 1, 1, 9, 0, 0);
}

const everyLabel = (f: string) => FREQUENCIES.find((x) => x.id === f)?.every ?? f.toLowerCase();

function nextLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.round((new Date(d.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return "Due today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return `In ${days} days`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function RecurringScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Form state
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("rent");
  const [frequency, setFrequency] = useState<RecurringFrequency>("MONTHLY");
  const [start, setStart] = useState<StartChoice>("nextMonth");
  const [payerId, setPayerId] = useState<string | null>(null);
  const [participantIds, setParticipantIds] = useState<string[] | null>(null);

  const groupQuery = useQuery({ queryKey: ["group", groupId], queryFn: () => groupsApi.detail(groupId!), enabled: !!groupId });
  const listQuery = useQuery({ queryKey: ["recurring", groupId], queryFn: () => recurringApi.list(groupId!), enabled: !!groupId });

  const members = useMemo(() => (groupQuery.data?.members ?? []).filter((m) => m.status === "ACTIVE"), [groupQuery.data]);
  const nameOf = (id: string) => (id === me?.id ? "You" : firstName(members.find((m) => m.id === id)?.displayName));
  const effectivePayer = payerId ?? me?.id ?? members[0]?.id ?? "";
  const effectiveParticipants = participantIds ?? members.map((m) => m.id);
  const amountNum = Number(amount.replace(/,/g, ""));
  const canSave = title.trim().length > 0 && Number.isFinite(amountNum) && amountNum > 0 && effectiveParticipants.length > 0 && !!effectivePayer;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["recurring", groupId] });
  const errorText = (err: any) => err?.response?.data?.error ?? err?.message ?? "Please try again.";

  const resetForm = () => {
    setTitle("");
    setAmount("");
    setCategory("rent");
    setFrequency("MONTHLY");
    setStart("nextMonth");
    setPayerId(null);
    setParticipantIds(null);
  };

  const createMutation = useMutation({
    mutationFn: () =>
      recurringApi.create({
        groupId: groupId!,
        title: title.trim(),
        amount: Math.round(amountNum * 100) / 100,
        category,
        splitMethod: "EQUAL",
        payers: [{ userId: effectivePayer, amountPaid: Math.round(amountNum * 100) / 100 }],
        participants: effectiveParticipants.map((userId) => ({ userId })),
        frequency,
        startDate: startDateFor(start).toISOString(),
      }),
    onSuccess: () => {
      haptic.success();
      invalidate();
      setOpen(false);
      resetForm();
    },
    onError: (err) => {
      haptic.error();
      Alert.alert("Couldn't save", errorText(err));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (r: RecurringExpense) => (r.isActive ? recurringApi.pause(r.id) : recurringApi.resume(r.id)),
    onSuccess: () => invalidate(),
    onError: (err) => Alert.alert("Couldn't update", errorText(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => recurringApi.delete(id),
    onSuccess: () => invalidate(),
    onError: (err) => Alert.alert("Couldn't delete", errorText(err)),
  });

  const confirmDelete = (r: RecurringExpense) => {
    haptic.warning();
    Alert.alert("Delete recurring expense?", `"${r.title}" will stop repeating. Expenses it already added stay in the group.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(r.id) },
    ]);
  };

  const toggleParticipant = (id: string) => {
    const current = effectiveParticipants;
    setParticipantIds(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([listQuery.refetch(), groupQuery.refetch()]);
    setRefreshing(false);
  };

  const items = listQuery.data ?? [];
  const active = items.filter((r) => r.isActive);
  const monthlyTotal = active.reduce((sum, r) => {
    const perMonth: Record<string, number> = { DAILY: 30, WEEKLY: 52 / 12, BIWEEKLY: 26 / 12, MONTHLY: 1, YEARLY: 1 / 12 };
    return sum + Number(r.amount) * (perMonth[r.frequency] ?? 1);
  }, 0);
  const perPerson = effectiveParticipants.length ? amountNum / effectiveParticipants.length : 0;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Recurring"
        subtitle={groupQuery.data?.name}
        large={false}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(`/(tabs)/groups/${groupId}`))}
        right={<IconButton icon={Plus} label="New recurring expense" onPress={() => setOpen(true)} />}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {active.length > 0 ? (
          <FadeIn index={0}>
            <View style={styles.summary}>
              <View style={styles.summaryIcon}>
                <Repeat color={colors.primary} size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryLabel}>About {formatINR(Math.round(monthlyTotal))} a month</Text>
                <Text style={styles.summarySub}>
                  {active.length} active {active.length === 1 ? "bill" : "bills"} · added automatically on the day
                </Text>
              </View>
            </View>
          </FadeIn>
        ) : null}

        {listQuery.isLoading ? (
          <View style={{ gap: spacing.md }}>
            <Skeleton height={92} radius={20} />
            <Skeleton height={92} radius={20} />
          </View>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon={CalendarClock}
              title="No recurring bills yet"
              body="Rent, WiFi, maid, Netflix — set them once and Speak2Split adds them on schedule."
              actionLabel="Add recurring expense"
              onAction={() => setOpen(true)}
            />
          </Card>
        ) : (
          items.map((r, i) => {
            const payer = r.payerConfig?.[0]?.userId ? nameOf(String(r.payerConfig[0].userId)) : "Someone";
            const people = r.participantConfig?.length ?? 0;
            return (
              <FadeIn key={r.id} index={i + 1}>
                <Card style={[styles.item, !r.isActive && { opacity: 0.7 }]}>
                  <View style={styles.itemTop}>
                    <CategoryIcon category={r.category} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {r.title}
                      </Text>
                      <Text style={styles.itemMeta} numberOfLines={1}>
                        {formatINR(r.amount)} {everyLabel(r.frequency)} · {payer} {payer === "You" ? "pay" : "pays"} · {people}{" "}
                        {people === 1 ? "person" : "people"}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.itemBottom}>
                    <View style={[styles.statusPill, { backgroundColor: r.isActive ? colors.positiveSoft : colors.warningSoft }]}>
                      <View style={[styles.statusDot, { backgroundColor: r.isActive ? colors.positive : colors.warning }]} />
                      <Text style={[styles.statusText, { color: r.isActive ? colors.positiveDark : colors.warningText }]}>
                        {r.isActive ? `Next: ${nextLabel(r.nextOccurrence)}` : "Paused"}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }} />
                    <Pressable
                      onPress={() => {
                        haptic.tap();
                        toggleMutation.mutate(r);
                      }}
                      disabled={toggleMutation.isPending}
                      style={({ pressed }) => [styles.smallBtn, pressed && { opacity: 0.6 }]}
                      accessibilityLabel={r.isActive ? `Pause ${r.title}` : `Resume ${r.title}`}
                    >
                      {r.isActive ? <Pause color={colors.textPrimary} size={15} /> : <Play color={colors.primary} size={15} />}
                      <Text style={[styles.smallBtnText, !r.isActive && { color: colors.primary }]}>{r.isActive ? "Pause" : "Resume"}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDelete(r)}
                      style={({ pressed }) => [styles.smallBtn, styles.smallBtnDanger, pressed && { opacity: 0.6 }]}
                      accessibilityLabel={`Delete ${r.title}`}
                    >
                      <Trash2 color={colors.negative} size={15} />
                    </Pressable>
                  </View>
                </Card>
              </FadeIn>
            );
          })
        )}
      </ScrollView>

      <Sheet visible={open} onClose={() => setOpen(false)} title="New recurring expense" subtitle="Split equally and added automatically.">
        <ScrollView style={{ maxHeight: 520 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.label}>WHAT IS IT?</Text>
          <TextInput
            style={styles.input}
            placeholder="Rent, WiFi, Netflix…"
            placeholderTextColor={colors.textMuted}
            value={title}
            onChangeText={setTitle}
          />

          <Text style={styles.label}>AMOUNT</Text>
          <View style={styles.amountRow}>
            <Text style={styles.rupee}>₹</Text>
            <TextInput
              style={[styles.input, styles.amountInput]}
              placeholder="0"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          {perPerson > 0 && effectiveParticipants.length > 1 ? (
            <Text style={styles.hint}>
              {formatINR(Math.round(perPerson * 100) / 100)} each for {effectiveParticipants.length} people
            </Text>
          ) : null}

          <Text style={styles.label}>CATEGORY</Text>
          <View style={styles.wrap}>
            {CATEGORIES.map((c) => (
              <Chip key={c.id} label={c.label} icon={c.icon} selected={category === c.id} onPress={() => setCategory(c.id)} />
            ))}
          </View>

          <Text style={styles.label}>HOW OFTEN?</Text>
          <View style={styles.wrap}>
            {FREQUENCIES.map((f) => (
              <Chip key={f.id} label={f.label} selected={frequency === f.id} onPress={() => setFrequency(f.id)} />
            ))}
          </View>

          <Text style={styles.label}>STARTS</Text>
          <View style={styles.wrap}>
            {START_CHOICES.map((s) => (
              <Chip key={s.id} label={s.label} selected={start === s.id} onPress={() => setStart(s.id)} />
            ))}
          </View>

          <Text style={styles.label}>PAID BY</Text>
          <View style={styles.wrap}>
            {members.map((m) => (
              <Chip
                key={m.id}
                label={m.id === me?.id ? "You" : firstName(m.displayName)}
                left={<Avatar name={m.displayName} size={20} />}
                selected={effectivePayer === m.id}
                onPress={() => setPayerId(m.id)}
              />
            ))}
          </View>

          <Text style={styles.label}>SPLIT BETWEEN</Text>
          <View style={styles.wrap}>
            {members.map((m) => {
              const on = effectiveParticipants.includes(m.id);
              return (
                <Chip
                  key={m.id}
                  label={m.id === me?.id ? "You" : firstName(m.displayName)}
                  icon={on ? Check : undefined}
                  selected={on}
                  onPress={() => toggleParticipant(m.id)}
                />
              );
            })}
          </View>

          <Button
            label="Save recurring expense"
            icon={Repeat}
            onPress={() => createMutation.mutate()}
            loading={createMutation.isPending}
            disabled={!canSave}
            style={{ marginTop: spacing.lg, marginBottom: spacing.sm }}
          />
        </ScrollView>
      </Sheet>
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120, gap: spacing.md },

  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primaryMuted,
    padding: spacing.md,
  },
  summaryIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  summaryLabel: { fontFamily: fonts.bold, fontSize: 16, color: colors.primaryDeep },
  summarySub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },

  item: { gap: spacing.md },
  itemTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  itemTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
  itemMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  itemBottom: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: fonts.bold, fontSize: 12 },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: colors.card,
  },
  smallBtnDanger: { borderColor: colors.coralMuted, backgroundColor: colors.negativeSoft, paddingHorizontal: 10 },
  smallBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textPrimary },

  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.textMuted, letterSpacing: 0.8, marginTop: spacing.md, marginBottom: spacing.sm },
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
  amountRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  rupee: { fontFamily: fonts.extrabold, fontSize: 24, color: colors.textPrimary },
  amountInput: { flex: 1, fontFamily: fonts.bold, fontSize: 20 },
  hint: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
}));
