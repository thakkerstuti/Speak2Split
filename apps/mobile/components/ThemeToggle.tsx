import { Pressable, StyleProp, ViewStyle } from "react-native";
import { Moon, Sun } from "lucide-react-native";
import { colors, setThemePreference, themed, useTheme } from "../lib/theme";
import { haptic } from "../lib/haptics";

/**
 * One-tap light/dark switch. Applies instantly everywhere (no restart).
 * `onBrand` styles it for use on top of the blue gradient headers.
 */
export function ThemeToggle({ onBrand, style }: { onBrand?: boolean; style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  const Icon = isDark ? Sun : Moon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
      hitSlop={10}
      onPress={() => {
        haptic.select();
        setThemePreference(isDark ? "light" : "dark");
      }}
      style={({ pressed }) => [styles.button, onBrand && styles.onBrand, pressed && { opacity: 0.7 }, style]}
    >
      <Icon color={onBrand ? colors.onDark : colors.textPrimary} size={19} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = themed(() => ({
  button: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  onBrand: { backgroundColor: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.3)" },
}));
