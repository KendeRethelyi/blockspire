import { hasAnyValidPlacement } from '../engine/board';
import { BLITZ_MAX_MS, GameSession, RUSH_FEVER_CAPACITY } from '../engine/gameSession';
import { LEVELS_PER_FLOOR } from '../engine/tower';
import { BOARD_SIZE } from '../engine/types';
import type { Board, EndlessMode, GameMode, GameSessionState, MoveResult, SerializedSession, TrayPiece } from '../engine/types';
import { THEME_IDS, isThemeUnlocked } from '../themes/themes';
import type { ThemeId } from '../themes/themes';
import { ACHIEVEMENTS } from '../achievements/achievements';
import { dailyCopy, detectLanguage } from '../i18n/translations';
import type { Language } from '../i18n/translations';
import type { TouchLift } from '../renderer/geometry';

export const SAVE_KEY = 'blockspire_save_v2';
const LEGACY_SAVE_KEY = 'blockspire_save_v1';
export const MODES = ['classic', 'tower', 'daily', 'rush', 'blitz', 'zen'] as const satisfies readonly GameMode[];
const BEST_KEYS = { classic: 'classicBest', rush: 'rushBest', blitz: 'blitzBest', zen: 'zenBest' } as const;
export const ENDLESS_MODES = ['classic', 'rush', 'blitz', 'zen'] as const;
export const isEndlessMode = (mode: GameMode): mode is EndlessMode => Object.hasOwn(BEST_KEYS, mode);

export interface Settings {
  language: Language;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  colorblindSymbols: boolean;
  activeTheme: ThemeId;
  touchLift: TouchLift;
  tutorialSeen: boolean;
}

const EMPTY_STATS = {
  classicBest: 0, rushBest: 0, blitzBest: 0, zenBest: 0, totalGames: 0, totalLinesCleared: 0,
  totalBlocksPlaced: 0, bestCombo: 0, totalAllClears: 0, totalGemsCollected: 0,
  totalBombsDefused: 0, totalIceShattered: 0, totalCratesBroken: 0, totalBlastersTriggered: 0, totalLockedUnlocked: 0,
};

export type Stats = typeof EMPTY_STATS;
export type Stars = 1 | 2 | 3;
interface DailyResult { score: number; stars: Stars; moves: number }
export interface RunRecord { score: number; bestCombo: number; lines: number; date: string }
export interface RunBest { baseline: number; celebrated: boolean }
interface SavedSession extends SerializedSession { runBest?: RunBest }

export interface SaveData {
  version: 2;
  settings: Settings;
  stats: Stats;
  highestUnlockedGlobalLevel: number;
  levelStars: Record<number, Stars>;
  levelBestScores: Record<number, number>;
  completedDates: Record<string, DailyResult>;
  archiveOnlyDates: string[];
  dailyBestScores: Record<string, number>;
  dailyStreak: number;
  bestDailyStreak: number;
  savedSessions: Partial<Record<GameMode, SavedSession>>;
  unlockedAchievements: string[];
  completedFloors: number[];
  topRuns: Record<EndlessMode, RunRecord[]>;
}

