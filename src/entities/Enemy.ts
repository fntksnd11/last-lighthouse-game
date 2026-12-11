import type { FlashEvent } from '../EventBus';
import { MathUtils } from '../MathUtils';
import { LivingEntity } from './LivingEntity';

export abstract class Enemy extends LivingEntity {
  damage = 10;
  scoreValue = 10;
  color = '#ffffff';
  stunTimer = 0;

  update(dt: number): void {
    if (this.stunTimer > 0) {
      this.stunTimer -= dt;
      return;
    }
    super.update(dt);
  }

  /** By default an enemy swims straight to the island. A speed of 0 means it stays put. */
  protected steer(_dt: number): void {
    this.steerTowards(this.world.player.x, this.world.player.y);
  }

  override onFlash(event: FlashEvent): void {
    if (this.dead) return;
    if (MathUtils.distance(this.x, this.y, event.x, event.y) > event.radius + this.radius) return;
    this.stunTimer = 1.2;
    this.world.spawnParticles(this.x, this.y, '#ffffff', 3);
    this.takeDamage(1.5);
  }

  override onIslandContact(): void {
    this.dead = true;
    this.world.damagePlayer(this.damage);
    this.world.spawnParticles(this.x, this.y, this.color, 20);
  }

  protected override onDeath(): void {
    this.world.addScore(this.scoreValue);
    this.world.spawnParticles(this.x, this.y, this.color, 16);
    this.world.playSound('kill');
  }
}
