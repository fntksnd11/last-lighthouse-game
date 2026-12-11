import type { Player } from './model/Player';

/**
 * What entities are allowed to know about the game.
 * It is passed in through the constructor, so there is no global access point
 * and an entity can be tested with a small fake.
 */
export interface GameContext {
  readonly player: Player;
  addScore(points: number): void;
  damagePlayer(amount: number): void;
  spawnParticles(x: number, y: number, color: string, count: number): void;
  playSound(name: string): void;
}
