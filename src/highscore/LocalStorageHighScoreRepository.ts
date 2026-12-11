import { loadJson, saveJson } from '../storage';
import type { HighScore, HighScoreRepository } from './HighScore';

const STORAGE_KEY = 'last-lighthouse.highscore';

/** The record as it lies in localStorage. Older saves keep numbers as strings, so both are accepted. */
interface StoredHighScore {
  score: number | string;
  wave: number | string;
  savedAt: string;
}

export class LocalStorageHighScoreRepository implements HighScoreRepository {
  findBest(): HighScore | null {
    const stored = loadJson<StoredHighScore | null>(STORAGE_KEY, null);
    if (!stored) return null;
    return { score: Number(stored.score), wave: Number(stored.wave), savedAt: new Date(stored.savedAt) };
  }

  save(record: HighScore): void {
    const stored: StoredHighScore = {
      score: record.score,
      wave: record.wave,
      savedAt: record.savedAt.toISOString(),
    };
    saveJson(STORAGE_KEY, stored);
  }
}
