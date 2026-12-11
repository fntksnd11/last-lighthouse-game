import type { FlashEvent } from '../EventBus';
import type { GameContext } from '../GameContext';
import { MovingEntity } from './MovingEntity';

/** Anything the beam can hurt: ghosts and oil barrels. */
export abstract class LivingEntity extends MovingEntity {
  hp: number;
  maxHp: number;
  lit = false;
  /** The wave ends when no entity that blocks it is left. */
  readonly blocksWaveEnd: boolean = true;

  constructor(
    protected readonly world: GameContext,
    x: number,
    y: number,
    radius: number,
    speed: number,
    hp: number,
  ) {
    super(x, y, radius, speed);
    this.hp = hp;
    this.maxHp = hp;
  }

  override move(dt: number): void {
    this.steer(dt);
    super.move(dt);
  }

  /** Sets vx/vy for this frame. */
  protected abstract steer(dt: number): void;

  takeDamage(amount: number): void {
    if (this.dead) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.onDeath();
    }
  }

  /** Called by the game when the entity gets close to the island. */
  onIslandContact(): void {}

  /** Called by the game for every living entity when the lamp flashes. */
  onFlash(_event: FlashEvent): void {}

  protected onDeath(): void {}
}
