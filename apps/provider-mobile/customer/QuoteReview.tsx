import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { Button, Link, Notice, Summary } from "../ui";
import { colors } from "../ui/theme";
import { money, serviceLabel } from "./helpers";
import { Section } from "./Section";
import type { Beneficiary, FuelDetails } from "./ServiceDetails";
import type { Quote } from "./types";

/** The locked price and its breakdown, before the customer confirms. */
export function QuoteReview({ service, quote, fuel, pickupAddress, destinationAddress, bookingForOther, beneficiary, onChangeDetails }: {
  service: ServiceType;
  quote: Quote;
  fuel: FuelDetails;
  pickupAddress: string;
  destinationAddress?: string;
  bookingForOther: boolean;
  beneficiary: Beneficiary;
  onChangeDetails: () => void;
}) {
  return (
    <Section
      title="Review before requesting"
      intro="This price is calculated by RoadAid and will be locked when you confirm."
      icon={<ServiceIcon service={service} size={28} color={colors.white} />}
    >
      <Summary label="Service" value={service === ServiceType.FUEL ? `${serviceLabel(service)} · ${fuel.litres} L ${fuel.fuelType.toLowerCase()}` : serviceLabel(service)} />
      <Summary label="Pickup" value={pickupAddress} />
      {service === ServiceType.TOWING && destinationAddress ? <Summary label="Destination" value={destinationAddress} /> : null}
      {bookingForOther ? <Summary label="Helping" value={`${beneficiary.name} · ${beneficiary.phone}`} /> : null}
      <Summary label="Payment" value="Pay the responder directly" />
      <Summary label={service === ServiceType.FUEL ? "Delivery fee" : service === ServiceType.TOWING ? "Tow call-out (first 5 km)" : "Basic vehicle entry"} value={money(quote.breakdown.baseKobo)} />
      <Summary
        label={service === ServiceType.FUEL ? `Fuel (${fuel.litres} L × ${money(quote.breakdown.perLitreKobo ?? Math.round(quote.breakdown.variableKobo / Math.max(1, Number(fuel.litres))))})` : service === ServiceType.TOWING ? "Additional distance" : "Additional charge"}
        value={money(quote.breakdown.variableKobo)}
      />
      <Notice title="Pay on arrival" body="Pay this exact total to your verified responder once they arrive. RoadAid does not charge you online." />
      <Link label="Change details" onPress={onChangeDetails} />
    </Section>
  );
}

/** Sticky total and confirm button under the quote. */
export function QuoteFooter({ totalKobo, busy, disabled, onConfirm }: { totalKobo: number; busy: boolean; disabled: boolean; onConfirm: () => void }) {
  return (
    <View style={s.quoteFooter}>
      <View style={s.quoteFooterTotal}>
        <Text style={s.totalLabel}>Total</Text>
        <Text style={s.totalValue}>{money(totalKobo)}</Text>
      </View>
      <Button label="Request assistance" busy={busy} onPress={onConfirm} disabled={disabled} />
    </View>
  );
}

const s = StyleSheet.create({
  quoteFooter: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 10, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  quoteFooterTotal: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  totalLabel: { color: colors.ink, fontSize: 18, fontWeight: "700" },
  totalValue: { color: colors.ink, fontSize: 30, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
