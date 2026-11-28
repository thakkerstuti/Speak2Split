import { Linking } from "react-native";
import { firstName, formatINR } from "./format";

/**
 * WhatsApp messages are sent from the user's OWN WhatsApp: we open the chat
 * with the text already written and the user taps Send. Free, no WhatsApp
 * Business API, nothing is sent automatically.
 */

/** Turns a saved number into the international digits wa.me expects (India default +91). */
export function toWhatsAppNumber(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^\d+]/g, "");
  const hadPlus = digits.startsWith("+");
  digits = digits.replace(/\D/g, "");
  if (!hadPlus) digits = digits.replace(/^0+/, "");
  if (digits.length === 10) return `91${digits}`; // local Indian mobile number
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function whatsAppUrl(text: string, phone?: string | null): string {
  const num = toWhatsAppNumber(phone);
  return `https://wa.me/${num ?? ""}?text=${encodeURIComponent(text)}`;
}

/** Opens WhatsApp (or the wa.me page if WhatsApp isn't installed). Without a number, WhatsApp asks which chat. */
export async function openWhatsApp(text: string, phone?: string | null): Promise<void> {
  await Linking.openURL(whatsAppUrl(text, phone));
}

export function groupMessage({
  toName,
  myName,
  groupName,
  theyOweMe = 0,
  iOweThem = 0,
}: {
  toName?: string | null;
  myName?: string | null;
  groupName: string;
  theyOweMe?: number;
  iOweThem?: number;
}): string {
  const hi = `Hi ${firstName(toName)}!`;
  const sign = `— ${firstName(myName)}`;
  if (theyOweMe > 0.009) {
    return `${hi} Quick reminder from Speak2Split: you owe me ${formatINR(theyOweMe)} for "${groupName}". Pay me by UPI or cash whenever it suits you. Thanks! ${sign}`;
  }
  if (iOweThem > 0.009) {
    return `${hi} I owe you ${formatINR(iOweThem)} for "${groupName}" on Speak2Split — I'll settle it soon. ${sign}`;
  }
  return `${hi} I added you to "${groupName}" on Speak2Split so we can keep track of our shared expenses easily. ${sign}`;
}
