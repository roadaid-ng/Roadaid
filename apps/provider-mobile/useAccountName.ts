import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { updateProfileSchema } from "@roadaid/shared";
import { request } from "./api/client";

const NAME_KEY = "roadaid-account-name";
const RETRY_MS = 10_000;

/** The reason a typed name cannot be saved, or "" when it can. Same rule as the API, plus at least one letter. */
export function nameProblem(value: string) {
  const checked = updateProfileSchema.shape.fullName.safeParse(value);
  if (!checked.success) return checked.error.issues[0]?.message ?? "Enter your full name.";
  return /\p{L}/u.test(value) ? "" : "Enter your name using letters.";
}

/** "sani musa" → "Sani Musa". A name typed with any capital of its own is kept as typed. */
export function tidyName(value: string) {
  const name = value.trim();
  return name === name.toLowerCase() ? name.replace(/(^|[\s-])\p{L}/gu, (start) => start.toUpperCase()) : name;
}

/**
 * The signed-in person's name. This version of the app requires one (client decision, 14 Dec 2026); the API does
 * not, so older versions keep working. `undefined` = not known yet, `null` = the account has no name.
 * A known name is kept on the phone, so later launches do not wait for the API.
 */
export function useAccountName(token?: string) {
  const [name, setName] = useState<string | null>();
  const [asked, setAsked] = useState(false);

  const adopt = useCallback((value: string | null | undefined) => {
    const clean = value?.trim() || null;
    setName(clean);
    void (clean ? SecureStore.setItemAsync(NAME_KEY, clean) : SecureStore.deleteItemAsync(NAME_KEY)).catch(() => undefined);
  }, []);

  const reset = useCallback(() => {
    setName(undefined);
    setAsked(false);
    void SecureStore.deleteItemAsync(NAME_KEY).catch(() => undefined);
  }, []);

  // A session restored from an earlier version has no saved name: ask the API, and keep asking until it answers.
  useEffect(() => {
    if (!token || name !== undefined) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      clearTimeout(timer);
      const saved = await SecureStore.getItemAsync(NAME_KEY).catch(() => null);
      if (!active) return;
      if (saved) return setName(saved);
      try {
        const me = await request<{ fullName?: string | null }>("/me", {}, token);
        if (active) adopt(me.fullName);
      } catch {
        if (!active) return;
        setAsked(true);
        timer = setTimeout(() => void check(), RETRY_MS);
      }
    };
    void check();
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void check(); });
    return () => { active = false; clearTimeout(timer); subscription.remove(); };
  }, [token, name, adopt]);

  const save = useCallback(async (value: string, accessToken: string) => {
    const saved = await request<{ fullName?: string | null }>("/me", { method: "PATCH", body: JSON.stringify({ fullName: tidyName(value) }) }, accessToken);
    adopt(saved.fullName ?? value);
  }, [adopt]);

  /** Waiting for the first answer. A failed first try stops the wait, so a bad connection never locks anyone out. */
  const checking = Boolean(token) && name === undefined && !asked;
  return { name, checking, adopt, reset, save };
}
