import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronLeft, MapPin } from "lucide-react-native";
import { FuelType, LockType, ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { Button, Choices, Field, Link, mutedText, Notice, SecondaryButton } from "../ui";
import { colors } from "../ui/theme";
import { money } from "./helpers";
import { Section } from "./Section";
import type { PickupPoint, Rate } from "./types";

export type FuelDetails = { fuelType: FuelType; litres: string };
export type TowDetails = { address: string; vehicleCondition: string; lat: string; lng: string };
export type Beneficiary = { name: string; phone: string };

/** Service-specific details, pickup and who needs help, before the price is calculated. */
export function ServiceDetails({ service, fuelRate, fuel, onFuel, tow, onTow, lockType, onLockType, notes, onNotes, pickup, onPickup, bookingForOther, onBookingForOther, beneficiary, onBeneficiary, busy, onChooseDestination, onChoosePickup, onQuote, onChangeService }: {
  service: ServiceType;
  fuelRate?: Rate;
  fuel: FuelDetails; onFuel: (value: FuelDetails) => void;
  tow: TowDetails; onTow: (value: TowDetails) => void;
  lockType: LockType; onLockType: (value: LockType) => void;
  notes: string; onNotes: (value: string) => void;
  pickup: PickupPoint; onPickup: (value: PickupPoint) => void;
  bookingForOther: boolean; onBookingForOther: (value: boolean) => void;
  beneficiary: Beneficiary; onBeneficiary: (value: Beneficiary) => void;
  busy: boolean;
  onChooseDestination: () => void;
  onChoosePickup: () => void;
  onQuote: () => void;
  onChangeService: () => void;
}) {
  return (
    <Section
      title={
        service === ServiceType.FUEL
          ? "Fuel delivery details"
          : service === ServiceType.TOWING
            ? "Towing details"
            : "Lockout details"
      }
      intro="Tell Operations exactly what the responder should prepare for."
      icon={<ServiceIcon service={service} size={30} />}
    >
      {service === ServiceType.FUEL && (
        <>
          <Choices values={Object.values(FuelType)} value={fuel.fuelType} onChange={(v) => onFuel({ ...fuel, fuelType: v as FuelType })} />
          <Field label="Litres" value={fuel.litres} onChangeText={(litres) => onFuel({ ...fuel, litres })} keyboardType="number-pad" />
          {fuelRate ? (
            <View style={s.rateCard}>
              <Text style={s.rateValue}>{money(fuelRate.perLitreKobo)} per litre</Text>
              <Text style={mutedText.muted}>
                {Number(fuel.litres) > 0 ? `${fuel.litres} L = ${money(fuelRate.perLitreKobo * Number(fuel.litres))} fuel + ${money(fuelRate.baseKobo)} delivery. ` : `Plus ${money(fuelRate.baseKobo)} delivery. `}
                The exact total is confirmed on the next screen.
              </Text>
            </View>
          ) : null}
        </>
      )}
      {service === ServiceType.TOWING && (
        <>
          <Field label="Destination address" value={tow.address} onChangeText={(address) => onTow({ ...tow, address })} placeholder="Search or choose on map" />
          <SecondaryButton label="Choose destination on map" onPress={onChooseDestination} />
          <Field label="Vehicle condition" value={tow.vehicleCondition} onChangeText={(vehicleCondition) => onTow({ ...tow, vehicleCondition })} />
        </>
      )}
      {service === ServiceType.LOCKOUT && (
        <>
          <Notice title="Basic vehicle entry" body="Your exact price covers non-destructive vehicle entry. Replacement keys, electronic programming, damaged locks and parts are not included." />
          <Choices values={Object.values(LockType)} value={lockType} onChange={(v) => onLockType(v as LockType)} />
          <Field label="Notes (optional)" value={notes} onChangeText={onNotes} />
        </>
      )}
      <View style={s.rule} />
      <Text style={s.label}>Pickup point</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose pickup on map" onPress={onChoosePickup} style={s.locationChoice}>
        <View style={s.locationChoiceIcon}><MapPin color={colors.brown} size={21} /></View>
        <View style={s.locationChoiceCopy}><Text style={s.locationChoiceLabel}>{pickup.address || "Choose an exact roadside pickup"}</Text><Text style={s.locationChoiceHint}>Review the map pin before requesting</Text></View>
        <ChevronLeft color={colors.slate} size={20} style={{ transform: [{ rotate: "180deg" }] }} />
      </Pressable>
      <Field label="Pickup note (optional)" value={pickup.note} onChangeText={(note) => onPickup({ ...pickup, note })} />
      <Text style={s.label}>Who needs help?</Text>
      <Choices values={["MYSELF", "SOMEONE_ELSE"]} value={bookingForOther ? "SOMEONE_ELSE" : "MYSELF"} onChange={(value) => onBookingForOther(value === "SOMEONE_ELSE")} />
      {bookingForOther ? <>
        <Field label="Person’s name" value={beneficiary.name} onChangeText={(name) => onBeneficiary({ ...beneficiary, name })} maxLength={120} />
        <Field label="Person’s Nigerian phone" value={beneficiary.phone} onChangeText={(phone) => onBeneficiary({ ...beneficiary, phone })} keyboardType="phone-pad" maxLength={14} />
        <Text style={mutedText.muted}>The responder will see this contact for the roadside handoff. Your account remains responsible for payment and the request.</Text>
      </> : null}
      <Button label="Calculate exact price" busy={busy} onPress={onQuote} />
      <Link label="Choose another service" onPress={onChangeService} />
    </Section>
  );
}

const s = StyleSheet.create({
  rule: { height: 1, backgroundColor: "#DDE0DB" },
  label: { color: "#252A32", fontSize: 13, fontWeight: "800" },
  locationChoice: { minHeight: 68, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: "#D5D8D3" },
  locationChoiceIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream },
  locationChoiceCopy: { flex: 1, minWidth: 0 },
  locationChoiceLabel: { color: colors.ink, fontSize: 14, lineHeight: 19, fontWeight: "800" },
  locationChoiceHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 2 },
  rateCard: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: "#FFF6E0", borderWidth: 1, borderColor: "#F2D9A2" },
  rateValue: { color: colors.ink, fontSize: 18, fontWeight: "900" },
});
