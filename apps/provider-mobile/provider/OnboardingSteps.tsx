import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FileCheck2, UploadCloud } from "lucide-react-native";
import { ServiceType } from "@roadaid/shared";
import { Button, Field, Link, mutedText, nameInput, Notice, Summary } from "../ui";
import { colors } from "../ui/theme";
import { nameProblem } from "../useAccountName";
import { Choice } from "./Choice";
import { SERVICE_NAMES } from "./helpers";
import { pageStyles as p, Screen } from "./PageShell";
import type { Profile, ProfileForm, Step } from "./types";

/** Step 1: the provider's own name, operating address and response vehicle. */
export function ProfileStep({ profile, form, onForm, busy, onSave }: { profile?: Profile; form: ProfileForm; onForm: (value: ProfileForm) => void; busy: boolean; onSave: () => void }) {
  return (
    <Screen
      title="Tell us about you and your vehicle"
      intro="Operations uses these details to verify your application and match suitable jobs."
    >
      {profile?.rejectionReason ? (
        <Notice title="Changes requested" body={profile.rejectionReason} warning />
      ) : null}
      <Field label="Full name (as on your ID)" value={form.fullName} onChangeText={(fullName) => onForm({ ...form, fullName })} placeholder="First and last name" {...nameInput} autoComplete="name" textContentType="name" maxLength={100} />
      <Field label="Operating address" value={form.address} onChangeText={(address) => onForm({ ...form, address })} />
      <View style={p.row}>
        <View style={p.flex}>
          <Field label="Vehicle make" value={form.vehicleMake} onChangeText={(vehicleMake) => onForm({ ...form, vehicleMake })} />
        </View>
        <View style={p.flex}>
          <Field label="Model" value={form.vehicleModel} onChangeText={(vehicleModel) => onForm({ ...form, vehicleModel })} />
        </View>
      </View>
      <Field
        label="Plate number"
        value={form.vehiclePlate}
        onChangeText={(vehiclePlate) => onForm({ ...form, vehiclePlate: vehiclePlate.toUpperCase() })}
        autoCapitalize="characters"
      />
      <Button
        label="Save and choose services"
        onPress={onSave}
        busy={busy}
        disabled={Boolean(nameProblem(form.fullName)) || !form.address || !form.vehicleMake || !form.vehiclePlate}
      />
    </Screen>
  );
}

/** Step 2: the one service this provider account offers. */
export function ServicesStep({ services, onServices, busy, onSave, onStep }: { services: ServiceType[]; onServices: (value: ServiceType[]) => void; busy: boolean; onSave: () => void; onStep: (step: Step) => void }) {
  return (
    <Screen
      title="Choose your service specialty"
      intro="Each responder account operates one verified service so customers always receive the right responder and equipment."
    >
      {Object.values(ServiceType).map((service) => (
        <Choice key={service} label={service} selected={services.includes(service)} onPress={() => onServices([service])} />
      ))}
      <Button label="Save service capabilities" onPress={onSave} busy={busy} disabled={services.length !== 1} />
      <Link label="Back to vehicle details" onPress={() => onStep("profile")} />
    </Screen>
  );
}

/** Step 3: identity and vehicle documents. */
export function DocumentsStep({ profile, onUpload, onStep }: { profile?: Profile; onUpload: (docType: string) => void; onStep: (step: Step) => void }) {
  const has = (docType: string) => profile?.documents.some((d) => d.docType === docType);
  return (
    <Screen
      title="Verify your identity and vehicle"
      intro="Upload clear JPG, PNG, WEBP, or PDF files up to 8 MB."
    >
      <Upload label="National ID" present={has("NATIONAL_ID")} onPress={() => onUpload("NATIONAL_ID")} />
      <Upload label="Driver’s licence" present={has("DRIVERS_LICENCE")} onPress={() => onUpload("DRIVERS_LICENCE")} />
      <Upload label="Vehicle papers" present={has("VEHICLE_PAPERS")} onPress={() => onUpload("VEHICLE_PAPERS")} />
      <Upload label="Photo of your equipment" present={has("EQUIPMENT_PHOTO")} onPress={() => onUpload("EQUIPMENT_PHOTO")} />
      <Button
        label="Review application"
        onPress={() => onStep("review")}
        disabled={!profile?.documents.some((d) => ["NATIONAL_ID", "DRIVERS_LICENCE"].includes(d.docType))}
      />
      <Link label="Back to services" onPress={() => onStep("services")} />
    </Screen>
  );
}

/** Step 4: confirm and submit for Operations review. */
export function ReviewStep({ profile, form, services, busy, onSubmit, onStep }: { profile?: Profile; form: ProfileForm; services: ServiceType[]; busy: boolean; onSubmit: () => void; onStep: (step: Step) => void }) {
  return (
    <Screen
      title="Ready for operations review"
      intro="Confirm your application before submitting."
    >
      <Summary label="Response vehicle" value={`${form.vehicleMake} ${form.vehicleModel} · ${form.vehiclePlate}`} />
      <Summary label="Services" value={services.map((item) => SERVICE_NAMES[item] ?? item).join(", ")} />
      <Summary label="Documents" value={`${profile?.documents.length ?? 0} uploaded`} />
      <Notice
        title="What happens next"
        body="Operations checks your documents, equipment and location, and may call you. If a document needs a new upload we will send you a message. You can go online once you are approved."
      />
      <Button label="Submit for review" onPress={onSubmit} busy={busy} />
      <Link label="Check documents" onPress={() => onStep("documents")} />
    </Screen>
  );
}

function Upload({
  label,
  present,
  onPress,
}: {
  label: string;
  present?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={s.upload}>
      <View style={[s.uploadIcon, present && s.uploadIconReady]}>{present ? <FileCheck2 color={colors.green} size={23} /> : <UploadCloud color={colors.brown} size={23} />}</View>
      <View style={p.flex}>
        <Text style={p.choiceTitle}>{label}</Text>
        <Text style={mutedText.muted}>
          {present ? "Uploaded and ready for review" : "JPG, PNG, WEBP, or PDF"}
        </Text>
      </View>
      <Pressable onPress={onPress} style={s.outline}>
        <Text style={s.outlineText}>{present ? "Replace" : "Upload"}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  upload: { flexDirection: "row", alignItems: "center", gap: 12, padding: 13, borderWidth: 1, borderColor: "#D8D2C5", borderRadius: 14, backgroundColor: colors.white },
  uploadIcon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream },
  uploadIconReady: { backgroundColor: "#E3F1E8" },
  outline: { minHeight: 40, paddingHorizontal: 14, borderWidth: 1, borderColor: "#825018", borderRadius: 12, justifyContent: "center" },
  outlineText: { color: colors.brown, fontWeight: "900" },
});
