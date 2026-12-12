import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";

/**
 * RoadAid-styled replacement for `Alert.alert`: a bottom sheet in the app's own colours instead of the
 * phone's system dialog, which looks different on every Android skin. Same call shape as `Alert.alert`.
 * `<DialogHost />` must be mounted once at the app root.
 */
export type DialogButton = { text: string; style?: "default" | "cancel" | "destructive"; onPress?: () => void };
type DialogRequest = { title: string; message?: string; buttons: DialogButton[] };

const BOTTOM_INSET = Math.max(initialWindowMetrics?.insets.bottom ?? 0, Platform.OS === "ios" ? 34 : 16);
let present: ((request: DialogRequest) => void) | null = null;
const pending: DialogRequest[] = [];

export function showDialog(title: string, message?: string, buttons?: DialogButton[]) {
  const request = { title, message, buttons: buttons?.length ? buttons : [{ text: "OK" }] };
  if (present) present(request);
  else pending.push(request);
}

export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const current = queue[0];
  const rise = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const mine = (request: DialogRequest) => setQueue((items) => [...items, request]);
    present = mine;
    const early = pending.splice(0);
    if (early.length) setQueue((items) => [...items, ...early]);
    // Android rebuilds the screen (e.g. after a font-size change) and the old host can unmount after the
    // new one mounted: only clear the hook if it is still ours, or every later dialog is silently queued.
    return () => { if (present === mine) present = null; };
  }, []);

  useEffect(() => {
    if (!current) return;
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [current, rise]);

  function close(button?: DialogButton) {
    setQueue((items) => items.slice(1));
    button?.onPress?.();
  }

  if (!current) return null;
  const cancel = current.buttons.find((button) => button.style === "cancel");
  // Actions first, cancel last: the main choice sits nearest the thumb's reach above the cancel button.
  const ordered = [...current.buttons.filter((button) => button.style !== "cancel"), ...(cancel ? [cancel] : [])];

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(cancel)}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={() => close(cancel)} />
        <Animated.View
          accessibilityViewIsModal
          style={[s.sheet, { transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [48, 0] }) }] }]}
        >
          <View style={s.handle} />
          <Text accessibilityRole="header" style={s.title}>{current.title}</Text>
          {current.message ? <Text style={s.message}>{current.message}</Text> : null}
          <View style={s.actions}>
            {ordered.map((button) => {
              const variant = button.style === "cancel" ? "cancel" : button.style === "destructive" ? "destructive" : "primary";
              return (
                <Pressable
                  key={button.text}
                  accessibilityRole="button"
                  onPress={() => close(button)}
                  style={({ pressed }) => [s.button, s[variant], pressed && s.pressed]}
                >
                  <Text style={[s.buttonText, variant === "destructive" && s.destructiveText]}>{button.text}</Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(25, 29, 35, 0.55)" },
  sheet: {
    backgroundColor: "#F9FAF8",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16 + BOTTOM_INSET,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 16,
  },
  handle: { width: 42, height: 5, borderRadius: 3, backgroundColor: "#C8CCC6", alignSelf: "center", marginBottom: 18 },
  title: { color: "#191D23", fontSize: 22, lineHeight: 27, fontWeight: "900", letterSpacing: -0.5 },
  message: { color: "#59636F", fontSize: 15, lineHeight: 22, marginTop: 8 },
  actions: { gap: 10, marginTop: 22 },
  button: { minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  primary: { backgroundColor: "#F4AE3E" },
  destructive: { backgroundColor: "#B3261E" },
  cancel: { backgroundColor: "#E8EBE6" },
  pressed: { opacity: 0.85 },
  buttonText: { color: "#191D23", fontWeight: "900", fontSize: 15 },
  destructiveText: { color: "#FFFFFF" },
});
