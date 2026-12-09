import { useState } from "react";
import { View, Text, StyleSheet, Alert, ScrollView, Pressable } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { Bell, FileDown, Users, Mic, LogOut, ChevronRight, Contact2, Mail, Shuffle, MessageCircle } from "lucide-react-native";
import { useAuthStore } from "../../store/auth-store";
import { colors, spacing, radius, fonts, setThemePreference, ThemePreference, useTheme, themed, onGradient } from "../../lib/theme";
import { Avatar, Button, Card, Chip, ListRow, ScreenHeader } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { BuddyAvatar, nextBuddyLook, useBuddySeed } from "../../components/Buddy";
import { FadeIn, GradientCard } from "../../components/motion";
import { groupsApi, contactsApi, notificationsApi } from "../../lib/api";
import { setReviewBeforeSaving, useReviewBeforeSaving } from "../../lib/voicePrefs";

const THEME_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: "system", label: "Match phone" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

const PROVIDER_LABELS: Record<string, string> = {
  EMAIL: "Email",
  GOOGLE: "Google",
  APPLE: "Apple",
};

export default function ProfileScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { preference: theme } = useTheme();
  const toast = useToast();
  const buddySeed = useBuddySeed(user?.id);
  const [buddyWave, setBuddyWave] = useState(0);
  const [testingEmail, setTestingEmail] = useState(false);
  const sendTestEmail = async () => {
    if (testingEmail) return;
    setTestingEmail(true);
    try {
      const r = await notificationsApi.testEmail();
      toast.success("Test email sent", `Check ${r.to} — also look in Spam the first time.`);
    } catch (err: any) {
      toast.error("Email isn't working yet", err?.response?.data?.error ?? "Couldn't reach the server.");
    } finally {
      setTestingEmail(false);
    }
  };
  const chooseTheme = (id: ThemePreference) => setThemePreference(id);
  const reviewVoice = useReviewBeforeSaving();
  const groupsQuery = useQuery({ queryKey: ["groups"], queryFn: groupsApi.list });
  const peopleQuery = useQuery({ queryKey: ["contacts"], queryFn: contactsApi.list });

  const confirmLogout = () =>
    Alert.alert("Log out?", "You'll need to sign in again to see your groups.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: logout },
    ]);

  const icon = (Icon: any, bg = colors.primaryLight, fg = colors.primary) => (
    <View style={[styles.rowIcon, { backgroundColor: bg }]}>
      <Icon color={fg} size={18} />
    </View>
  );
  const chevron = <ChevronRight color={colors.textMuted} size={18} />;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Profile" />
      <ScrollView contentContainerStyle={styles.body}>
        <FadeIn index={0}>
          <GradientCard style={styles.profileCard}>
            <View style={styles.avatarRing}>
              <Avatar name={user?.displayName} uri={user?.avatarUrl} size={76} />
            </View>
            <Text style={styles.name}>{user?.displayName}</Text>
            <Text style={styles.email}>{user?.email}</Text>
            {user?.authProviders?.length ? (
              <View style={styles.providerRow}>
                {user.authProviders.map((p) => (
                  <View key={p} style={styles.providerChip}>
                    <Text style={styles.providerText}>Signed in with {PROVIDER_LABELS[p] ?? p}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{groupsQuery.data?.length ?? "–"}</Text>
                <Text style={styles.statLabel}>Groups</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statValue}>{peopleQuery.data?.length ?? "–"}</Text>
                <Text style={styles.statLabel}>People</Text>
              </View>
            </View>
          </GradientCard>
        </FadeIn>

        <Card padded={false} style={styles.listCard}>
          <ListRow left={icon(Bell)} title="Notifications" subtitle="Alerts and delivery preferences" right={chevron} onPress={() => router.push("/(tabs)/notifications")} />
          <ListRow left={icon(Users)} title="Groups" subtitle="Members, balances and settle up" right={chevron} onPress={() => router.push("/(tabs)/groups")} />
          <ListRow left={icon(Contact2)} title="People" subtitle="Contacts used for name matching" right={chevron} onPress={() => router.push("/(tabs)/people")} />
          <ListRow
            left={icon(FileDown)}
            title="PDF reports"
            subtitle="Open a group and tap the download icon"
            right={chevron}
            onPress={() => router.push("/(tabs)/groups")}
          />
          <ListRow
            left={icon(Mail)}
            title={testingEmail ? "Sending test email…" : "Send me a test email"}
            subtitle="Check that email updates for People work"
            right={chevron}
            onPress={sendTestEmail}
            last
          />
        </Card>

        <Card style={[{ marginTop: spacing.md }, styles.buddyCard]}>
          <BuddyAvatar key={buddyWave} seed={buddySeed} size={84} waving={buddyWave > 0} />
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Your Buddy</Text>
            <Text style={styles.buddyText}>Made just for you. Tap Buddy on Home to ask about your money.</Text>
            <View style={styles.themeRow}>
              <Chip label="New look" icon={Shuffle} onPress={() => { nextBuddyLook(); setBuddyWave((n) => n + 1); }} />
              <Chip label="Talk to Buddy" icon={MessageCircle} onPress={() => router.push("/(tabs)/assistant")} />
            </View>
          </View>
        </Card>

        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.sectionTitle}>Appearance</Text>
          <View style={styles.themeRow}>
            {THEME_OPTIONS.map((o) => (
              <Chip key={o.id} label={o.label} selected={theme === o.id} onPress={() => chooseTheme(o.id)} />
            ))}
          </View>
        </Card>

        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.sectionTitle}>Voice expenses</Text>
          <View style={styles.themeRow}>
            <Chip label="Save straight away" selected={!reviewVoice} onPress={() => setReviewBeforeSaving(false)} />
            <Chip label="Review before saving" selected={reviewVoice} onPress={() => setReviewBeforeSaving(true)} />
          </View>
          <Text style={[styles.tipText, { marginTop: spacing.sm }]}>
            {reviewVoice
              ? "You'll see every spoken expense before it's saved."
              : "Spoken expenses save right away, with Undo. I only stop to ask when something is unclear."}
          </Text>
        </Card>

        <Card style={styles.tipCard}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            {icon(Mic, colors.primary, colors.onDark)}
            <Text style={styles.tipTitle}>Voice tips</Text>
          </View>
          <Text style={styles.tipText}>
            • Say who paid, how much, and what it was for — for as many people as you like, in one go.{"\n"}• Say the group's
            name to pick it, or let me work it out.{"\n"}• It stops listening automatically when you finish.
          </Text>
        </Card>

        <Button label="Log out" icon={LogOut} variant="danger" onPress={confirmLogout} style={{ marginTop: spacing.lg }} />
        <Pressable
          onPress={() => router.push("/(tabs)/delete-account")}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.deleteLink, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.deleteLinkText}>Delete account</Text>
        </Pressable>
        <Text style={styles.version}>Speak2Split {Constants.expoConfig?.version ?? ""}</Text>
      </ScrollView>
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  profileCard: { alignItems: "center", paddingVertical: spacing.lg },
  avatarRing: { padding: 3, borderRadius: 44, backgroundColor: onGradient.border },
  name: { fontFamily: fonts.bold, fontSize: 21, color: colors.onDark, marginTop: spacing.sm, letterSpacing: -0.3 },
  email: { fontFamily: fonts.medium, fontSize: 13, color: onGradient.soft, marginTop: 2 },
  providerRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: spacing.xs, marginTop: spacing.md },
  providerChip: { backgroundColor: onGradient.glass, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  providerText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.onDark },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.md,
    backgroundColor: onGradient.glassSubtle,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignSelf: "stretch",
  },
  stat: { flex: 1, alignItems: "center" },
  statValue: { fontFamily: fonts.extrabold, fontSize: 20, color: colors.onDark },
  statLabel: { fontFamily: fonts.semibold, fontSize: 11, color: onGradient.faint, marginTop: 1 },
  statDivider: { width: 1, height: 28, backgroundColor: onGradient.glassStrong },
  listCard: { marginTop: spacing.md, paddingHorizontal: spacing.md },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.textPrimary },
  buddyCard: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  buddyText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, marginTop: 2, lineHeight: 18 },
  themeRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm + 2 },
  tipCard: { marginTop: spacing.md, backgroundColor: colors.primaryLight, borderColor: colors.primaryMuted },
  tipTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.primaryDeep },
  tipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.primaryDeep, lineHeight: 21, marginTop: spacing.sm },
  deleteLink: { alignSelf: "center", marginTop: spacing.lg, paddingVertical: 6 },
  deleteLinkText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.negative },
  version: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, textAlign: "center", marginTop: spacing.md },
}));
