import * as Y from "yjs";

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
