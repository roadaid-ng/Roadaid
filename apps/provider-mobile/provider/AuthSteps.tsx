import React from "react";
import { StyleSheet, Text } from "react-native";
import { Button, Field, Link } from "../ui";
import { Choice } from "./Choice";
import { normalizeNigerianPhone } from "./helpers";
import { Screen } from "./PageShell";
import type { AccountIntent } from "./types";

const validPhone = (phone: string) => /^\+234\d{10}$/.test(phone);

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
      intro="Choose Customer for roadside help, or Provider to join Abuja’s verified response network."
    >
      <Choice
        label="Customer"
        detail="Request fuel, towing, or lockout assistance"
        selected={intent === "CUSTOMER"}
        onPress={() => onIntent("CUSTOMER")}
      />
      <Choice
        label="Provider"
        detail="Register or sign in to respond to roadside requests"
        selected={intent === "PROVIDER"}
        onPress={() => onIntent("PROVIDER")}
      />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={(value) => onPhone(normalizeNigerianPhone(value))}
        keyboardType="phone-pad"
        maxLength={14}
        placeholder="+234 801 234 5678"
        returnKeyType="send"
        onSubmitEditing={() => { if (validPhone(phone) && !busy) onSendOtp(); }}
      />
      <Button label="Send secure code" onPress={onSendOtp} busy={busy} disabled={!validPhone(phone)} />
      <Text style={s.legal}>
        Provider registration is available only when creating a new account.
        Existing providers can use both modes.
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

const s = StyleSheet.create({
  legal: { color: "#687386", fontSize: 12, textAlign: "center", lineHeight: 18 },
});
