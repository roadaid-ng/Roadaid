import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Star } from "lucide-react-native";
import { Button, Field, Link } from "../ui";
import { colors } from "../ui/theme";

/** Star rating and review for one completed request. Each card keeps its own state, and no star is preselected. */
export function RatingForm({ busy, canReport, onRate, onReport }: { busy: boolean; canReport: boolean; onRate: (rating: number, review: string) => Promise<void>; onReport: (reason: string) => Promise<void> }) {
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  return (
    <View style={s.ratingForm}>
      <Text style={s.ratingTitle}>How was your responder?</Text>
      <View accessibilityRole="radiogroup" style={s.starPicker}>
        {[1, 2, 3, 4, 5].map((value) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: rating === value }} accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`} onPress={() => setRating(value)} style={s.starButton}>
            <Star size={30} color={colors.amberDeep} fill={value <= rating ? colors.amber : "transparent"} />
          </Pressable>
        ))}
      </View>
      <Field label="Review or problem details (optional)" value={review} onChangeText={setReview} multiline />
      <Button label={rating ? "Submit rating" : "Tap a star to rate"} onPress={() => void onRate(rating, review)} busy={busy} disabled={!rating} />
      {canReport ? <Link label="Report a problem" onPress={() => void onReport(review)} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  ratingForm: { gap: 14, marginTop: 4 },
  ratingTitle: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  starPicker: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  starButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
