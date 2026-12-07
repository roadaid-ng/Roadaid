import { Platform } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";

/** RoadAid brand and surface colours shared by the customer and provider screens. */
export const colors = {
  ink: "#191D23",
  amber: "#F4AE3E",
  amberDeep: "#D38A1C",
  brown: "#83520F",
  brownDark: "#70460D",
  surface: "#F9FAF8",
  page: "#F6F7F5",
  mapBackground: "#E9ECE8",
  chip: "#ECEFEA",
  cream: "#FFF0CC",
  white: "#FFFFFF",
  slate: "#59636F",
  muted: "#6B7280",
  green: "#218A52",
} as const;

// Android draws behind a transparent navigation bar whose height differs by device (3-button vs
// gesture). Pad sheets by the real inset so their last actions are never hidden behind it.
export const BOTTOM_INSET = Math.max(initialWindowMetrics?.insets.bottom ?? 0, Platform.OS === "ios" ? 34 : 16);
