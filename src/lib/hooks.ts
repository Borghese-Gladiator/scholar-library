import { useEffect, useState, useSyncExternalStore } from "react";
import type * as Y from "yjs";
import { store } from "./store";

export const focusTitleFor: { id: string | null } = { id: null };

export const useStoreVersion = () => useSyncExternalStore(store.subscribe, store.getVersion);

export function useYText(t: Y.Text | null) {
  const [s, set] = useState(() => t?.toString() ?? "");
  useEffect(() => {
    if (!t) return set("");
    set(t.toString());
    const f = () => set(t.toString());
    t.observe(f);
    return () => t.unobserve(f);
  }, [t]);
  return s;
}

export function formatDate(ms: number) {
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ago(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
