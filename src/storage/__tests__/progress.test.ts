import { describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS, unlockAchievements } from '../../achievements/achievements';
import { findAllValidPlacements } from '../../engine/board';
import { GameSession } from '../../engine/gameSession';
import type { GameSessionState } from '../../engine/types';
import { detectLanguage } from '../../i18n/translations';
import { isThemeUnlocked, THEME_IDS, THEMES } from '../../themes/themes';
import { createSave, exportSaveCode, getPlayerRank, importSaveCode, isDailyPlayable, loadSave, localDate, parseSave,
  recordFinish, recordMove, SAVE_KEY, updateDailyStreak, updateSessionSave } from '../persistence';

describe('save recovery', () => {
  it('defaults safely on invalid JSON and preserves an explicit language on valid saves', () => {
    expect(detectLanguage('de-AT')).toBe('de');
    expect(detectLanguage('en-GB')).toBe('en');
    expect(parseSave('{truncated', 'de')).toEqual(createSave('de'));
    expect(parseSave('{"version":99}', 'de')).toEqual(createSave('de'));
    const save = createSave('en');
    save.settings.soundEnabled = false;
    save.settings.activeTheme = 'accessible';
    expect(parseSave(JSON.stringify(save), 'de')).toEqual(save);
  });

  it('round-trips a Zen move and its undo history, and clears the slot when the run ends', () => {
    const save = createSave('en');
    const game = new GameSession({ mode: 'zen', seed: 96 });
    const initial = game.serialize();
    const anchor = findAllValidPlacements(game.state.board, game.state.tray[0]!)[0];
    const move = game.placePiece(0, anchor.row, anchor.col);
    recordMove(save, game.state, move);
    updateSessionSave(save, game);
    const parsed = parseSave(JSON.stringify(save), 'de');
    expect(parsed.stats.totalBlocksPlaced).toBe(move.placedCells.length);
    expect(parsed.stats.zenBest).toBe(game.state.score);
    expect(parsed.savedSessions.zen).toEqual(game.serialize());
    const resumed = GameSession.deserialize(parsed.savedSessions.zen!);
    expect(resumed.undoCount).toBe(1);
    expect(resumed.undo()).toBe(true);
    expect(resumed.serialize()).toEqual(initial);

    const terminal = GameSession.deserialize({
      ...game.serialize(), state: { ...game.state, status: 'lost', lossReason: 'no-placement' },
    });
    updateSessionSave(parsed, terminal);
    expect(parsed.savedSessions.zen).toBeUndefined();
  });

  it('drops stale Daily runs and malformed sessions independently of other save data', () => {
    const save = createSave('de');
    save.stats.classicBest = 1230;
    const day = '2026-11-30';
    updateSessionSave(save, new GameSession({ mode: 'daily', date: day }));
    updateSessionSave(save, new GameSession({ mode: 'classic', seed: 42 }));
    updateSessionSave(save, new GameSession({ mode: 'rush', seed: 93 }));
    const raw = JSON.parse(JSON.stringify(save));
    raw.savedSessions.rush.state.board[0][0] = { kind: 'unknown', color: 1 };
    const parsed = parseSave(JSON.stringify(raw), 'en', '2026-12-01');
    expect(parsed.stats.classicBest).toBe(1230);
    expect(parsed.settings.language).toBe('de');
    expect(Object.keys(parsed.savedSessions)).toEqual(['classic']);
    expect(parseSave(JSON.stringify(save), 'en', day).savedSessions.daily).toEqual(save.savedSessions.daily);
  });
});

