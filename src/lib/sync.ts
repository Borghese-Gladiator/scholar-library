import { AuthError, api } from "./api";
import { toChange } from "./db";
import { uploadPending } from "./images";
import { store } from "./store";

const BATCH = 100;
const MAX_DELAY = 60_000;

let running = false;
let again = false;
let delay = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

async function pushAll() {
  for (;;) {
    const rows = (await store.db.log.where("synced").equals(0).limit(BATCH).toArray()).sort((a, b) => (a.hlc < b.hlc ? -1 : 1));
    if (!rows.length) return;
    const res = await api.push(rows.map(toChange));
    const ok = new Set(res.accepted);
    await store.db.transaction("rw", store.db.log, async () => {
      for (const r of rows) {
        if (ok.has(r.id)) await store.db.log.update(r.id, { synced: 2 });
        else if (res.rejected.includes(r.id)) await store.db.log.update(r.id, { synced: 2 });
      }
    });
    if (!res.accepted.length && !res.rejected.length) throw new Error("push made no progress");
  }
}

async function pullAll() {
  for (;;) {
    const after = ((await store.db.meta.get("cursor"))?.value as number | undefined) ?? 0;
    const res = await api.pull(after);
    if (res.changes.length) {
      await store.ingest(res.changes);
      await store.db.meta.put({ key: "cursor", value: res.changes[res.changes.length - 1].seq! });
    }
    if (!res.more) return;
  }
}

async function pullShared() {
  const res = await api.shared();
  await store.setShared(res.changes, res.owners);
}

async function once() {
  await store.sealDrafts();
  await pushAll();
  await uploadPending();
  await pullAll();
  await pullShared();
  await store.refreshPending();
}

export async function syncNow() {
  if (running) {
    again = true;
    return;
  }
  if (!navigator.onLine || store.authLost) return;
  running = true;
  clearTimeout(timer);
  store.setSyncing(true);
  try {
    do {
      again = false;
      await once();
    } while (again);
    delay = 0;
  } catch (e) {
    if (e instanceof AuthError) {
      store.authLost = true;
    } else {
      delay = Math.min(MAX_DELAY, delay ? delay * 2 : 2000);
      timer = setTimeout(() => void syncNow(), delay);
    }
  } finally {
    running = false;
    await store.refreshPending();
    store.setSyncing(false);
  }
}

export type TodoistTask = {
  id: string;
  content: string;
  description: string;
  priority: number;
  due: { date: string; string?: string } | null;
  labels: string[];
};

export let todoist: { status: "loading" | "ready" | "off" | "error"; tasks: TodoistTask[] } = { status: "loading", tasks: [] };

export async function pullTodoist() {
  try {
    const r = await fetch("/api/todoist", { credentials: "same-origin" });
    if (r.status === 503) todoist = { status: "off", tasks: [] };
    else if (!r.ok) todoist = { ...todoist, status: "error" };
    else todoist = { status: "ready", tasks: (await r.json()).tasks };
  } catch {
    todoist = { ...todoist, status: "error" };
  }
  store.bump();
}

export function retryTodoist() {
  todoist = { ...todoist, status: "loading" };
  store.bump();
  void pullTodoist();
}

let kickTimer: ReturnType<typeof setTimeout> | undefined;

export function startSync() {
  store.onKick = () => {
    clearTimeout(kickTimer);
    kickTimer = setTimeout(() => void syncNow(), 300);
  };
  const poll = () => {
    void syncNow();
    void pullTodoist();
  };
  window.addEventListener("online", poll);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && poll());
  setInterval(() => document.visibilityState === "visible" && poll(), 30_000);
  poll();
}
