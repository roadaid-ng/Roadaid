import React, { useState } from "react";
import { nigerianMobileSchema, pinSchema } from "@roadaid/shared";
import { StyleSheet, Text } from "react-native";
import { Button, Field, Link, nameInput } from "../ui";
import { Choice } from "./Choice";
import { nameProblem } from "../useAccountName";
import { normalizeNigerianPhone } from "./helpers";
import { Screen } from "./PageShell";
import type { AccountIntent } from "./types";

const validPhone = (phone: string) => nigerianMobileSchema.safeParse(phone).success;
const completePhone = (phone: string) => /^\+234\d{10}$/.test(phone);

/** Account type and phone number, before the one-time code is sent. */
export function PhoneStep({ intent, onIntent, phone, onPhone, busy, onSendOtp }: {
  intent: AccountIntent; onIntent: (value: AccountIntent) => void;
  phone: string; onPhone: (value: string) => void;
  busy: boolean;
  onSendOtp: () => void;
}) {
  return (
    <Screen
      title="How will you use RoadAid?"
      intro="Choose Customer for roadside help, or Responder to join Nigeria’s verified response network."
    >
      <Choice
        label="Customer"
        detail="Request fuel, towing, or lockout assistance"
        selected={intent === "CUSTOMER"}
        onPress={() => onIntent("CUSTOMER")}
      />
      <Choice
        label="Responder"
        detail="Register or sign in to respond to roadside requests"
        selected={intent === "PROVIDER"}
        onPress={() => onIntent("PROVIDER")}
      />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={(value) => onPhone(normalizeNigerianPhone(value))}
        keyboardType="phone-pad"
        maxLength={24} // room to paste a number with spaces; the clean-up above caps the digits
        placeholder="+234 801 234 5678"
        returnKeyType="send"
        onSubmitEditing={() => { if (validPhone(phone) && !busy) onSendOtp(); }}
      />
      {completePhone(phone) && !validPhone(phone) ? <Text accessibilityLiveRegion="polite" style={s.problem}>Enter a Nigerian mobile number, such as 0803 123 4567.</Text> : null}
      <Button label="Send secure code" onPress={onSendOtp} busy={busy} disabled={!validPhone(phone)} />
      <Text style={s.legal}>
        Responder registration is available only when creating a new account.
        Existing responders can use both modes.
      </Text>
    </Screen>
  );
}

/** Six-digit code entry; verifies as soon as the sixth digit arrives. */
export function OtpStep({ phone, code, onCode, busy, onVerify, onResend, onChangeNumber }: {
  phone: string;
  code: string; onCode: (value: string) => void;
  busy: boolean;
  onVerify: (entered?: string) => void;
  onResend: () => void;
  onChangeNumber: () => void;
}) {
  return (
    <Screen
      title="Check your phone"
      intro={`Enter the six-digit code sent to ${phone}.`}
    >
      <Field
        label="Verification code"
        value={code}
        onChangeText={(value) => {
          const digits = value.replace(/\D/g, "").slice(0, 6);
          onCode(digits);
          // Like ride-hailing apps: verify as soon as the sixth digit is entered.
          if (digits.length === 6 && digits !== code) onVerify(digits);
        }}
        keyboardType="number-pad"
        maxLength={6}
        autoFocus
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        returnKeyType="done"
        onSubmitEditing={() => { if (code.length === 6) onVerify(); }}
      />
      <Button
        label="Verify and continue"
        onPress={() => onVerify()}
        busy={busy}
        disabled={code.length !== 6}
      />
      <Link label="Resend code" onPress={onResend} />
      <Link label="Use a different number" onPress={onChangeNumber} />
    </Screen>
  );
}

