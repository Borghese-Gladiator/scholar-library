const W = 13;
const C = 5;

export const fmtHlc = (wall: number, counter: number, device: string) =>
  `${String(wall).padStart(W, "0")}-${String(counter).padStart(C, "0")}-${device}`;

export function parseHlc(h: string) {
  return {
    wall: Number(h.slice(0, W)),
    counter: Number(h.slice(W + 1, W + 1 + C)),
    device: h.slice(W + C + 2),
  };
}

export const hlcWall = (h: string) => (h ? parseHlc(h).wall : 0);

export class Hlc {
  constructor(
    public device: string,
    public wall = 0,
    public counter = 0,
  ) {}

  next(now = Date.now()) {
    if (now > this.wall) {
      this.wall = now;
      this.counter = 0;
    } else {
      this.counter++;
    }
    return fmtHlc(this.wall, this.counter, this.device);
  }

  observe(h: string) {
    const p = parseHlc(h);
    if (p.wall > this.wall || (p.wall === this.wall && p.counter > this.counter)) {
      this.wall = p.wall;
      this.counter = p.counter;
    }
  }
}
