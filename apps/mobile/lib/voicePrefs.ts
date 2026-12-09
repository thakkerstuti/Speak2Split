import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * "Review before saving" for spoken expenses. Off by default: a clear voice
 * expense saves straight away (with Undo). Turn it on to always see the
 * review screen first.
 */
const KEY = "speak2split_review_voice";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return SecureStore.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let reviewBeforeSaving = read();

export function getReviewBeforeSaving(): boolean {
  return reviewBeforeSaving;
}

export function setReviewBeforeSaving(value: boolean) {
  reviewBeforeSaving = value;
  try {
    SecureStore.setItem(KEY, value ? "1" : "0");
  } catch {
    /* ignore — the choice just won't persist */
  }
  listeners.forEach((l) => l());
}

export function useReviewBeforeSaving(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => reviewBeforeSaving
  );
}
