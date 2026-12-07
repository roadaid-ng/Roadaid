import { Platform } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";

/** RoadAid brand and surface colours shared by the customer and provider screens. */
export const colors = {
  ink: "#191D23",
  amber: "#F4AE3E",
  amberDeep: "#D38A1C",
  // Accent text and small labels now use ink: amber is kept for the main action and highlights only.
  brown: "#191D23",
  brownDark: "#191D23",
  surface: "#F9FAF8",
  page: "#F6F7F5",
  mapBackground: "#E9ECE8",
  chip: "#EEF0EC",
  cream: "#FFF4DF",
  white: "#FFFFFF",
  slate: "#5B616B",
  muted: "#5B616B",
  green: "#1F7A4D",
  line: "#E3E5E1",
  border: "#C9CDD2",
  danger: "#A3261C",
  inkSoft: "#242932",
} as const;

// Android draws behind a transparent navigation bar whose height differs by device (3-button vs
// gesture). Pad sheets by the real inset so their last actions are never hidden behind it.
export const BOTTOM_INSET = Math.max(initialWindowMetrics?.insets.bottom ?? 0, Platform.OS === "ios" ? 34 : 16);
