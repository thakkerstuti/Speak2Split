import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { useKeyboardInset } from "../lib/useKeyboardInset";

/**
 * Keeps its content above the keyboard. Use it as the root of a Modal: a Modal
 * is its own window, so the app-wide keyboard padding does not reach it.
 */
export function KeyboardInsetView({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const inset = useKeyboardInset();
  if (Platform.OS === "ios") {
    return (
      <KeyboardAvoidingView behavior="padding" style={style}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return <View style={[style, { paddingBottom: inset }]}>{children}</View>;
}
