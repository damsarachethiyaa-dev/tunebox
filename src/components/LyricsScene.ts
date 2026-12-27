/**
 * The moving picture behind the words: drifting lights, rings that open from each sung word and
 * bars that jump with the voice. All on one canvas, dim enough that the text always wins.
 */
interface Light {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
}
interface Ring {
  x: number;
  y: number;
  age: number;
  reach: number;
}
const BARS = 48;
const LIGHTS = 46;
const RING_SEC = 1.1;

export class LyricsScene {
  private pen: CanvasRenderingContext2D;
  private lights: Light[];
  private rings: Ring[] = [];
  private bars = new Float32Array(BARS);
  private aims = new Float32Array(BARS);
  private frame = 0;
  private last = 0;
  private push = 0;
  private scale = 1;
  private watcher: ResizeObserver;
  color = '#ffffff';

  constructor(private canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext('2d')!;
    this.lights = Array.from({ length: LIGHTS }, () => ({
      x: Math.random(), y: Math.random(), size: 1 + Math.random() * 3.2, speed: 0.012 + Math.random() * 0.045, phase: Math.random() * 6.28,
    }));
    // As many dots as the screen really has, so the lights and rings have sharp edges
    const fit = () => {
      this.scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(canvas.clientWidth * this.scale);
      canvas.height = Math.round(canvas.clientHeight * this.scale);
    };
    this.watcher = new ResizeObserver(fit);
    this.watcher.observe(canvas);
    fit();
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.draw);
  }

  /** A word starts, at a point on the screen; `power` 0 to 1 */
  word(clientX: number, clientY: number, power: number) {
    const box = this.canvas.getBoundingClientRect();
    if (this.rings.length < 10) this.rings.push({ x: clientX - box.left, y: clientY - box.top, age: 0, reach: 0.35 + power });
    // The bars nearest the word jump highest
    const at = ((clientX - box.left) / box.width) * BARS;
    for (let i = 0; i < BARS; i++) {
      const near = Math.exp(-(((i - at) / 7) ** 2));
      this.aims[i] = Math.min(1, this.aims[i] + (0.25 + power * 0.6) * (0.3 + near) * (0.6 + Math.random() * 0.7));
    }
  }

  /** A new text takes over: everything surges upward for a moment */
  surge() {
    this.push = 1;
  }

  private draw = (now: number) => {
    const step = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const { pen, canvas } = this;
    const [width, height] = [canvas.width / this.scale, canvas.height / this.scale];
    pen.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.fillStyle = this.color;
    pen.strokeStyle = this.color;
    this.push *= 1 - 2.4 * step;

    // Mirrored bars along the bottom
    const wide = width / BARS;
    for (let i = 0; i < BARS; i++) {
      this.bars[i] += (this.aims[i] - this.bars[i]) * Math.min(1, 16 * step);
      this.aims[i] *= 1 - 3.2 * step;
      const tall = 4 + (this.bars[i] + 0.06 * Math.sin(now / 700 + i * 0.6) + 0.06) * height * 0.2;
      pen.globalAlpha = 0.16 + this.bars[i] * 0.3;
      pen.fillRect(i * wide + wide * 0.2, height - tall, wide * 0.6, tall);
    }

    for (const light of this.lights) {
      light.y -= (light.speed + this.push * 0.55) * step;
      if (light.y < -0.03) light.y = 1.03;
      const sway = Math.sin(now / 1900 + light.phase) * 0.012;
      pen.globalAlpha = 0.14 + 0.2 * (0.5 + 0.5 * Math.sin(now / 800 + light.phase));
      pen.beginPath();
      // Stretched into streaks while everything surges
      pen.ellipse((light.x + sway) * width, light.y * height, light.size, light.size * (1 + this.push * 16), 0, 0, 6.29);
      pen.fill();
    }

    this.rings = this.rings.filter((ring) => (ring.age += step) < RING_SEC);
    for (const ring of this.rings) {
      const p = ring.age / RING_SEC;
      pen.globalAlpha = 0.3 * (1 - p) ** 2;
      pen.lineWidth = 1 + 7 * (1 - p);
      pen.beginPath();
      pen.arc(ring.x, ring.y, (1 - (1 - p) ** 3) * ring.reach * Math.min(width, height) * 0.5, 0, 6.29);
      pen.stroke();
    }
    pen.globalAlpha = 1;
    this.frame = requestAnimationFrame(this.draw);
  };

  stop() {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
  }
}
