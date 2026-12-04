import { useState } from "react";
import { View, Text, ScrollView, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { AlertTriangle, CheckCircle2, Trash2, Users } from "lucide-react-native";
import { accountApi } from "../../lib/api";
import { useAuthStore } from "../../store/auth-store";
import { usePrefsStore } from "../../store/prefs-store";
import { colors, fonts, radius, spacing, themed } from "../../lib/theme";
import { formatINR } from "../../lib/format";
import { Button, Card, ScreenHeader, SectionHeader, Skeleton } from "../../components/ui";
import { useToast } from "../../components/Toast";

const ERASED = [
  "Your name, email, phone number and password",
  "Your Google sign-in link",
  "Your People list, notifications and settings",
  "Documents you uploaded and your templates",
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const toast = useToast();
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const summary = useQuery({ queryKey: ["deletion-summary"], queryFn: accountApi.deletionSummary });
  const s = summary.data;
  const confirmed = typed.trim() === "DELETE";

  const onDelete = async () => {
    if (!confirmed || deleting) return;
    setDeleting(true);
    try {
      await accountApi.deleteAccount();
      // Device-only data tied to the account.
      await SecureStore.deleteItemAsync("speak2split_last_group_id").catch(() => {});
      usePrefsStore.setState({ lastGroupId: null });
      logout();
      toast.success("Your account has been deleted", "Thanks for using Speak2Split.");
    } catch (err: any) {
      toast.error("Couldn't delete your account", err?.response?.data?.error ?? "Please check your connection and try again.");
      setDeleting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="Delete account" large={false} onBack={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.lead}>This permanently deletes your Speak2Split account. It can't be undone.</Text>

        <SectionHeader title="What gets deleted" />
        <Card style={{ gap: spacing.sm + 2 }}>
          {ERASED.map((line) => (
            <View key={line} style={styles.row}>
              <Trash2 color={colors.negative} size={16} strokeWidth={2.2} />
              <Text style={styles.rowText}>{line}</Text>
            </View>
          ))}
          {summary.isLoading ? (
            <Skeleton height={18} />
          ) : s?.soloGroups.length ? (
            <View style={styles.row}>
              <Trash2 color={colors.negative} size={16} strokeWidth={2.2} />
              <Text style={styles.rowText}>
                {s.soloGroups.length === 1 ? "The group" : "The groups"} {s.soloGroups.map((g) => `"${g.name}"`).join(", ")}, where nobody else has an account
              </Text>
            </View>
          ) : null}
        </Card>

        <SectionHeader title="What stays" />
        <Card style={{ gap: spacing.sm + 2 }}>
          <View style={styles.row}>
            <Users color={colors.textSecondary} size={16} strokeWidth={2.2} />
            <Text style={styles.rowText}>
              In groups you share with others, expense and payment amounts stay so their balances remain correct. You'll appear as "Deleted user", with none of your
              details.
            </Text>
          </View>
          {s?.sharedGroups.length ? <Text style={styles.muted}>Shared groups: {s.sharedGroups.map((g) => g.name).join(", ")}</Text> : null}
        </Card>

        {s && (s.youOwe > 0.009 || s.youAreOwed > 0.009) ? (
          <View style={styles.warning}>
            <AlertTriangle color={colors.warningText} size={18} />
            <Text style={styles.warningText}>
              {s.youOwe > 0.009 ? `You still owe ${formatINR(s.youOwe)}` : ""}
              {s.youOwe > 0.009 && s.youAreOwed > 0.009 ? " and " : ""}
              {s.youAreOwed > 0.009 ? `${s.youOwe > 0.009 ? "you're" : "You're"} owed ${formatINR(s.youAreOwed)}` : ""} in shared groups. Consider settling up first so
              nobody is left out of pocket.
            </Text>
          </View>
        ) : s ? (
          <View style={styles.ok}>
            <CheckCircle2 color={colors.positiveDark} size={18} />
            <Text style={styles.okText}>You're all settled up.</Text>
          </View>
        ) : null}

        <Text style={styles.label}>TYPE DELETE TO CONFIRM</Text>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          placeholder="DELETE"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          style={styles.input}
          accessibilityLabel="Type DELETE to confirm"
        />
        <Button
          label="Delete my account"
          icon={Trash2}
          variant="danger"
          disabled={!confirmed}
          loading={deleting}
          onPress={onDelete}
          style={{ marginTop: spacing.md }}
        />
        <Text style={styles.footnote}>We'll email you a confirmation before your email address is removed.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  lead: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary, lineHeight: 22 },
  row: { flexDirection: "row", gap: spacing.sm + 2, alignItems: "flex-start" },
  rowText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.textPrimary, lineHeight: 20 },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  warning: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "flex-start",
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningWash,
  },
  warningText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.warningTextStrong, lineHeight: 19 },
  ok: { flexDirection: "row", gap: spacing.sm, alignItems: "center", marginTop: spacing.lg },
  okText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.positiveDark },
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.textMuted, marginTop: spacing.xl },
  input: {
    marginTop: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radius.sm + 2,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontFamily: fonts.bold,
    fontSize: 16,
    letterSpacing: 2,
    color: colors.textPrimary,
  },
  footnote: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, textAlign: "center", marginTop: spacing.md, lineHeight: 17 },
}));
