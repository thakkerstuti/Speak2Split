import { type ComponentRef, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, Pressable, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Mic, Send, Square, Volume2, VolumeX, MessageCircle, Flame } from "lucide-react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { assistantApi, AssistantMessage } from "../../lib/api";
import { useAuthStore } from "../../store/auth-store";
import { colors, fonts, radius, spacing, themed, brand } from "../../lib/theme";
import { firstName } from "../../lib/format";
import { haptic } from "../../lib/haptics";
import { speak, stopSpeaking } from "../../lib/speech";
import { useVoiceCapture } from "../../lib/useVoiceCapture";
import { BuddyAvatar, useBuddySeed } from "../../components/Buddy";

type Mode = "help" | "roast";
interface Msg extends AssistantMessage {
  id: number;
  suggestions?: string[];
  mode?: Mode;
}

const STARTERS = ["Who owes me?", "What did I spend this month?", "How do I add a member?"];

export default function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const seed = useBuddySeed(user?.id);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const idRef = useRef(1);
  const [mode, setMode] = useState<Mode>("help");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [messages, setMessages] = useState<Msg[]>(() => [
    {
      id: 0,
      role: "assistant",
      text: `Hi ${firstName(user?.displayName)}, I'm Buddy. Ask me who owes you, where your money went, or how to do something in the app. Switch to Roast mode for a lighter take on your spending.`,
      suggestions: [...STARTERS, "Roast my spending"],
    },
  ]);

  // Stop talking when leaving the screen.
  useFocusEffect(useCallback(() => () => stopSpeaking(), []));

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages.length, busy]);

  const send = async (raw: string, forceMode?: Mode) => {
    const text = raw.trim();
    if (!text || busy) return;
    const useMode: Mode = forceMode ?? (/roast/i.test(text) ? "roast" : mode);
    if (useMode !== mode) setMode(useMode);
    stopSpeaking();
    setInput("");
    haptic.tap();
    const history: AssistantMessage[] = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages((m) => [...m, { id: idRef.current++, role: "user", text, mode: useMode }]);
    setBusy(true);
    try {
      const r = await assistantApi.chat({ message: text, mode: useMode, history });
      setMessages((m) => [...m, { id: idRef.current++, role: "assistant", text: r.reply, suggestions: r.suggestions, mode: useMode }]);
      if (voiceOn) speak(r.reply, { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) });
    } catch (err: any) {
      const msg =
        err?.response?.status === 404
          ? "I'm not switched on yet — the server needs the latest update. Try again after it's deployed."
          : err?.response?.data?.error ?? "I couldn't reach the server. Check your connection and try again.";
      setMessages((m) => [...m, { id: idRef.current++, role: "assistant", text: msg }]);
    } finally {
      setBusy(false);
    }
  };

  const capture = useVoiceCapture({ onTranscript: (t) => void send(t) });
  const listening = capture.state === "listening";
  const transcribing = capture.state === "transcribing";

  const lastBuddy = [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} hitSlop={12} style={styles.iconBtn} accessibilityLabel="Go back">
          <ArrowLeft color={colors.textPrimary} size={20} />
        </Pressable>
        <BuddyAvatar seed={seed} size={54} talking={speaking || busy} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Buddy</Text>
          <Text style={styles.subtitle}>{busy ? "Thinking…" : speaking ? "Talking…" : mode === "roast" ? "Roast mode" : "Your money helper"}</Text>
        </View>
        <Pressable
          onPress={() => {
            if (voiceOn) stopSpeaking();
            setVoiceOn((v) => !v);
            haptic.select();
          }}
          hitSlop={10}
          style={styles.iconBtn}
          accessibilityLabel={voiceOn ? "Mute Buddy's voice" : "Let Buddy speak replies"}
        >
          {voiceOn ? <Volume2 color={colors.textPrimary} size={19} /> : <VolumeX color={colors.textMuted} size={19} />}
        </Pressable>
      </View>

      {/* Mode switch */}
      <View style={styles.modeRow}>
        {(["help", "roast"] as Mode[]).map((m) => (
          <Pressable
            key={m}
            onPress={() => {
              haptic.select();
              setMode(m);
            }}
            style={[styles.modeBtn, mode === m && (m === "roast" ? styles.modeRoast : styles.modeOn)]}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === m }}
          >
            {m === "help" ? (
              <MessageCircle size={15} strokeWidth={2.4} color={mode === m ? colors.onDark : colors.textSecondary} />
            ) : (
              <Flame size={15} strokeWidth={2.4} color={mode === m ? colors.onDark : colors.textSecondary} />
            )}
            <Text style={[styles.modeText, mode === m && styles.modeTextOn]}>{m === "help" ? "Help" : "Roast me"}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <Text style={styles.privacy}>Buddy reads your balances to answer. Questions go to an AI service with first names and amounts only — never phone numbers or emails.</Text>
        {messages.map((m) => (
          <Animated.View key={m.id} entering={FadeInDown.duration(260)} style={[styles.row, m.role === "user" ? styles.rowUser : styles.rowBuddy]}>
            <View style={[styles.bubble, m.role === "user" ? (m.mode === "roast" ? styles.bubbleRoast : styles.bubbleUser) : styles.bubbleBuddy]}>
              <Text style={[styles.bubbleText, m.role === "user" && styles.bubbleTextUser]}>{m.text}</Text>
            </View>
          </Animated.View>
        ))}
        {busy ? (
          <View style={[styles.row, styles.rowBuddy]}>
            <View style={[styles.bubble, styles.bubbleBuddy, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.bubbleText}>{mode === "roast" ? "Sharpening my roast…" : "Checking your numbers…"}</Text>
            </View>
          </View>
        ) : null}
        {!busy && lastBuddy?.suggestions?.length ? (
          <View style={styles.suggestions}>
            {lastBuddy.suggestions.map((s) => (
              <Pressable key={s} onPress={() => send(s)} style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}>
                <Text style={styles.chipText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {/* Input */}
      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.xs }]}>
        {listening || transcribing ? (
          <View style={styles.listening}>
            <View style={[styles.levelDot, { transform: [{ scale: 1 + capture.level * 0.8 }] }]} />
            <Text style={styles.listeningText}>{listening ? "Listening… tap ■ when done" : "Writing it down…"}</Text>
          </View>
        ) : (
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={mode === "roast" ? "Ask for a roast…" : "Ask Buddy anything…"}
            placeholderTextColor={colors.textMuted}
            returnKeyType="send"
            onSubmitEditing={() => send(input)}
            maxLength={500}
            editable={!busy}
          />
        )}
        {input.trim() && !listening ? (
          <Pressable onPress={() => send(input)} style={styles.sendBtn} accessibilityLabel="Send" disabled={busy}>
            <Send color={colors.onDark} size={18} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              haptic.press();
              if (listening) capture.stop();
              else if (!transcribing && !busy) {
                stopSpeaking();
                void capture.start();
              }
            }}
            style={[styles.sendBtn, listening && { backgroundColor: colors.negative }]}
            accessibilityLabel={listening ? "Stop listening" : "Speak to Buddy"}
          >
            {listening ? <Square color={colors.onDark} size={16} fill={colors.onDark} /> : <Mic color={colors.onDark} size={19} />}
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = themed(() => ({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm + 2, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: colors.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  modeRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  modeBtn: { flex: 1, flexDirection: "row", justifyContent: "center", gap: 6, paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center" },
  modeOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  modeRoast: { backgroundColor: brand.roast, borderColor: brand.roast },
  modeText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary },
  modeTextOn: { color: colors.onDark },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
  privacy: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted, textAlign: "center", lineHeight: 16, marginVertical: spacing.sm },
  row: { flexDirection: "row" },
  rowUser: { justifyContent: "flex-end" },
  rowBuddy: { justifyContent: "flex-start" },
  bubble: { maxWidth: "84%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  bubbleRoast: { backgroundColor: brand.roast, borderBottomRightRadius: 6 },
  bubbleBuddy: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 6 },
  bubbleText: { fontFamily: fonts.medium, fontSize: 15, color: colors.textPrimary, lineHeight: 21 },
  bubbleTextUser: { color: colors.onDark },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primaryMuted },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  inputBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSubtle, backgroundColor: colors.bg },
  input: { flex: 1, backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 12, fontFamily: fonts.medium, fontSize: 15, color: colors.textPrimary },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  listening: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 12 },
  levelDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.negative },
  listeningText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary },
}));