export function createSave(language = detectLanguage()): SaveData {
  return {
    version: 2, settings: {
      language, soundEnabled: true, hapticsEnabled: true, colorblindSymbols: false, activeTheme: 'midnight',
      touchLift: 'normal', tutorialSeen: false,
    },
    stats: { ...EMPTY_STATS }, highestUnlockedGlobalLevel: 1, levelStars: {}, levelBestScores: {},
    completedDates: {}, archiveOnlyDates: [], dailyBestScores: {},
    dailyStreak: 0, bestDailyStreak: 0, savedSessions: {}, unlockedAchievements: [],
    completedFloors: [], topRuns: { classic: [], rush: [], blitz: [], zen: [] },
  };
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const count = (value: unknown): number => isCount(value) ? value : 0;
const isStars = (value: unknown): value is Stars => value === 1 || value === 2 || value === 3;

export function localDate(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

function calendarDay(date: string): number {
  const parsed = new Date(date + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date
    ? +parsed / 86_400_000 : NaN;
}

export function isDailyPlayable(date: string, today = localDate()): boolean {
  return date.slice(0, 7) === today.slice(0, 7) && date <= today && Number.isFinite(calendarDay(date));
}

export function updateDailyStreak(save: SaveData, today = localDate()): void {
  let day = calendarDay(today);
  let streak = 0;
  const archiveDates = new Set(save.archiveOnlyDates);
  const completedOnTime = (date: string) => save.completedDates[date] !== undefined && !archiveDates.has(date);
  if (!completedOnTime(today)) day--;
  while (Number.isFinite(day) && completedOnTime(new Date(day * 86_400_000).toISOString().slice(0, 10))) {
    streak++;
    day--;
  }
  save.dailyStreak = streak;
  save.bestDailyStreak = Math.max(save.bestDailyStreak, streak);
}

const hasOnlyKeys = (value: Record<string, unknown>, keys: string): boolean => {
  const allowed = keys.split(' ');
  return Object.keys(value).every(key => allowed.includes(key));
};

function isBoard(value: unknown): value is Board {
  return Array.isArray(value) && value.length === BOARD_SIZE && value.every(row =>
    Array.isArray(row) && row.length === BOARD_SIZE && row.every(cell => {
      if (cell === null) return true;
      const tile = object(cell);
      const { color, kind, gemColor, hp, timer } = tile;
      if (kind === 'stone') return hasOnlyKeys(tile, 'kind');
      if (!isCount(color) || color > 6) return false;
      switch (kind) {
        case 'normal':
        case 'locked':
        case 'blaster': return hasOnlyKeys(tile, 'kind color');
        case 'gem': return isCount(gemColor) && gemColor < 4 && hasOnlyKeys(tile, 'kind color gemColor');
        case 'ice':
        case 'crate': return (hp === 1 || hp === 2) && hasOnlyKeys(tile, 'kind color hp');
        case 'bomb': return isCount(timer) && timer > 0 && hasOnlyKeys(tile, 'kind color timer');
        default: return false;
      }
    }));
}

function validSnapshot(value: unknown, mode: GameMode, legacy: boolean): boolean {
  const snapshot = object(value);
  const state = object(snapshot.state);
  if (!isCount(snapshot.rngState) || snapshot.rngState > 0xffffffff ||
    !hasOnlyKeys(state, 'mode status board tray level score moves linesCleared collectedGems shatteredIce brokenCrates unlockedCount timeLeftMs totalTimeBonusMs combo bestCombo turnsSinceClear rotatedThisTray feverCharge lossReason stars') ||
    state.mode !== mode || state.status !== 'playing' || !isBoard(state.board)) return false;
  if (!Array.isArray(state.tray) || state.tray.length !== 3 || state.tray.every(piece => piece === null)) return false;
  for (const entry of state.tray) {
    if (entry === null) continue;
    const piece = object(entry);
    const definition = object(piece.definition);
    const { cells, id, tier, weight } = definition;
    if (!hasOnlyKeys(piece, 'color definition gemOverlay') || !hasOnlyKeys(definition, 'cells id tier weight') ||
      !isCount(piece.color) || piece.color > 6 || typeof id !== 'string' || !id.length || id.length > 64 ||
      (tier !== 1 && tier !== 2 && tier !== 3) || !isCount(weight) || weight === 0 || !Array.isArray(cells) ||
      cells.length < 1 || cells.length > BOARD_SIZE ** 2 || new Set(cells.map(offset => JSON.stringify(offset))).size !== cells.length ||
      !cells.every(offset => Array.isArray(offset) && offset.length === 2 && offset.every(n => isCount(n) && n < BOARD_SIZE))) return false;
    if (piece.gemOverlay !== undefined) {
      const overlay = object(piece.gemOverlay);
      const { cellIndex, gemColor } = overlay;
      if (!hasOnlyKeys(overlay, 'cellIndex gemColor') || !isCount(cellIndex) || cellIndex >= cells.length ||
        !isCount(gemColor) || gemColor > 3) return false;
    }
  }
  if (!state.tray.some(piece => piece !== null && hasAnyValidPlacement(state.board as Board, piece as TrayPiece))) return false;
  const numeric = ['score', 'moves', 'linesCleared', 'shatteredIce', 'brokenCrates', 'combo', 'bestCombo', 'turnsSinceClear', 'feverCharge'];
  if (!numeric.every(key => isCount(state[key])) || typeof state.rotatedThisTray !== 'boolean' ||
    Number(state.feverCharge) > RUSH_FEVER_CAPACITY ||
    state.stars !== 0 || state.lossReason !== null || !state.collectedGems ||
    typeof state.collectedGems !== 'object' || Array.isArray(state.collectedGems) ||
    !Object.entries(object(state.collectedGems)).every(([key, amount]) => /^[0-3]$/.test(key) && isCount(amount))) return false;
  if ((!legacy || state.unlockedCount !== undefined) && !isCount(state.unlockedCount)) return false;
  if (mode === 'blitz') {
    if (typeof state.timeLeftMs !== 'number' || !(state.timeLeftMs > 0 && state.timeLeftMs <= BLITZ_MAX_MS) ||
      typeof state.totalTimeBonusMs !== 'number' || !Number.isFinite(state.totalTimeBonusMs) || state.totalTimeBonusMs < 0) return false;
  } else if ((state.timeLeftMs !== null && !(legacy && state.timeLeftMs === undefined)) ||
    state.totalTimeBonusMs !== (legacy && state.totalTimeBonusMs === undefined ? undefined : 0)) return false;
  if (mode !== 'tower' && mode !== 'daily') return state.level === null;
  const level = object(state.level);
  if (!hasOnlyKeys(level, 'initialBoard seed objectives moveLimit difficulty tower daily') ||
    !isBoard(level.initialBoard) || !isCount(level.seed) || level.seed > 0xffffffff || !Array.isArray(level.objectives) ||
    level.objectives.length === 0 || (level.moveLimit !== undefined && (!isCount(level.moveLimit) || level.moveLimit === 0))) return false;
  const difficulty = object(level.difficulty);
  const weights = difficulty.tierWeights;
  if (!Array.isArray(weights) || weights.length !== 3 || !weights.every((n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0) || !weights.some(n => n > 0) ||
    !Number.isFinite(weights[0] + weights[1] + weights[2]) ||
    !hasOnlyKeys(difficulty, 'tierWeights')) return false;
  for (const entry of level.objectives) {
    const goal = object(entry);
    const { type, target, gemColor } = goal;
    if (!hasOnlyKeys(goal, type === 'gems' ? 'type target gemColor' : 'type target') ||
      !isCount(target) || target === 0 || !['score', 'ice', 'crates', 'lines', 'combo', 'gems', 'locked'].some(key => type === key) ||
      (type === 'gems' && (!isCount(gemColor) || gemColor > 3))) return false;
  }
  if (mode === 'daily') {
    const daily = object(level.daily);
    const { date, archetype } = daily;
    return hasOnlyKeys(daily, 'date archetype') && typeof date === 'string' && Number.isFinite(calendarDay(date)) &&
      level.tower === undefined && Object.keys(dailyCopy).some(key => key === archetype);
  }
  const tower = object(level.tower);
  const biome = object(tower.biome);
  const title = object(biome.title);
  return hasOnlyKeys(tower, 'globalLevel floor levelInFloor isFinale isMilestone biome') &&
    hasOnlyKeys(biome, 'id title accentPalette ascension') && hasOnlyKeys(title, 'en de') &&
    level.daily === undefined && isCount(tower.globalLevel) && isCount(tower.floor) && tower.floor >= 1 &&
    isCount(tower.levelInFloor) && tower.levelInFloor >= 1 && tower.levelInFloor <= 100 &&
    tower.globalLevel === (tower.floor - 1) * 100 + tower.levelInFloor &&
    typeof tower.isFinale === 'boolean' && typeof tower.isMilestone === 'boolean' &&
    typeof biome.id === 'string' && isCount(biome.ascension) && typeof title.en === 'string' && typeof title.de === 'string' &&
    Array.isArray(biome.accentPalette) && biome.accentPalette.length === 3 &&
    biome.accentPalette.every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color));
}

function readSession(value: unknown, mode: GameMode, legacy: boolean): SavedSession | undefined {
  const raw = object(value);
  if (!hasOnlyKeys(raw, 'version history state rngState runBest') || raw.version !== 1 ||
    !Array.isArray(raw.history) || raw.history.length > (mode === 'zen' ? 10 : 0) || !validSnapshot(raw, mode, legacy) ||
    !raw.history.every(entry => hasOnlyKeys(object(entry), 'state rngState') && validSnapshot(entry, mode, legacy))) return;
  const session: SavedSession = GameSession.deserialize(raw as unknown as SerializedSession).serialize();
  if (raw.runBest !== undefined && isEndlessMode(mode)) {
    const { baseline, celebrated } = object(raw.runBest);
    if (isCount(baseline) && typeof celebrated === 'boolean') session.runBest = { baseline, celebrated };
  }
  return session;
}

function readSave(data: Record<string, unknown>, language: Language, today?: string): SaveData {
  const save = createSave(language);
  if (data.version !== 1 && data.version !== save.version) return save;
  const settings = object(data.settings);
  if (settings.language === 'en' || settings.language === 'de') save.settings.language = settings.language;
  for (const key of ['soundEnabled', 'hapticsEnabled', 'colorblindSymbols', 'tutorialSeen'] as const) {
    const value = settings[key];
    if (typeof value === 'boolean') save.settings[key] = value;
  }
  if (settings.touchLift === 'low' || settings.touchLift === 'normal' || settings.touchLift === 'high') {
    save.settings.touchLift = settings.touchLift;
  }
  const stats = object(data.stats);
  for (const key of Object.keys(EMPTY_STATS) as (keyof Stats)[]) save.stats[key] = count(stats[key]);
  save.highestUnlockedGlobalLevel = Math.max(1, count(data.highestUnlockedGlobalLevel));
  for (const [id, stars] of Object.entries(object(data.levelStars))) {
    if (/^[1-9]\d*$/.test(id) && isCount(+id) && isStars(stars)) save.levelStars[+id] = stars;
  }
  for (const [id, score] of Object.entries(object(data.levelBestScores))) {
    if (/^[1-9]\d*$/.test(id) && isCount(+id) && isCount(score)) save.levelBestScores[+id] = score;
  }
  for (const [date, result] of Object.entries(object(data.completedDates))) {
    const { score, stars, moves } = object(result);
    if (Number.isFinite(calendarDay(date)) && isStars(stars) && isCount(score) && isCount(moves)) {
      save.completedDates[date] = { score, stars, moves };
    }
  }
  for (const [date, score] of Object.entries(object(data.dailyBestScores))) {
    if (Number.isFinite(calendarDay(date)) && isCount(score)) save.dailyBestScores[date] = score;
  }
  if (Array.isArray(data.archiveOnlyDates)) {
    save.archiveOnlyDates = [...new Set(data.archiveOnlyDates.filter((date): date is string =>
      typeof date === 'string' && Object.hasOwn(save.completedDates, date)))].sort();
  }
  const floors = Array.isArray(data.completedFloors) ? data.completedFloors.filter((floor): floor is number =>
    isCount(floor) && floor > 0 && Number.isSafeInteger(floor * LEVELS_PER_FLOOR)) : [];
  for (const id of Object.keys(save.levelStars).map(Number)) {
    if (id % LEVELS_PER_FLOOR === 0) floors.push(id / LEVELS_PER_FLOOR);
  }
  save.completedFloors = [...new Set(floors)].sort((a, b) => a - b);
  const topRuns = object(data.topRuns);
  for (const mode of ENDLESS_MODES) {
    const runs = topRuns[mode];
    if (!Array.isArray(runs)) continue;
    const records: RunRecord[] = [];
    for (const run of runs) {
      const { score, bestCombo, lines, date } = object(run);
      if (isCount(score) && isCount(bestCombo) && isCount(lines) && typeof date === 'string' && Number.isFinite(calendarDay(date))) {
        records.push({ score, bestCombo, lines, date });
      }
    }
    save.topRuns[mode] = topFive(records);
  }
  save.dailyStreak = count(data.dailyStreak);
  save.bestDailyStreak = count(data.bestDailyStreak);
  if (today !== undefined) updateDailyStreak(save, today);
  for (const mode of MODES) {
    try {
      const session = readSession(object(data.savedSessions)[mode], mode, data.version === 1);
      const tower = session?.state.level?.tower;
      const daily = session?.state.level?.daily;
      if (session && (!tower || tower.globalLevel <= save.highestUnlockedGlobalLevel) &&
        (!today || !daily || isDailyPlayable(daily.date, today))) save.savedSessions[mode] = session;
    } catch {
      // A malformed run must leave progression, settings, and other runs intact.
    }
  }
  if (Array.isArray(data.unlockedAchievements)) {
    const unlocked = data.unlockedAchievements;
    save.unlockedAchievements = ACHIEVEMENTS.filter(({ id }) => unlocked.includes(id)).map(({ id }) => id);
  }
  const active = THEME_IDS.find(id => id === settings.activeTheme);
  if (active && isThemeUnlocked(active, save)) save.settings.activeTheme = active;
  return save;
}

export function parseSave(json: string | null, language = detectLanguage(), today = localDate()): SaveData {
  try {
    return readSave(object(JSON.parse(json ?? 'null')), language, today);
  } catch {
    return createSave(language);
  }
}

const BACKUP_VERSION = 2;

function checksum(bytes: Uint8Array): string {
  // FNV-1a detects accidental edits and truncation in an offline save code.
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function encodePayload(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  return btoa(binary);
}

function sameJson(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return actual.length === expected.length && actual.every((value, index) => sameJson(value, expected[index]));
  }
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object' ||
    Array.isArray(actual) || Array.isArray(expected)) return false;
  const entries = Object.entries(actual);
  const fields = object(expected);
  return entries.length === Object.keys(fields).length && entries.every(([key, value]) =>
    Object.hasOwn(fields, key) && sameJson(value, fields[key]));
}

export function exportSaveCode(save: SaveData): string {
  const normalized = readSave(object(save), save.settings.language);
  const bytes = new TextEncoder().encode(JSON.stringify(normalized));
  return `BLOCKSPIRE-V${BACKUP_VERSION}:${encodePayload(bytes)}.${checksum(bytes)}`;
}

export function importSaveCode(code: string):
  { ok: true; save: SaveData } | { ok: false; reason: 'format' | 'corrupt' | 'unsupported' } {
  try {
    const trimmed = code.trim();
    const header = /^BLOCKSPIRE-V([1-9]\d*):/.exec(trimmed);
    if (!header) return { ok: false, reason: 'format' };
    if (header[1] !== String(BACKUP_VERSION)) return { ok: false, reason: 'unsupported' };
    const parts = /^([a-zA-Z0-9+/]+={0,2})\.([0-9a-f]{8})$/.exec(trimmed.slice(header[0].length));
    if (!parts) return { ok: false, reason: 'format' };
    const binary = atob(parts[1]);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    if (btoa(binary) !== parts[1] || checksum(bytes) !== parts[2]) return { ok: false, reason: 'corrupt' };
    const raw = object(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    if (raw.version !== BACKUP_VERSION) return { ok: false, reason: 'corrupt' };
    const save = readSave(raw, detectLanguage());
    if (!sameJson(raw, save)) return { ok: false, reason: 'corrupt' };
    const today = localDate();
    const daily = save.savedSessions.daily?.state.level?.daily;
    if (daily && !isDailyPlayable(daily.date, today)) delete save.savedSessions.daily;
    updateDailyStreak(save, today);
    return { ok: true, save };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

export function loadSave(): SaveData {
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current !== null) return parseSave(current);
    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    const save = parseSave(legacy);
    if (legacy !== null) writeSave(save);
    return save;
  } catch {
    return createSave();
  }
}

export function writeSave(save: SaveData): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function updateSessionSave(save: SaveData, session: GameSession, runBest?: RunBest): void {
  const { mode, status } = session.state;
  if (status === 'playing') {
    const snapshot: SavedSession = session.serialize();
    if (runBest && isEndlessMode(mode)) snapshot.runBest = { ...runBest };
    save.savedSessions[mode] = snapshot;
  } else delete save.savedSessions[mode];
}

function topFive(runs: RunRecord[]): RunRecord[] {
  return runs.sort((a, b) => b.score - a.score || b.bestCombo - a.bestCombo || b.lines - a.lines ||
    b.date.localeCompare(a.date)).slice(0, 5);
}

const RANKS = [
  ['novice', 0], ['builder', 50], ['adept', 150], ['climber', 350],
  ['veteran', 700], ['expert', 1200], ['master', 2000], ['legend', 3500],
] as const;

export function getPlayerRank(save: SaveData) {
  const stars = Object.values(save.levelStars).reduce<number>((sum, earned) => sum + earned, 0) +
    Object.values(save.completedDates).reduce((sum, result) => sum + result.stars, 0);
  const achievements = new Set(save.unlockedAchievements).size;
  const points = stars * 3 + save.completedFloors.length * 100 + save.stats.totalLinesCleared + achievements * 10;
  const index = RANKS.filter(([, threshold]) => points >= threshold).length - 1;
  const [id, threshold] = RANKS[index];
  const nextThreshold = RANKS[index + 1]?.[1] ?? null;
  const progress = nextThreshold === null ? 1 : (points - threshold) / (nextThreshold - threshold);
  return { id, level: index + 1, points, nextThreshold, progress };
}

export function recordMove(save: SaveData, state: Readonly<GameSessionState>, move: MoveResult): void {
  if (!move.valid) return;
  const { stats } = save;
  stats.totalBlocksPlaced += move.placedCells.length;
  stats.totalLinesCleared += move.clearedRows.length + move.clearedCols.length;
  stats.bestCombo = Math.max(stats.bestCombo, move.combo);
  stats.totalAllClears += Number(move.allClear);
  stats.totalGemsCollected += Object.values(move.collectedGems).reduce((sum, count) => sum + count, 0);
  stats.totalBombsDefused += move.defusedBombs.length;
  stats.totalIceShattered += move.shatteredIce;
  stats.totalCratesBroken += move.brokenCrates;
  stats.totalBlastersTriggered += move.triggeredBlasters.length;
  stats.totalLockedUnlocked += move.unlockedCells.length;
  const { mode, score } = state;
  if (mode !== 'tower' && mode !== 'daily') {
    const key = BEST_KEYS[mode];
    stats[key] = Math.max(stats[key], score);
  }
  const { tower, daily } = state.level ?? {};
  if (tower) save.levelBestScores[tower.globalLevel] = Math.max(save.levelBestScores[tower.globalLevel] ?? 0, score);
  if (daily) save.dailyBestScores[daily.date] = Math.max(save.dailyBestScores[daily.date] ?? 0, score);
}

export function recordFinish(save: SaveData, state: Readonly<GameSessionState>, today = localDate()): void {
  if (state.status === 'playing') return;
  save.stats.totalGames++;
  const { mode, score, bestCombo, linesCleared } = state;
  if (mode !== 'tower' && mode !== 'daily') {
    const key = BEST_KEYS[mode];
    save.stats[key] = Math.max(save.stats[key], score);
    save.topRuns[mode] = topFive([...save.topRuns[mode], { score, bestCombo, lines: linesCleared, date: today }]);
  }
  if (state.status !== 'won' || !state.stars) return;
  const { tower, daily } = state.level ?? {};
  if (tower) {
    const global = tower.globalLevel;
    const previous = save.levelStars[global];
    if (!previous || state.stars > previous) save.levelStars[global] = state.stars;
    save.highestUnlockedGlobalLevel = Math.max(save.highestUnlockedGlobalLevel, global + 1);
    if (tower.levelInFloor === LEVELS_PER_FLOOR && !save.completedFloors.includes(tower.floor)) {
      save.completedFloors.push(tower.floor);
      save.completedFloors.sort((a, b) => a - b);
    }
  }
  if (daily && daily.date <= today && Number.isFinite(calendarDay(daily.date))) {
    const current = save.completedDates[daily.date];
    const { score, stars, moves } = state;
    if (!current || stars > current.stars || (stars === current.stars &&
      (score > current.score || (score === current.score && moves < current.moves)))) {
      save.completedDates[daily.date] = { score, stars, moves };
    }
    if (daily.date === today) {
      save.archiveOnlyDates = save.archiveOnlyDates.filter(date => date !== today);
    } else if (!current) {
      save.archiveOnlyDates.push(daily.date);
      save.archiveOnlyDates.sort();
    }
    updateDailyStreak(save, today);
  }
}
