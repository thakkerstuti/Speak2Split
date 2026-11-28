import { ReactNode, useRef } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Trash2 } from "lucide-react-native";
import { colors, fonts, themed } from "../lib/theme";
import { haptic } from "../lib/haptics";

/** Swipe a row left to reveal a Delete action. Disabled rows render as plain children. */
export function SwipeRow({
  children,
  onDelete,
  enabled = true,
  label = "Delete",
}: {
  children: ReactNode;
  onDelete: () => void;
  enabled?: boolean;
  label?: string;
}) {
  const ref = useRef<Swipeable>(null);
  if (!enabled) return <>{children}</>;
  return (
    <Swipeable
      ref={ref}
      friction={2}
      rightThreshold={56}
      overshootRight={false}
      onSwipeableOpen={() => haptic.select()}
      renderRightActions={() => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => {
            ref.current?.close();
            onDelete();
          }}
          style={styles.action}
        >
          <Trash2 color={colors.onDark} size={20} />
          <Text style={styles.text}>{label}</Text>
        </Pressable>
      )}
    >
      {children}
    </Swipeable>
  );
}

const styles = themed(() => ({
  action: { width: 84, backgroundColor: colors.negative, alignItems: "center", justifyContent: "center", gap: 4 },
  text: { color: colors.onDark, fontFamily: fonts.bold, fontSize: 12 },
}));
