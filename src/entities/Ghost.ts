import { hexToRgba } from '../format';
import { Enemy } from './Enemy';

/** A ghost with a wavy tail and two eyes. Subclasses only tune the numbers and add details. */
export abstract class Ghost extends Enemy {
  /** Milliseconds per animation unit: smaller is faster. */
  protected readonly animationPeriod: number = 160;
  /** Eye radius as a fraction of the body radius. */
  protected readonly eyeRadius: number = 0.18;

  draw(ctx: CanvasRenderingContext2D): void {
    const r = this.radius;
    const alpha = 0.35 + 0.65 * (this.hp / this.maxHp);
    const time = performance.now() / this.animationPeriod;

    // glow
    const glow = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, r * 2.4);
    glow.addColorStop(0, hexToRgba(this.color, 0.35 * alpha));
    glow.addColorStop(1, hexToRgba(this.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(this.x, this.y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    // body with a wavy tail
    const flicker = this.lit && Math.sin(time * 6) > 0;
    ctx.fillStyle = flicker ? '#ffffff' : hexToRgba(this.color, alpha);
    ctx.beginPath();
    ctx.arc(this.x, this.y, r, Math.PI, 0);
    for (let i = 0; i <= 4; i++) {
      const tx = this.x + r - (i * 2 * r) / 4;
      const ty = this.y + r * 0.9 + Math.sin(time + i * 1.7) * r * 0.18;
      ctx.lineTo(tx, ty);
    }
    ctx.closePath();
    ctx.fill();

    // eyes
    ctx.fillStyle = '#0b1a2e';
    ctx.beginPath();
    ctx.arc(this.x - r * 0.35, this.y - r * 0.1, r * this.eyeRadius, 0, Math.PI * 2);
    ctx.moveTo(this.x + r * (0.35 + this.eyeRadius), this.y - r * 0.1);
    ctx.arc(this.x + r * 0.35, this.y - r * 0.1, r * this.eyeRadius, 0, Math.PI * 2);
    ctx.fill();

    this.drawDetails(ctx);
  }

  protected drawDetails(_ctx: CanvasRenderingContext2D): void {}
}
