import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronLeft, MapPin, Minus, Plus } from "lucide-react-native";
import { FuelType, LockType, MAX_FUEL_LITRES, MIN_FUEL_LITRES, ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { Button, Choices, Field, Link, mutedText, nameInput, Notice } from "../ui";
import { colors } from "../ui/theme";
import { normalizeNigerianPhone } from "../provider/helpers";
import { money } from "./helpers";
import { Section } from "./Section";
import type { PickupPoint, Rate } from "./types";

export type FuelDetails = { fuelType: FuelType; litres: string };
export type TowDetails = { address: string; vehicleCondition: string; lat: string; lng: string };
export type Beneficiary = { name: string; phone: string };
/** The responder needs a name and a full number to reach the person being helped. */
export const isBeneficiaryComplete = ({ name, phone }: Beneficiary) => name.trim().length >= 2 && /^\+234\d{10}$/.test(phone);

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
      icon={<ServiceIcon service={service} size={28} color={colors.white} />}
    >
      {service === ServiceType.FUEL && (
        <>
          <Text style={s.label}>FUEL TYPE</Text>
          <Choices values={Object.values(FuelType)} value={fuel.fuelType} onChange={(v) => onFuel({ ...fuel, fuelType: v as FuelType })} />
          <Text style={s.label}>HOW MANY LITRES?</Text>
          <LitreStepper litres={Number(fuel.litres) || 0} onChange={(litres) => onFuel({ ...fuel, litres: String(litres) })} />
          {fuelRate && Number(fuel.litres) > 0 ? (
            <View accessible accessibilityLabel={`Estimated total ${money(fuelRate.perLitreKobo * Number(fuel.litres) + fuelRate.baseKobo)}`}>
              <View style={s.priceRow}><Text style={s.priceText}>Fuel ({fuel.litres} L × {money(fuelRate.perLitreKobo)})</Text><Text style={s.priceText}>{money(fuelRate.perLitreKobo * Number(fuel.litres))}</Text></View>
              <View style={[s.priceRow, s.priceRowDivider]}><Text style={s.priceText}>Delivery</Text><Text style={s.priceText}>{money(fuelRate.baseKobo)}</Text></View>
              <View style={s.priceRow}><Text style={s.priceTotal}>Total</Text><Text style={s.priceTotal}>{money(fuelRate.perLitreKobo * Number(fuel.litres) + fuelRate.baseKobo)}</Text></View>
              <Text style={mutedText.muted}>You pay the provider when they arrive. The price is locked when you send the request.</Text>
            </View>
          ) : null}
        </>
      )}
      {service === ServiceType.TOWING && (
        <>
          <Text style={s.label}>DESTINATION</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tow.lat ? `Destination: ${tow.address}. Change destination` : "Choose towing destination"} onPress={onChooseDestination} style={s.locationChoice}>
            <View style={s.locationChoiceIcon}><MapPin color={colors.ink} size={20} /></View>
            <View style={s.locationChoiceCopy}><Text style={s.locationChoiceLabel}>{tow.lat ? tow.address : "Choose where the vehicle should go"}</Text><Text style={s.locationChoiceHint}>{tow.lat ? "Tap to change the destination" : "Search an address or move the map pin"}</Text></View>
            <ChevronLeft color={colors.slate} size={20} style={{ transform: [{ rotate: "180deg" }] }} />
          </Pressable>
          <Field label="Vehicle condition" placeholder="For example: won’t start, flat tyre" value={tow.vehicleCondition} onChangeText={(vehicleCondition) => onTow({ ...tow, vehicleCondition })} />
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
      <Text style={s.label}>PICKUP</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Choose pickup on map" onPress={onChoosePickup} style={s.locationChoice}>
        <View style={s.locationChoiceIcon}><MapPin color={colors.ink} size={20} /></View>
        <View style={s.locationChoiceCopy}><Text style={s.locationChoiceLabel}>{pickup.address || "Choose an exact roadside pickup"}</Text><Text style={s.locationChoiceHint}>Review the map pin before requesting</Text></View>
        <ChevronLeft color={colors.slate} size={20} style={{ transform: [{ rotate: "180deg" }] }} />
      </Pressable>
      <Field label="Pickup note (optional)" value={pickup.note} onChangeText={(note) => onPickup({ ...pickup, note })} />
      <Text style={s.label}>WHO NEEDS HELP?</Text>
      <Choices values={["MYSELF", "SOMEONE_ELSE"]} value={bookingForOther ? "SOMEONE_ELSE" : "MYSELF"} onChange={(value) => onBookingForOther(value === "SOMEONE_ELSE")} />
      {bookingForOther ? <>
        <Field label="Person’s name" value={beneficiary.name} onChangeText={(name) => onBeneficiary({ ...beneficiary, name })} {...nameInput} maxLength={120} />
        <Field label="Person’s Nigerian phone" value={beneficiary.phone} onChangeText={(phone) => onBeneficiary({ ...beneficiary, phone: normalizeNigerianPhone(phone) })} keyboardType="phone-pad" maxLength={24} />
        <Text style={mutedText.muted}>The responder will see this contact for the roadside handoff. Your account remains responsible for payment and the request.</Text>
      </> : null}
      {service === ServiceType.TOWING && !tow.lat ? <Text style={mutedText.muted}>Choose the towing destination to see the exact price.</Text> : null}
      {service === ServiceType.TOWING && tow.lat && !tow.vehicleCondition.trim() ? <Text style={mutedText.muted}>Describe the vehicle’s condition to continue.</Text> : null}
      {bookingForOther && !isBeneficiaryComplete(beneficiary) ? <Text style={mutedText.muted}>Add the person’s name and full phone number to continue.</Text> : null}
      <Button label="Calculate exact price" busy={busy} onPress={onQuote} disabled={(service === ServiceType.TOWING && (!tow.lat || !tow.vehicleCondition.trim())) || (bookingForOther && !isBeneficiaryComplete(beneficiary))} />
      <Link label="Choose another service" onPress={onChangeService} />
    </Section>
  );
}

