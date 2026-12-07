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
            <Star size={40} color={value <= rating ? colors.ink : "#8A9099"} strokeWidth={1.4} fill={value <= rating ? colors.amber : "transparent"} />
          </Pressable>
        ))}
      </View>
      <Text style={s.ratingWord}>{rating ? `${rating} of 5 · ${RATING_WORDS[rating - 1]}` : "Tap a star"}</Text>
      <Field label="Anything we should know? (optional)" value={review} onChangeText={setReview} multiline />
      <Button label="Send rating" onPress={() => void onRate(rating, review)} busy={busy} disabled={!rating} />
      {canReport ? <Link label="Report a problem" onPress={() => void onReport(review)} /> : null}
    </View>
  );
}

const RATING_WORDS = ["Poor", "Could be better", "Okay", "Good", "Excellent"];

const s = StyleSheet.create({
  ratingWord: { color: colors.slate, fontSize: 14, marginTop: -6 },
  ratingForm: { gap: 14, marginTop: 4 },
  ratingTitle: { color: colors.ink, fontSize: 18, fontWeight: "800" },
  starPicker: { flexDirection: "row", gap: 4, paddingVertical: 2 },
  starButton: { minWidth: 52, minHeight: 52, alignItems: "center", justifyContent: "center" },
});
