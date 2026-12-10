import { api } from "./api";
import { getSettings, updateSettings } from "./settings";
import { allTasks, type TaskRow } from "./tasks";

export const BLOCKED = "Notifications are blocked in the browser settings.";
export const NOT_SET_UP = "Notifications are not set up on the server.";
export const IOS_HINT = "On iPhone and iPad, add this app to the Home Screen first. This needs iOS 16.4 or later.";

export const permission = async () =>
  (await navigator.permissions?.query({ name: "notifications" }).catch(() => null))?.state ??
  (typeof Notification === "undefined" ? "denied" : Notification.permission);

export function iosHint() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export async function enablePush(ask: boolean): Promise<string | null> {
  try {
    const perm = ask ? await Notification.requestPermission() : await permission();
    if (perm === "denied") return BLOCKED;
    if (perm !== "granted") return ask ? "Allow notifications when the browser asks." : null;
    const r = await fetch("/api/push/key", { credentials: "same-origin" });
    if (r.status === 503) return NOT_SET_UP;
    if (!r.ok) throw new Error(`push key ${r.status}`);
    const { key } = (await r.json()) as { key: string };
    if (!(await navigator.serviceWorker?.getRegistration())) throw new Error("no service worker");
    const reg = await navigator.serviceWorker.ready;
    const opts = {
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
    };
    const sub = await reg.pushManager.subscribe(opts).catch(async () => {
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      return reg.pushManager.subscribe(opts);
    });
    await api.pushSubscribe(sub, Intl.DateTimeFormat().resolvedOptions().timeZone);
    updateSettings({ notify: true, pushEndpoint: sub.endpoint });
    return null;
  } catch {
    return "Could not turn on notifications. Try again.";
  }
}

export async function disablePush() {
  const stored = getSettings().pushEndpoint;
  updateSettings({ notify: false, pushEndpoint: "" });
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
    await sub?.unsubscribe();
    const endpoint = sub?.endpoint ?? stored;
    if (endpoint) await api.pushUnsubscribe(endpoint);
  } catch {
    /* ignore */
  }
}

const timed = () =>
  allTasks().flatMap((t) => (!t.done && t.date && t.time ? [{ t, at: new Date(`${t.date}T${t.time}`).getTime() }] : []));

const show = (t: TaskRow) =>
  navigator.serviceWorker?.ready
    .then((r) => r.showNotification(t.note, { body: t.text, tag: `${t.noteId}@${t.date} ${t.time}`, data: { noteId: t.noteId } }))
    .catch(() => {});

export function planReminders() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const plan = () => {
    const now = Date.now();
    const at = Math.min(...timed().map((x) => x.at).filter((a) => a > now));
    if (!Number.isFinite(at)) return;
    timer = setTimeout(() => {
      if (Date.now() >= at) for (const x of timed()) if (x.at === at) void show(x.t);
      plan();
    }, Math.min(at - now, 2 ** 31 - 1));
  };
  plan();
  return () => clearTimeout(timer);
}