describe('progression and unlocks', () => {
  it('awards best stars and unlocks the following floor without regressing on replay', () => {
    const save = createSave('en');
    const game = new GameSession({ mode: 'tower', floor: 1, levelInFloor: 100 });
    const won: GameSessionState = { ...game.state, status: 'won', stars: 3 };
    recordFinish(save, won);
    recordFinish(save, { ...won, stars: 2 });
    expect(save.highestUnlockedGlobalLevel).toBe(101);
    expect(save.levelStars[100]).toBe(3);
    expect(save.stats.totalGames).toBe(2);
    expect(unlockAchievements(save)).toContain('floorFinale');
    expect(unlockAchievements(save)).toEqual([]);
  });

  it('keeps a streak through yesterday, handles month boundaries, and retains the best after a break', () => {
    const save = createSave('en');
    for (const date of ['2026-01-30', '2026-01-31', '2026-02-01']) {
      const game = new GameSession({ mode: 'daily', date });
      recordFinish(save, { ...game.state, status: 'won', score: 500, stars: 2 }, date);
      recordFinish(save, { ...game.state, status: 'won', score: 450, stars: 2 }, date);
    }
    expect(save.completedDates['2026-02-01'].score).toBe(500);
    updateDailyStreak(save, '2026-02-02');
    expect(save.dailyStreak).toBe(3);
    updateDailyStreak(save, '2026-02-03');
    expect(save.dailyStreak).toBe(0);
    expect(save.bestDailyStreak).toBe(3);
  });

  it('requires the exact unlock thresholds and accepts either path for each theme', () => {
    const save = createSave('en');
    expect(THEME_IDS.filter(id => isThemeUnlocked(id, save))).toEqual(['midnight', 'accessible']);
    const alternatives = [
      { id: 'woodcraft', level: 11, stat: 'classicBest', amount: 1500 },
      { id: 'arctic', level: 51, stat: 'totalLinesCleared', amount: 100 },
      { id: 'retro', level: Infinity, stat: 'bestCombo', amount: 4 },
      { id: 'retro', level: Infinity, stat: 'rushBest', amount: 2000 },
    ] as const;
    for (const { id, level, stat, amount } of alternatives) {
      const progress = createSave('en');
      progress.stats[stat] = amount - 1;
      if (Number.isFinite(level)) progress.highestUnlockedGlobalLevel = level - 1;
      expect(isThemeUnlocked(id, progress)).toBe(false);
      progress.stats[stat]++;
      expect(isThemeUnlocked(id, progress)).toBe(true);
      if (Number.isFinite(level)) {
        progress.stats[stat] = 0;
        progress.highestUnlockedGlobalLevel = level;
        expect(isThemeUnlocked(id, progress)).toBe(true);
      }
    }
    save.highestUnlockedGlobalLevel = 25;
    expect(isThemeUnlocked('sakura', save)).toBe(false);
    save.highestUnlockedGlobalLevel = 26;
    expect(isThemeUnlocked('sakura', save)).toBe(true);
    save.highestUnlockedGlobalLevel = 1;
    save.completedDates['2026-11-30'] = { score: 500, moves: 7, stars: 1 };
    expect(isThemeUnlocked('sakura', save)).toBe(true);
    for (const id of THEME_IDS) {
      expect(THEMES[id].canvas.blocks).toHaveLength(7);
      expect(THEMES[id].canvas.gems).toHaveLength(4);
    }
  });
});

