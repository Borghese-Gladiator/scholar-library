import * as Y from "yjs";
import { DUE, parseTask, type Repeat, type Task } from "./tasks";

export function toB64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b: string): Uint8Array {
  const s = atob(b);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

export function applyTextDiff(t: Y.Text, next: string, origin?: unknown) {
  const prev = t.toString();
  if (prev === next) return;
  const max = Math.min(prev.length, next.length);
  let s = 0;
  while (s < max && prev[s] === next[s]) s++;
  let e = 0;
  while (e < max - s && prev[prev.length - 1 - e] === next[next.length - 1 - e]) e++;
  const doc = t.doc!;
  doc.transact(() => {
    const del = prev.length - s - e;
    if (del > 0) t.delete(s, del);
    const ins = next.slice(s, next.length - e);
    if (ins) t.insert(s, ins);
  }, origin);
}

export function linkOnPaste(selected: string, pasted: string): string | null {
  const url = pasted.trim();
  if (!selected || /[\n\r]/.test(selected) || !/^https?:\/\/\S+$/.test(url)) return null;
  return `[${selected}](${url})`;
}

export function toggleTask(body: string, line: number): string | null {
  const lines = body.split("\n");
  const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/.exec(lines[line] ?? "");
  if (!m) return null;
  lines[line] = m[1] + (m[2] === " " ? "x" : " ") + m[3] + lines[line].slice(m[0].length);
  return lines.join("\n");
}

function step(x: Date, { every, unit }: Repeat): Date {
  const y = x.getUTCFullYear(), m = x.getUTCMonth(), d = x.getUTCDate();
  if (unit === "day" || unit === "week") return new Date(Date.UTC(y, m, d + (unit === "week" ? 7 : 1) * every));
  if (unit === "weekday") {
    let out = x;
    for (let i = 0; i < every; i++) {
      do out = new Date(out.getTime() + 864e5);
      while (out.getUTCDay() % 6 === 0);
    }
    return out;
  }
  const to = m + (unit === "month" ? every : 12 * every);
  return new Date(Date.UTC(y, to, Math.min(d, new Date(Date.UTC(y, to + 1, 0)).getUTCDate())));
}

export function nextDue(date: string, repeat: Repeat, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  let next = new Date(Date.UTC(y, m - 1, d));
  do next = step(next, repeat);
  while (next.toISOString().slice(0, 10) <= today);
  return next.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function datesIn(t: Task, from: string, to: string): string[] {
  if (t.done || !t.date) return [];
  if (!t.repeat) return t.date >= from && t.date <= to ? [t.date] : [];
  const out: string[] = [];
  for (let d = t.date < from ? nextDue(t.date, t.repeat, addDays(from, -1)) : t.date; d <= to; d = nextDue(d, t.repeat, d)) out.push(d);
  return out;
}

export function completeTask(body: string, line: number, today: string): string | null {
  const lines = body.split("\n");
  const t = parseTask(lines[line] ?? "");
  if (!t?.repeat || !t.date || t.done) return toggleTask(body, line);
  const next = nextDue(t.date, t.repeat, today);
  lines[line] = lines[line].replace(DUE, (m) => m.replace(t.date!, next));
  return lines.join("\n");
}

export function sniffImageType(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

export const imageRef = (hash: string) => `![](folio://sha256-${hash})`;

export async function sha256(buf: BufferSource) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
