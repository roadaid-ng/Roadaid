import type { ConfigContext, ExpoConfig } from "expo/config";
import { withInfoPlist } from "expo/config-plugins";
import appJson from "./app.json" with { type: "json" };

const androidMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY?.trim();
const iosMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY?.trim();

function requireNativeMapKeys() {
  if (process.env.EAS_BUILD !== "true") return;
  const missing = [
    !androidMapsKey && "EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY",
    !iosMapsKey && "EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY",
  ].filter(Boolean);

  if (missing.length) {
    throw new Error(`Missing native Google Maps build variables: ${missing.join(", ")}`);
  }
}

/** A store build pointed at the emulator fallback or a plain-http server would be rejected as broken. */
function requireProductionApi() {
  if (process.env.EAS_BUILD !== "true" || process.env.EAS_BUILD_PROFILE === "development") return;
  const api = process.env.EXPO_PUBLIC_API_URL?.trim() ?? "";
  if (!/^https:\/\/[^/]+/.test(api)) throw new Error("EXPO_PUBLIC_API_URL must be an https API address for preview and production builds (set it in the EAS environment of the build profile)");
}

/**
 * expo-task-manager adds the "fetch" background mode, which RoadAid never uses (only location while a
 * provider is online). Apple rejects background modes an app does not use (guideline 2.5.4).
 */
function withOnlyLocationInBackground(config: ExpoConfig): ExpoConfig {
  return withInfoPlist(config, (next) => {
    next.modResults.UIBackgroundModes = ["location"];
    return next;
  });
}

export default ({ config }: ConfigContext): ExpoConfig => {
  requireNativeMapKeys();
  requireProductionApi();
  const base = appJson.expo as ExpoConfig;

  return withOnlyLocationInBackground({
    ...config,
    ...base,
    // Google Maps on both platforms: routes and addresses come from Google, whose terms do not allow them on
    // another map. Never set ios.config.googleMapsApiKey: Expo then asks for the "react-native-google-maps"
    // pod, which react-native-maps no longer has, and the iPhone build fails.
    plugins: [
      ...(base.plugins ?? []),
      ["react-native-maps", { iosGoogleMapsApiKey: iosMapsKey, androidGoogleMapsApiKey: androidMapsKey }],
    ],
    android: {
      ...base.android,
      ...(androidMapsKey
        ? { config: { googleMaps: { apiKey: androidMapsKey } } }
        : {}),
    },
  });
};