describe('archive and player progression', () => {
  function winDaily(save: ReturnType<typeof createSave>, date: string, today: string, stars: 1 | 2 | 3 = 2): void {
    const game = new GameSession({ mode: 'daily', date });
    recordFinish(save, { ...game.state, status: 'won', stars, score: 500, moves: 12 }, today);
  }

  it('lets the current month fill its calendar without extending the live streak retroactively', () => {
    const save = createSave('en');
    const today = '2026-11-30';
    expect(isDailyPlayable('2026-11-01', today)).toBe(true);
    expect(isDailyPlayable('2026-10-31', today)).toBe(false);
    expect(isDailyPlayable('2026-11-31', today)).toBe(false);
    expect(isDailyPlayable('2026-11-30', '2026-11-29')).toBe(false);
    winDaily(save, '2026-11-27', '2026-11-27');
    winDaily(save, '2026-11-29', '2026-11-29');
    winDaily(save, '2026-11-28', today);
    expect(save.completedDates['2026-11-28']).toEqual({ score: 500, stars: 2, moves: 12 });
    expect(save).toMatchObject({ dailyStreak: 1, bestDailyStreak: 1, archiveOnlyDates: ['2026-11-28'] });
    winDaily(save, '2026-11-29', today, 3);
    winDaily(save, today, today);
    expect(save).toMatchObject({ dailyStreak: 2, bestDailyStreak: 2 });
    expect(save.completedDates['2026-11-29'].stars).toBe(3);
    updateSessionSave(save, new GameSession({ mode: 'daily', date: '2026-11-22' }));
    const loaded = parseSave(JSON.stringify(save), 'en', today);
    expect(loaded.savedSessions.daily?.state.level?.daily?.date).toBe('2026-11-22');
    expect(loaded).toMatchObject({ dailyStreak: 2, bestDailyStreak: 2, archiveOnlyDates: ['2026-11-28'] });
  });

  it('awards each floor trophy once and ranks eight ascending thresholds from earned progress', () => {
    const save = createSave('en');
    expect(getPlayerRank(save)).toEqual({ id: 'novice', level: 1, points: 0, nextThreshold: 50, progress: 0 });
    const ranks = [0, 50, 150, 350, 700, 1200, 2000, 3500].map(lines => {
      save.stats.totalLinesCleared = lines;
      return getPlayerRank(save);
    });
    expect(ranks.map(rank => rank.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(ranks.map(rank => rank.id)).size).toBe(8);
    expect(ranks[7]).toMatchObject({ nextThreshold: null, progress: 1 });
    save.stats.totalLinesCleared = 0;
    for (const floor of [2, 1, 2]) {
      const game = new GameSession({ mode: 'tower', floor, levelInFloor: 100 });
      recordFinish(save, { ...game.state, status: 'won', stars: 3 });
    }
    winDaily(save, '2026-11-30', '2026-11-30');
    save.unlockedAchievements = ['firstGame'];
    expect(save.completedFloors).toEqual([1, 2]);
    expect(getPlayerRank(save)).toMatchObject({ level: 3, points: 234, nextThreshold: 350, progress: 0.42 });
    expect(unlockAchievements(save)).toContain('floorConqueror');
  });

  it('keeps the five highest finished runs in each endless mode and awards the new achievements', () => {
    const save = createSave('en');
    const today = '2026-11-30';
    for (const mode of ['classic', 'rush', 'blitz', 'zen'] as const) {
      const game = new GameSession({ mode, seed: 19 });
      recordFinish(save, game.state, today);
      for (const score of [2000, 700, 900, 500, 800, 1600, 300]) {
        recordFinish(save, { ...game.state, status: 'lost', score, bestCombo: 3, linesCleared: 7 }, today);
      }
      expect(save.topRuns[mode]).toEqual([2000, 1600, 900, 800, 700].map(score => ({ score, date: today, bestCombo: 3, lines: 7 })));
    }
    expect(save.stats.totalGames).toBe(28);
    expect(save.stats.blitzBest).toBe(2000);
    expect(ACHIEVEMENTS).toHaveLength(20);
    const game = new GameSession({ mode: 'classic', seed: 9 });
    const anchor = findAllValidPlacements(game.state.board, game.state.tray[0]!)[0];
    const initial = game.placePiece(0, anchor.row, anchor.col);
    const pos = { row: 0, col: 0 };
    recordMove(save, game.state, { ...initial, unlockedCells: Array(9).fill(pos), triggeredBlasters: Array(4).fill(pos) });
    expect(unlockAchievements(save)).toContain('blitzSpeedster');
    expect(save.unlockedAchievements).not.toContain('chainBreaker');
    expect(save.unlockedAchievements).not.toContain('blasterMaster');
    recordMove(save, game.state, { ...initial, unlockedCells: [pos], triggeredBlasters: [pos] });
    expect(unlockAchievements(save)).toEqual(['chainBreaker', 'blasterMaster']);
  });
});

describe('offline backup', () => {
  it('round-trips v2 settings, scores, archive, ranked history, Unicode, and an active Blitz timer', () => {
    const save = createSave('de');
    save.stats.blitzBest = 2000;
    save.settings.touchLift = 'high';
    save.settings.tutorialSeen = true;
    save.highestUnlockedGlobalLevel = 701;
    save.levelStars[200] = 3;
    save.completedFloors = [2];
    const today = localDate();
    save.completedDates[today] = { score: 450, moves: 9, stars: 1 };
    updateDailyStreak(save, today);
    save.topRuns.blitz.push({ score: 2000, bestCombo: 5, lines: 15, date: today });
    const blitz = new GameSession({ mode: 'blitz', seed: 3 });
    blitz.tick(579.25);
    updateSessionSave(save, blitz, { baseline: 1200, celebrated: true });
    updateSessionSave(save, new GameSession({ mode: 'tower', floor: 7, levelInFloor: 100 }));
    unlockAchievements(save);
    const code = exportSaveCode(save);
    expect(code).toMatch(/^BLOCKSPIRE-V2:[A-Za-z0-9+/]+=*\.[a-f0-9]{8}$/);
    expect(importSaveCode(` ${code}\n`)).toEqual({ ok: true, save });
    expect(importSaveCode('missing-prefix')).toEqual({ ok: false, reason: 'format' });
    expect(importSaveCode('BLOCKSPIRE-V2:<invalid>')).toEqual({ ok: false, reason: 'format' });
    expect(importSaveCode(code.replace('-V2:', '-V3:'))).toEqual({ ok: false, reason: 'unsupported' });
    expect(importSaveCode(code.slice(0, -1) + (code.endsWith('0') ? '1' : '0'))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('rejects checksummed data with malformed nested fields or invalid UTF-8', () => {
    const save = createSave('en');
    updateSessionSave(save, new GameSession({ mode: 'blitz', seed: 1 }));
    const sign = (payload: Buffer) => {
      let hash = 0x811c9dc5;
      for (const byte of payload) hash = Math.imul(hash ^ byte, 0x01000193);
      return `BLOCKSPIRE-V2:${payload.toString('base64')}.${(hash >>> 0).toString(16).padStart(8, '0')}`;
    };
    const invalidSaves = [
      { ...save, stats: { ...save.stats, blitzBest: -1 } },
      { ...save, topRuns: { ...save.topRuns, rush: [{ date: '2026-02-29', score: 4, bestCombo: 0, lines: 0 }] } },
      { ...save, savedSessions: { blitz: { ...save.savedSessions.blitz,
        state: { ...save.savedSessions.blitz!.state, timeLeftMs: 150_001 } } } },
      { ...save, savedSessions: { blitz: { ...save.savedSessions.blitz,
        runBest: { baseline: -1, celebrated: true } } } },
      { ...save, settings: { ...save.settings, touchLift: 'invalid' } },
      { ...save, version: 1 },
    ];
    for (const invalid of invalidSaves) {
      expect(importSaveCode(sign(Buffer.from(JSON.stringify(invalid))))).toEqual({ ok: false, reason: 'corrupt' });
    }
    expect(importSaveCode(sign(Buffer.from([0xc0, 0x80])))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('loads the v1 storage key, migrates progress and legacy undo history, and writes v2', () => {
    const oldZen = new GameSession({ mode: 'zen', seed: 1 });
    const { row, col } = findAllValidPlacements(oldZen.state.board, oldZen.state.tray[0]!)[0];
    oldZen.placePiece(0, row, col);
    const legacyJson = JSON.stringify({
      version: 1, settings: { language: 'de', hapticsEnabled: false }, stats: { zenBest: 240, totalLinesCleared: 75 },
      highestUnlockedGlobalLevel: 201, levelStars: { 100: 2, 200: 3 }, unlockedAchievements: ['floorFinale'],
      completedDates: { '2026-11-10': { stars: 2, score: 700, moves: 10 } }, bestDailyStreak: 4,
      savedSessions: { zen: oldZen.serialize() },
    }, (key, value) => ['timeLeftMs', 'totalTimeBonusMs', 'unlockedCount'].includes(key) ? undefined : value);
    const storage = new Map([['blockspire_save_v1', legacyJson]]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value) });
    try {
      const save = loadSave();
      expect(save).toMatchObject({ version: 2, completedFloors: [1, 2], bestDailyStreak: 4, archiveOnlyDates: [],
        settings: { language: 'de', touchLift: 'normal', tutorialSeen: false, hapticsEnabled: false },
        stats: { zenBest: 240, blitzBest: 0, totalLockedUnlocked: 0, totalBlastersTriggered: 0 },
      });
      expect(save.savedSessions.zen).toEqual(oldZen.serialize());
      expect(GameSession.deserialize(save.savedSessions.zen!).undo()).toBe(true);
      expect(JSON.parse(storage.get(SAVE_KEY)!)).toEqual(save);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
