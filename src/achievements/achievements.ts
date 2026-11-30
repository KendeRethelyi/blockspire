import type { SaveData } from '../storage/persistence';

interface Achievement {
  id: string;
  earned: (save: SaveData) => boolean;
}

export const ACHIEVEMENTS = [
  { id: 'firstGame', earned: s => s.stats.totalGames >= 1 },
  { id: 'builder', earned: s => s.stats.totalBlocksPlaced >= 100 },
  { id: 'lineStarter', earned: s => s.stats.totalLinesCleared >= 1 },
  { id: 'lineCentury', earned: s => s.stats.totalLinesCleared >= 100 },
  { id: 'comboFour', earned: s => s.stats.bestCombo >= 4 },
  { id: 'cleanSlate', earned: s => s.stats.totalAllClears >= 1 },
  { id: 'gemCollector', earned: s => s.stats.totalGemsCollected >= 25 },
  { id: 'iceBreaker', earned: s => s.stats.totalIceShattered >= 10 },
  { id: 'crateBreaker', earned: s => s.stats.totalCratesBroken >= 10 },
  { id: 'bombSquad', earned: s => s.stats.totalBombsDefused >= 10 },
  { id: 'classicHigh', earned: s => s.stats.classicBest >= 1500 },
  { id: 'rushHigh', earned: s => s.stats.rushBest >= 2000 },
  { id: 'spireClimber', earned: s => s.highestUnlockedGlobalLevel >= 11 },
  { id: 'floorFinale', earned: s => s.highestUnlockedGlobalLevel >= 101 },
  { id: 'dailyFirst', earned: s => Object.keys(s.completedDates).length >= 1 },
  { id: 'dailyWeek', earned: s => s.bestDailyStreak >= 7 },
  { id: 'blitzSpeedster', earned: s => s.stats.blitzBest >= 2000 },
  { id: 'chainBreaker', earned: s => s.stats.totalLockedUnlocked >= 10 },
  { id: 'blasterMaster', earned: s => s.stats.totalBlastersTriggered >= 5 },
  { id: 'floorConqueror', earned: s => s.completedFloors.includes(2) },
] as const satisfies readonly Achievement[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

export function unlockAchievements(save: SaveData): string[] {
  const earned = ACHIEVEMENTS
    .filter(({ id, earned }) => !save.unlockedAchievements.includes(id) && earned(save))
    .map(({ id }) => id);
  save.unlockedAchievements.push(...earned);
  return earned;
}
