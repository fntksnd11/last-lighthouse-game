/** Enemies that come for the lighthouse. */
export type EnemyType = 'wisp' | 'runner' | 'brute' | 'siren';

/** Everything the beam can touch: enemies plus oil barrels. */
export type EntityType = EnemyType | 'barrel';

export type GameState = 'menu' | 'playing' | 'paused' | 'waveBreak' | 'gameOver';
