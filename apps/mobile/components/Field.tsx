import { type ComponentRef, forwardRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { colors, fonts, spacing, typography, themed } from "../lib/theme";

type FieldProps = TextInputProps & {
  label: string;
  error?: string;
  /** Adds a show/hide toggle and secure entry. */
  password?: boolean;
};

/** Labelled input with a focus ring, inline error and (optionally) a show/hide password toggle. */
export const Field = forwardRef<ComponentRef<typeof TextInput>, FieldProps>(function Field(
  { label, error, password, style, onFocus, onBlur, ...rest },
  ref
) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, focused && styles.boxFocused, !!error && styles.boxError]}>
        <TextInput
          ref={ref}
          {...rest}
          secureTextEntry={password ? hidden : rest.secureTextEntry}
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
          accessibilityLabel={label}
        />
        {password ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={10}
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            style={styles.eye}
          >
            {hidden ? <Eye color={colors.textMuted} size={20} /> : <EyeOff color={colors.textMuted} size={20} />}
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
});

const styles = themed(() => ({
  label: { ...typography.label, color: colors.textMuted },
  box: {
    marginTop: spacing.xs + 2,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bg,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
  },
  boxFocused: { borderColor: colors.primary, backgroundColor: colors.card },
  boxError: { borderColor: colors.negative },
  input: { flex: 1, paddingHorizontal: spacing.md, paddingVertical: 14, color: colors.textPrimary, fontSize: 15, fontFamily: fonts.medium },
  eye: { paddingHorizontal: spacing.md },
  error: { color: colors.negative, marginTop: spacing.xs, fontSize: 13, fontFamily: fonts.medium },
}));
