export interface HighScore {
  score: number;
  wave: number;
  savedAt: Date;
}

export interface HighScoreRepository {
  findBest(): HighScore | null;
  save(record: HighScore): void;
}
