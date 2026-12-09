export type Priority = 1 | 2 | 3;

export interface Task {
  line: number;
  text: string;
  done: boolean;
  priority: Priority | null;
}

const TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\](.*)/;
export const MARK = /(^|\s)!([123])(?=\s|$)/;
const FENCE = /^\s{0,3}(```|~~~)/;

export function parseTasks(body: string): Task[] {
  const out: Task[] = [];
  let fence: string | null = null;
  body.split("\n").forEach((l, line) => {
    const f = FENCE.exec(l);
    if (f) {
      if (fence === null) fence = f[1];
      else if (fence === f[1]) fence = null;
      return;
    }
    if (fence) return;
    const m = TASK.exec(l);
    if (!m) return;
    const p = MARK.exec(m[2]);
    out.push({
      line,
      done: m[1] !== " ",
      priority: p ? (Number(p[2]) as Priority) : null,
      text: (p ? m[2].replace(MARK, "$1") : m[2]).replace(/\s+/g, " ").trim(),
    });
  });
  return out;
}

export const hasUrgent = (tasks: Task[]) => tasks.some((t) => !t.done && t.priority === 1);
