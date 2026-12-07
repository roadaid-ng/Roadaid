import { StyleSheet, View } from "react-native";
import { MapPin } from "lucide-react-native";

/** The customer's pickup point on every RoadAid map: an amber badge with a map pin, centred on the spot. */
export function PickupPin({ size = 44 }: { size?: number }) {
  return (
    <View style={[styles.badge, { width: size, height: size, borderRadius: size / 2 }]}>
      <MapPin color="#191D23" fill="#FFFFFF" size={Math.round(size * 0.52)} strokeWidth={2.4} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: "#F4AE3E",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 7,
  },
});