const LITRE_SHORTCUTS = [5, 10, MAX_FUEL_LITRES];

/** Big minus/plus counter with shortcuts, limited to what one delivery can carry. */
function LitreStepper({ litres, onChange }: { litres: number; onChange: (litres: number) => void }) {
  const set = (value: number) => onChange(Math.min(MAX_FUEL_LITRES, Math.max(MIN_FUEL_LITRES, value)));
  return (
    <View style={s.stepperWrap}>
      <View style={s.stepper} accessible accessibilityRole="adjustable" accessibilityLabel="Litres of fuel" accessibilityValue={{ min: MIN_FUEL_LITRES, max: MAX_FUEL_LITRES, now: litres, text: `${litres} litres` }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(event) => set(litres + (event.nativeEvent.actionName === "increment" ? 1 : -1))}>
        <Pressable accessibilityLabel="Fewer litres" disabled={litres <= MIN_FUEL_LITRES} onPress={() => set(litres - 1)} style={[s.stepButton, s.stepButtonOutline, litres <= MIN_FUEL_LITRES && s.stepDisabled]}><Minus color={colors.ink} size={24} /></Pressable>
        <View style={s.stepValue}><Text style={s.stepNumber}>{litres}</Text><Text style={s.stepUnit}>litres</Text></View>
        <Pressable accessibilityLabel="More litres" disabled={litres >= MAX_FUEL_LITRES} onPress={() => set(litres + 1)} style={[s.stepButton, s.stepButtonFilled, litres >= MAX_FUEL_LITRES && s.stepDisabled]}><Plus color={colors.white} size={24} /></Pressable>
      </View>
      <View style={s.shortcuts}>
        {LITRE_SHORTCUTS.map((value) => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: litres === value }} onPress={() => set(value)} style={[s.shortcut, litres === value && s.shortcutActive]}>
            <Text style={[s.shortcutText, litres === value && s.shortcutTextActive]}>{value} L</Text>
          </Pressable>
        ))}
      </View>
      <Text style={mutedText.muted}>From {MIN_FUEL_LITRES} to {MAX_FUEL_LITRES} litres per delivery.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  stepperWrap: { gap: 10 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  stepButton: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  stepButtonOutline: { borderWidth: 1.5, borderColor: colors.ink },
  stepButtonFilled: { backgroundColor: colors.ink },
  stepDisabled: { opacity: 0.3 },
  stepValue: { alignItems: "center" },
  stepNumber: { color: colors.ink, fontSize: 52, lineHeight: 58, fontWeight: "800", fontVariant: ["tabular-nums"] },
  stepUnit: { color: colors.slate, fontSize: 14 },
  shortcuts: { flexDirection: "row", gap: 8 },
  shortcut: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  shortcutActive: { borderColor: colors.ink, borderWidth: 1.5, backgroundColor: colors.cream },
  shortcutText: { color: colors.ink, fontSize: 15, fontWeight: "600" },
  shortcutTextActive: { fontWeight: "800" },
  priceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 },
  priceRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  priceText: { color: colors.ink, fontSize: 15, fontVariant: ["tabular-nums"] },
  priceTotal: { color: colors.ink, fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  rule: { height: 1, backgroundColor: colors.line },
  label: { color: colors.slate, fontSize: 13, fontWeight: "700", letterSpacing: 0.4 },
  locationChoice: { minHeight: 64, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  locationChoiceIcon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip },
  locationChoiceCopy: { flex: 1, minWidth: 0 },
  locationChoiceLabel: { color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  locationChoiceHint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
});
