import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Height of the on-screen keyboard on Android (0 when hidden, always 0 on iOS).
 *
 * Android now draws apps edge-to-edge, so the window no longer shrinks when the
 * keyboard opens (`softwareKeyboardLayoutMode: "resize"` has no effect). Pad
 * the content by this height instead so inputs and buttons stay visible.
 */
export function useKeyboardInset(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}
