import { type ComponentRef, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, PartyPopper, Share2 } from "lucide-react-native";
import { contactsApi, GroupRecap, recapApi } from "../../../lib/api";
import { useAuthStore } from "../../../store/auth-store";
import { brand, colors, fonts, gradients, onGradient, radius, spacing, themed } from "../../../lib/theme";
import { categoryMeta, firstName, formatINR } from "../../../lib/format";
import { awardStyle } from "../../../lib/awards";
import { openWhatsApp } from "../../../lib/whatsapp";
import { Button, Card, EmptyState, ScreenHeader, SectionHeader, Sheet, Skeleton } from "../../../components/ui";
import { CountUp, FadeIn, GradientCard, GrowBar } from "../../../components/motion";
import { BuddyAvatar, useBuddySeed } from "../../../components/Buddy";
import { TripRecapCard, shareRecap } from "../../../components/RecapCard";
import { useToast } from "../../../components/Toast";

function dateRange(from: string | null, to: string | null, days: number) {
  if (!from || !to) return "";
  const f = new Date(from);
  const t = new Date(to);
  const fmt = (d: Date, withYear = false) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
  const range = f.toDateString() === t.toDateString() ? fmt(f, true) : `${fmt(f)} – ${fmt(t, true)}`;
  return `${range} · ${days} ${days === 1 ? "day" : "days"}`;
}

/** The WhatsApp text for one member: their awards, share and what's still open. */
function memberMessage(recap: GroupRecap, member: GroupRecap["members"][number], myName?: string | null): string {
  const mine = recap.awards.filter((a) => a.userId === member.userId);
  const awards = mine.length ? ` You got ${mine.map((a) => `"${a.title}" (${a.detail})`).join(" and ")}.` : "";
  const balance =
    member.netBalance < -1
      ? ` ${formatINR(-member.netBalance)} is still to be settled.`
      : member.netBalance > 1
        ? ` You're owed ${formatINR(member.netBalance)}.`
        : "";
  return (
    `Hi ${firstName(member.displayName)}, here's our ${recap.group.name} recap from Speak2Split: ` +
    `${formatINR(recap.totalSpent)} spent across ${recap.expenseCount} expenses.${awards} ` +
    `Your share came to ${formatINR(member.share)}.${balance} — ${firstName(myName)}`
  );
}

