import { CENTER_X, WIDTH } from '../config';
import type { GameContext } from '../GameContext';
import { LivingEntity } from './LivingEntity';

const OIL_PER_BARREL = 25;

// Barrels drift across the sea and react to the beam, but they are not enemies:
// no damage, no score, and the flash does not affect them.
export class OilBarrel extends LivingEntity {
  override readonly blocksWaveEnd = false;
  private readonly direction: number;
  private bob = Math.random() * Math.PI * 2;

  constructor(world: GameContext, x: number, y: number) {
    super(world, x, y, 12, 36, 0.6);
    this.direction = x < CENTER_X ? 1 : -1;
  }

  update(dt: number): void {
    super.update(dt);
    if (this.x < -40 || this.x > WIDTH + 40) this.dead = true;
  }

  protected steer(dt: number): void {
    this.bob += dt * 2;
    this.vx = this.direction * this.speed;
    this.vy = Math.sin(this.bob) * 10;
  }

  // the beam "kills" a barrel by pulling it in
  protected override onDeath(): void {
    this.world.player.refillOil(OIL_PER_BARREL);
    this.world.spawnParticles(this.x, this.y, '#ffcf6b', 14);
    this.world.playSound('barrel');
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(Math.sin(this.bob) * 0.25);
    ctx.fillStyle = this.lit ? '#e8b46a' : '#c8893a';
    ctx.beginPath();
    ctx.roundRect(-9, -12, 18, 24, 4);
    ctx.fill();
    ctx.fillStyle = '#6b4520';
    ctx.fillRect(-9, -7, 18, 3);
    ctx.fillRect(-9, 4, 18, 3);
    ctx.restore();

    const progress = 1 - this.hp / this.maxHp;
    if (progress > 0) {
      ctx.strokeStyle = '#ffcf6b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 19, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
    }
  }
}
