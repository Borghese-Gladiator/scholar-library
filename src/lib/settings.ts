import { useSyncExternalStore } from "react";
import type { SearchScope, SortKey } from "./store";
import type { TitleSource } from "../../shared/note";

export interface Settings {
  titleSource: TitleSource;
  showPreview: boolean;
  showDate: boolean;
  dateShown: "edited" | "created";
  sort: SortKey;
  searchScope: SearchScope;
  theme: "dark" | "light" | "system";
  taskPriority: "any" | "1" | "2" | "3";
  taskLabel: string;
  taskStatus: "open" | "done";
  notify: boolean;
  pushEndpoint: string;
}

const DEFAULTS: Settings = {
  titleSource: "field",
  showPreview: true,
  showDate: true,
  dateShown: "edited",
  sort: "edited",
  searchScope: "view",
  theme: "dark",
  taskPriority: "any",
  taskLabel: "",
  taskStatus: "open",
  notify: false,
  pushEndpoint: "",
};

const KEY = "folio:settings";
let current: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function applyTheme(t: Settings["theme"]) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export const getSettings = () => current;

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: setting lasts for this session only */
  }
  applyTheme(current.theme);
  listeners.forEach((l) => l());
}

export function useSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => current,
  );
}