export default function GroupRecapScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useAuthStore((s) => s.user);
  const mySeed = useBuddySeed(me?.id);
  const toast = useToast();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharing, setSharing] = useState(false);

  const q = useQuery({ queryKey: ["recap", groupId], queryFn: () => recapApi.forGroup(groupId!), enabled: !!groupId });
  const peopleQuery = useQuery({ queryKey: ["contacts"], queryFn: contactsApi.list });
  const phoneOf = (userId: string) => peopleQuery.data?.find((c) => c.targetUserId === userId)?.phone;
  const recap = q.data;
  // Your Buddy uses your chosen look; everyone else's is generated from their id.
  const seedFor = (userId: string) => (userId === me?.id ? mySeed : `${userId}:0`);
  const nameFor = (userId: string, name: string) => (userId === me?.id ? "You" : name);
  const dates = recap ? dateRange(recap.from, recap.to, recap.days) : "";

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={recap ? `${recap.group.name} recap` : "Recap"}
        subtitle={dates || undefined}
        large={false}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/groups"))}
      />
      <ScrollView contentContainerStyle={styles.body}>
        {q.isLoading ? (
          <View style={{ gap: spacing.md }}>
            <Skeleton height={180} radius={24} />
            <Skeleton height={80} radius={18} />
            <Skeleton height={80} radius={18} />
          </View>
        ) : q.isError || !recap ? (
          <EmptyState
            icon={PartyPopper}
            title="Couldn't load the recap"
            body={
              (q.error as any)?.response?.status === 404
                ? "Recaps need the latest server update. Try again after it's deployed."
                : "Check your connection and try again."
            }
            actionLabel="Try again"
            onAction={() => q.refetch()}
          />
        ) : recap.expenseCount === 0 ? (
          <EmptyState icon={PartyPopper} title="Nothing to recap yet" body="Add a few expenses to this group and the awards will appear here." />
        ) : (
          <>
            <FadeIn index={0}>
              <GradientCard colors={gradients.recap}>
                <Text style={styles.heroKicker}>GROUP RECAP</Text>
                <CountUp value={recap.totalSpent} format={(n) => formatINR(n)} style={styles.heroAmount} />
                <Text style={styles.heroCaption}>
                  spent together · {recap.expenseCount} expenses · {recap.memberCount} {recap.memberCount === 1 ? "person" : "people"}
                </Text>
                {recap.categories[0] ? (
                  <View style={styles.heroPill}>
                    <Text style={styles.heroPillText}>
                      {categoryMeta(recap.categories[0].category).label} was {recap.categories[0].pct}% of it
                    </Text>
                  </View>
                ) : null}
              </GradientCard>
            </FadeIn>

            {recap.awards.length ? (
              <>
                <SectionHeader title="Awards" />
                <View style={{ gap: spacing.sm + 2 }}>
                  {recap.awards.map((a, i) => {
                    const award = awardStyle(a.key);
                    return (
                    <FadeIn key={a.key} index={i + 1} step={90}>
                      <Card style={styles.awardCard}>
                        <BuddyAvatar seed={seedFor(a.userId)} size={58} waving />
                        <View style={{ flex: 1 }}>
                          <View style={styles.awardTitleRow}>
                            <award.icon color={award.color} size={16} strokeWidth={2.4} />
                            <Text style={styles.awardTitle}>{a.title}</Text>
                          </View>
                          <Text style={styles.awardName}>{nameFor(a.userId, a.displayName)}</Text>
                          <Text style={styles.awardDetail}>{a.detail}</Text>
                        </View>
                      </Card>
                    </FadeIn>
                    );
                  })}
                </View>
              </>
            ) : null}

            <SectionHeader title="Where it went" />
            <Card style={{ gap: spacing.md }}>
              {recap.categories.slice(0, 5).map((c, i) => {
                const meta = categoryMeta(c.category);
                return (
                  <View key={c.category}>
                    <View style={styles.catRow}>
                      <Text style={styles.catLabel}>{meta.label}</Text>
                      <Text style={styles.catValue}>
                        {formatINR(c.amount)} · {c.pct}%
                      </Text>
                    </View>
                    <GrowBar fraction={c.pct / 100} color={meta.color} delay={i * 80} />
                  </View>
                );
              })}
              {recap.biggestExpense ? (
                <Text style={styles.biggest}>
                  Biggest single bill: <Text style={{ fontFamily: fonts.bold }}>{recap.biggestExpense.title}</Text>, {formatINR(recap.biggestExpense.amount)} (paid by{" "}
                  {recap.biggestExpense.paidBy})
                </Text>
              ) : null}
            </Card>

            <SectionHeader title="Everyone" />
            <Card padded={false} style={{ paddingHorizontal: spacing.md }}>
              {recap.members.map((m, i) => (
                <View key={m.userId} style={[styles.memberRow, i < recap.members.length - 1 && styles.divider]}>
                  <BuddyAvatar seed={seedFor(m.userId)} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>
                      {nameFor(m.userId, m.displayName)}
                      {m.isGuest ? <Text style={styles.guest}>  · no app yet</Text> : null}
                    </Text>
                    <Text style={styles.memberMeta}>
                      paid {formatINR(m.paid)} · {m.userId === me?.id ? "your" : "their"} share {formatINR(m.share)}
                    </Text>
                  </View>
                  {m.userId !== me?.id ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Send ${m.displayName} their recap on WhatsApp`}
                      hitSlop={8}
                      style={({ pressed }) => [styles.waButton, pressed && { opacity: 0.7 }]}
                      onPress={async () => {
                        try {
                          await openWhatsApp(memberMessage(recap, m, me?.displayName), phoneOf(m.userId));
                        } catch {
                          toast.error("Couldn't open WhatsApp", "Is WhatsApp installed on this phone?");
                        }
                      }}
                    >
                      <MessageCircle color={brand.whatsapp} size={18} strokeWidth={2.4} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </Card>

            <Button label="Share the recap" icon={Share2} onPress={() => setShareOpen(true)} style={{ marginTop: spacing.lg }} />
          </>
        )}
      </ScrollView>

      {recap ? (
        <Sheet visible={shareOpen} onClose={() => setShareOpen(false)} title="Share with the group" subtitle="Drop it in the group's WhatsApp for a laugh.">
          <TripRecapCard ref={cardRef} recap={recap} seedFor={seedFor} dateLabel={dates} />
          <Button
            label="Share card"
            icon={Share2}
            loading={sharing}
            style={{ marginTop: spacing.lg }}
            onPress={async () => {
              setSharing(true);
              try {
                await shareRecap(cardRef.current);
              } catch (err: any) {
                toast.error("Couldn't share the card", String(err?.message ?? err));
              } finally {
                setSharing(false);
              }
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  heroKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.3, color: onGradient.violetFaint },
  heroAmount: { fontFamily: fonts.extrabold, fontSize: 40, color: onGradient.text, marginTop: 8, letterSpacing: -1.2 },
  heroCaption: { fontFamily: fonts.medium, fontSize: 13, color: onGradient.violetSoft, marginTop: 2 },
  heroPill: { alignSelf: "flex-start", marginTop: spacing.md, backgroundColor: onGradient.glass, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  heroPillText: { fontFamily: fonts.bold, fontSize: 12, color: onGradient.text },
  awardCard: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  awardTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  waButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  awardTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: colors.textPrimary },
  awardName: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, marginTop: 2 },
  awardDetail: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 1 },
  catRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  catLabel: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textPrimary },
  catValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary },
  biggest: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  memberName: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  guest: { fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted },
  memberMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 2 },
}));
