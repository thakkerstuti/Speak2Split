import { type ComponentRef, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Image, ActivityIndicator, Alert } from "react-native";
import { Link } from "expo-router";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { authApi } from "../../lib/api";
import { useAuthStore } from "../../store/auth-store";
import { useGoogleAuth } from "../../lib/googleAuth";
import { signInWithApple, isAppleAuthAvailable } from "../../lib/appleAuth";
import { LinearGradient } from "expo-linear-gradient";
import { colors, spacing, radius, typography, fonts, themed, gradients, onGradient, brand } from "../../lib/theme";
import { FadeIn } from "../../components/motion";
import { Field } from "../../components/Field";
import { Button } from "../../components/ui";
import { haptic } from "../../lib/haptics";
import { ThemeToggle } from "../../components/ThemeToggle";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});
type FormValues = z.infer<typeof schema>;

export default function LoginScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [socialLoading, setSocialLoading] = useState<"google" | "apple" | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    isAppleAuthAvailable().then(setAppleAvailable);
  }, []);

  const handleGoogleIdToken = async (idToken: string) => {
    setSocialLoading("google");
    setServerError(null);
    try {
      const { token, user } = await authApi.google(idToken);
      await setSession(token, user);
    } catch (err: any) {
      setServerError(err?.response?.data?.error ?? "Google sign-in failed. Please try again.");
    } finally {
      setSocialLoading(null);
    }
  };

  const google = useGoogleAuth(handleGoogleIdToken);

  const onPressGoogle = async () => {
    try {
      await google.promptAsync();
    } catch (e: any) {
      console.warn("Google sign-in error:", e?.message || e);
    }
  };


  const onPressApple = async () => {
    setSocialLoading("apple");
    setServerError(null);
    try {
      const result = await signInWithApple();
      if (result.status === "cancelled") return;
      if (result.status === "error") {
        setServerError(result.message);
        return;
      }
      const { token, user } = await authApi.apple(result.identityToken, result.fullName);
      await setSession(token, user);
    } catch (err: any) {
      setServerError(err?.response?.data?.error ?? "Apple sign-in failed. Please try again.");
    } finally {
      setSocialLoading(null);
    }
  };

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setSubmitting(true);
    try {
      let res;
      try {
        res = await authApi.login(values);
      } catch (firstErr: any) {
        if (
          !firstErr?.response ||
          firstErr?.response?.status === 502 ||
          firstErr?.response?.status === 503 ||
          firstErr?.code === "ECONNABORTED"
        ) {
          setServerError("Server is waking up. Retrying connection…");
          await new Promise((r) => setTimeout(r, 2500));
          res = await authApi.login(values);
        } else {
          throw firstErr;
        }
      }
      await setSession(res.token, res.user);
    } catch (err: any) {
      if (err?.response?.status === 502 || err?.response?.status === 503) {
        setServerError("Backend service is waking up or connecting to database. Please tap Sign In again in a few seconds.");
      } else {
        setServerError(err?.response?.data?.error ?? "Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.backdrop} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FadeIn index={0} style={styles.header}>
          <Image source={require("../../assets/icon.png")} style={styles.logo} accessibilityLabel="Speak2Split logo" />
          <Text style={styles.wordmark}>Speak2Split</Text>
          <Text style={styles.tagline}>Say it. Split it. Settle it.</Text>
        </FadeIn>

        <FadeIn index={1} style={styles.formCard}>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Field
                label="EMAIL"
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Field
                ref={passwordRef}
                label="PASSWORD"
                placeholder="Your password"
                password
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={() => void handleSubmit(onSubmit)()}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.password?.message}
              />
            )}
          />

          {serverError ? (
            <View style={styles.serverBox}>
              {submitting ? <ActivityIndicator size="small" color={colors.primary} /> : null}
              <Text style={[styles.serverError, submitting && { color: colors.textSecondary }]}>{serverError}</Text>
            </View>
          ) : null}

          <Button
            label="Sign in"
            loading={submitting}
            onPress={() => {
              haptic.tap();
              handleSubmit(onSubmit, () => haptic.error())();
            }}
            style={{ marginTop: spacing.xl }}
          />

          <Link href="/(auth)/register" asChild>
            <Pressable style={styles.linkRow}>
              <Text style={styles.linkText}>New here? Create an account</Text>
            </Pressable>
          </Link>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable
            style={({ pressed }) => [styles.socialButton, pressed && { opacity: 0.85 }]}
            onPress={onPressGoogle}
            disabled={socialLoading !== null}
          >
            {socialLoading === "google" ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.socialButtonText}>Continue with Google</Text>
            )}
          </Pressable>

          {appleAvailable && (
            <Pressable
              style={({ pressed }) => [styles.socialButton, styles.appleButton, pressed && { opacity: 0.85 }]}
              onPress={onPressApple}
              disabled={socialLoading !== null}
            >
              {socialLoading === "apple" ? (
                <ActivityIndicator color={colors.onDark} />
              ) : (
                <Text style={styles.appleButtonText}>Continue with Apple</Text>
              )}
            </Pressable>
          )}
        </FadeIn>
      </ScrollView>
      <ThemeToggle onBrand style={styles.themeToggle} />
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  themeToggle: { position: "absolute", top: 48, right: spacing.lg, zIndex: 10, elevation: 10 },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, height: 330, borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: 72, paddingBottom: spacing.xl, justifyContent: "center" },
  header: { marginBottom: spacing.lg, alignItems: "center" },
  logo: { width: 72, height: 72, borderRadius: 22, marginBottom: spacing.sm, borderWidth: 2, borderColor: onGradient.border },
  wordmark: { ...typography.display, fontSize: 32, color: colors.onDark, letterSpacing: -0.8 },
  tagline: { ...typography.bodyRegular, color: onGradient.soft, marginTop: 4 },
  formCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: brand.ink,
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  label: { ...typography.label, color: colors.textMuted },
  input: {
    marginTop: spacing.xs + 2,
    backgroundColor: colors.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    color: colors.textPrimary,
    fontSize: 15,
    fontFamily: fonts.medium,
  },
  error: { color: colors.negative, marginTop: spacing.xs, fontSize: 13, fontFamily: fonts.medium },
  serverBox: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.md },
  serverError: { color: colors.negative, fontSize: 14, textAlign: "center", fontFamily: fonts.medium, flexShrink: 1 },
  button: {
    marginTop: spacing.xl,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 16,
    alignItems: "center",
  },
  buttonText: { color: colors.onDark, fontSize: 16, fontFamily: fonts.bold },
  linkRow: { marginTop: spacing.lg, alignItems: "center" },
  linkText: { color: colors.primary, fontSize: 14, fontFamily: fonts.semibold },
  divider: { flexDirection: "row", alignItems: "center", marginTop: spacing.xl, gap: spacing.sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.textMuted, fontSize: 12, fontFamily: fonts.semibold, letterSpacing: 1 },
  socialButton: {
    marginTop: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    alignItems: "center",
  },
  socialButtonText: { color: colors.textPrimary, fontSize: 15, fontFamily: fonts.bold },
  appleButton: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  appleButtonText: { color: colors.onDark, fontSize: 15, fontFamily: fonts.bold },
}));
