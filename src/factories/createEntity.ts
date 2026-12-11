import { Brute } from '../entities/Brute';
import type { LivingEntity } from '../entities/LivingEntity';
import { OilBarrel } from '../entities/OilBarrel';
import { Runner } from '../entities/Runner';
import { Siren } from '../entities/Siren';
import { Wisp } from '../entities/Wisp';
import type { GameContext } from '../GameContext';
import type { EntityType } from '../types';

type Creator = (world: GameContext, x: number, y: number) => LivingEntity;

// A new enemy type is one more line here (the compiler requires it).
const CREATORS: Record<EntityType, Creator> = {
  wisp: (world, x, y) => new Wisp(world, x, y),
  runner: (world, x, y) => new Runner(world, x, y),
  brute: (world, x, y) => new Brute(world, x, y),
  siren: (world, x, y) => new Siren(world, x, y),
  barrel: (world, x, y) => new OilBarrel(world, x, y),
};

export function createEntity(type: EntityType, world: GameContext, x: number, y: number): LivingEntity {
  return CREATORS[type](world, x, y);
}
