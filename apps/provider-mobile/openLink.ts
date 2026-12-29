import { Linking } from "react-native";
import { showDialog } from "./Dialog";

/** Open WhatsApp, a web page or the dialler; say what to do instead if the device cannot. */
export async function openOrExplain(url: string, fallback: string) {
  try {
    await Linking.openURL(url);
  } catch {
    showDialog("Could not open", fallback);
  }
}

/** Call someone on a job. Tablets and phones without a SIM cannot, so show the number instead. */
export function callOrExplain(phone: string) {
  return openOrExplain(`tel:${phone}`, `Calls are not available on this device. The number is ${phone}.`);
}