/** Returning sign-in on a phone that verified the number before: the PIN replaces the SMS code. */
export function PinStep({ phone, busy, onSignIn, onForgot, onChangeNumber }: {
  phone: string;
  busy: boolean;
  onSignIn: (pin: string) => Promise<boolean>;
  onForgot: () => void;
  onChangeNumber: () => void;
}) {
  const [pin, setPin] = useState("");
  const submit = (entered = pin) => {
    if (busy || entered.length !== 6) return;
    // Clear the box after a wrong PIN so the next try starts empty.
    void onSignIn(entered).then((ok) => { if (!ok) setPin(""); });
  };
  return (
    <Screen title="Welcome back" intro={`Enter your 6-digit PIN for ${phone}.`}>
      <Field
        label="PIN"
        value={pin}
        onChangeText={(value) => {
          const digits = value.replace(/\D/g, "").slice(0, 6);
          setPin(digits);
          if (digits.length === 6 && digits !== pin) submit(digits);
        }}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        autoFocus
        textContentType="password"
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={() => submit()}
      />
      <Button label="Sign in" onPress={() => submit()} busy={busy} disabled={pin.length !== 6} />
      <Link label="Forgot PIN? Get a code by SMS" onPress={onForgot} />
      <Link label="Use a different number" onPress={onChangeNumber} />
    </Screen>
  );
}

/** Chosen once after the SMS code (and again after "Forgot PIN"), so later sign-ins need no SMS. */
export function PinCreateStep({ resetting, busy, onSave }: {
  resetting: boolean;
  busy: boolean;
  onSave: (pin: string) => void;
}) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const digits = (value: string) => value.replace(/\D/g, "").slice(0, 6);
  const checked = pinSchema.safeParse(pin);
  const problem = pin.length === 6 && !checked.success
    ? checked.error.issues[0]?.message
    : confirm.length === 6 && confirm !== pin ? "The two PINs do not match." : "";
  return (
    <Screen
      title={resetting ? "Choose a new PIN" : "Create your PIN"}
      intro="You will use this 6-digit PIN to sign in on this phone, instead of waiting for an SMS code."
    >
      <Field label="New PIN" value={pin} onChangeText={(value) => setPin(digits(value))} keyboardType="number-pad" secureTextEntry maxLength={6} autoFocus textContentType="newPassword" autoComplete="off" />
      <Field label="Enter it again" value={confirm} onChangeText={(value) => setConfirm(digits(value))} keyboardType="number-pad" secureTextEntry maxLength={6} textContentType="newPassword" autoComplete="off" />
      {problem ? <Text style={s.problem} accessibilityLiveRegion="polite">{problem}</Text> : null}
      <Button label="Save PIN" onPress={() => onSave(pin)} busy={busy} disabled={!checked.success || confirm !== pin} />
      <Text style={s.legal}>Avoid easy PINs like 123456 or your birthday. Never share your PIN, not even with RoadAid staff.</Text>
    </Screen>
  );
}

/** Required before anything else: new customers after their PIN, and accounts made before the app asked for a name. */
export function NameStep({ provider, busy, onSave, onSignOut }: { provider: boolean; busy: boolean; onSave: (name: string) => void; onSignOut: () => void }) {
  const [name, setName] = useState("");
  const problem = nameProblem(name);
  return (
    <Screen
      title="What’s your name?"
      intro={provider ? "Customers will see it, so they know who is coming to help." : "Your responder will see it, so they know who they are coming to help."}
    >
      <Field
        label="Full name"
        value={name}
        onChangeText={setName}
        placeholder="First and last name"
        {...nameInput}
        autoComplete="name"
        textContentType="name"
        maxLength={100}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => { if (!problem && !busy) onSave(name); }}
      />
      {name.trim().length > 1 && problem ? <Text style={s.problem} accessibilityLiveRegion="polite">{problem}</Text> : null}
      <Button label="Continue" onPress={() => onSave(name)} busy={busy} disabled={Boolean(problem)} />
      <Link label="Sign out" onPress={onSignOut} />
    </Screen>
  );
}

const s = StyleSheet.create({
  legal: { color: "#687386", fontSize: 12, textAlign: "center", lineHeight: 18 },
  problem: { color: "#A3261C", fontSize: 14, fontWeight: "600" },
});
