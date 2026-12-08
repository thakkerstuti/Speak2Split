import { type ComponentRef, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Image, ActivityIndicator } from "react-native";
import { Link } from "expo-router";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { authApi } from "../../lib/api";
import { useAuthStore } from "../../store/auth-store";
import { LinearGradient } from "expo-linear-gradient";
import { colors, spacing, radius, typography, fonts, themed, gradients, onGradient } from "../../lib/theme";
import { FadeIn } from "../../components/motion";
import { Field } from "../../components/Field";
import { Button } from "../../components/ui";
import { haptic } from "../../lib/haptics";
import { ThemeToggle } from "../../components/ThemeToggle";

const schema = z.object({
  displayName: z.string().min(1, "Enter your name"),
  email: z.string().email("Enter a valid email"),
  password: z.string().min(8, "At least 8 characters"),
});
type FormValues = z.infer<typeof schema>;

export default function RegisterScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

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
        res = await authApi.register(values);
      } catch (firstErr: any) {
        if (
          !firstErr?.response ||
          firstErr?.response?.status === 502 ||
          firstErr?.response?.status === 503 ||
          firstErr?.code === "ECONNABORTED"
        ) {
          setServerError("Server is waking up. Retrying connection…");
          await new Promise((r) => setTimeout(r, 2500));
          try {
            res = await authApi.register(values);
          } catch (retryErr: any) {
            if (retryErr?.response?.status === 409) {
              res = await authApi.login({ email: values.email, password: values.password });
            } else {
              throw retryErr;
            }
          }
        } else {
          throw firstErr;
        }
      }
      await setSession(res.token, res.user);
    } catch (err: any) {
      if (err?.response?.status === 502 || err?.response?.status === 503) {
        setServerError("Backend database is unreachable or waking up. Please try again in a few seconds.");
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
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.subtitle}>Takes about 20 seconds to get started.</Text>
        </FadeIn>

        <FadeIn index={1} style={styles.formCard}>
          <Controller
            control={control}
            name="displayName"
            render={({ field: { onChange, onBlur, value } }) => (
              <Field
                label="FULL NAME"
                placeholder="Arafat Sharma"
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => emailRef.current?.focus()}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.displayName?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Field
                ref={emailRef}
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
                placeholder="At least 8 characters"
                password
                autoCapitalize="none"
                autoComplete="password-new"
                textContentType="newPassword"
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
            label="Create account"
            loading={submitting}
            onPress={() => {
              haptic.tap();
              handleSubmit(onSubmit, () => haptic.error())();
            }}
            style={{ marginTop: spacing.xl }}
          />

          <Link href="/(auth)/login" asChild>
            <Pressable style={styles.linkRow}>
              <Text style={styles.linkText}>Already have an account? Sign in</Text>
            </Pressable>
          </Link>
        </FadeIn>
      </ScrollView>
      <ThemeToggle onBrand style={styles.themeToggle} />
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  themeToggle: { position: "absolute", top: 48, right: spacing.lg, zIndex: 10, elevation: 10 },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, height: 300, borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: 64, paddingBottom: spacing.xl, justifyContent: "center" },
  header: { marginBottom: spacing.lg, alignItems: "center" },
  logo: { width: 60, height: 60, borderRadius: 18, marginBottom: spacing.sm, borderWidth: 2, borderColor: onGradient.border },
  title: { ...typography.title, fontSize: 22, color: colors.onDark },
  subtitle: { ...typography.bodyRegular, color: onGradient.soft, marginTop: 2 },
  formCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.textPrimary,
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  label: { ...typography.label, color: colors.textMuted },
  input: {
    marginTop: spacing.xs + 2,
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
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
  linkText: { color: colors.textSecondary, fontSize: 14, fontFamily: fonts.semibold },
}));
