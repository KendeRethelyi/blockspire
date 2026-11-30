import { ACHIEVEMENTS } from '../achievements/achievements';
import type { AchievementId } from '../achievements/achievements';
import { generateDailyChallenge } from '../engine/daily';
import { getObjectiveProgress, RUSH_FEVER_CAPACITY } from '../engine/gameSession';
import { getFloorBiome, getTowerCoordinates, LEVELS_PER_FLOOR } from '../engine/tower';
import type { EndlessMode, GameMode, GameSessionState } from '../engine/types';
import { achievementText, dailyCopy, localizedPair, rankTitles, translate } from '../i18n/translations';
import type { Language, MessageKey } from '../i18n/translations';
import { ENDLESS_MODES, getPlayerRank, isDailyPlayable, localDate, MODES } from '../storage/persistence';
import type { SaveData } from '../storage/persistence';
import { isThemeUnlocked, THEME_IDS, THEMES } from '../themes/themes';
import type { ThemeId } from '../themes/themes';

export const NAV = ['home', 'tower', 'themes', 'stats', 'settings'] as const;
export type Page = typeof NAV[number] | 'daily' | 'game';
export const MODE_TITLE: Record<GameMode, MessageKey> = {
  classic: 'classic', tower: 'towerMode', daily: 'daily', rush: 'rush', blitz: 'blitz', zen: 'zen',
};

type Args = Record<string, string | number>;
export type Localize = (key: MessageKey, args?: Args) => string;
export const locale = (language: Language): Localize => (key, args) => translate(language, key, args);

function outlineIcon(shapes: string): string {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes}</svg>`;
}

const NAV_ICON = {
  home: outlineIcon('<path d="m3 10 9-7 9 7M5 9v12h14V9m-9 12v-6h4v6"/>'),
  tower: outlineIcon('<path d="M12 3v3m-2 0h4v5h3v5h3v5H4v-5h3v-5h3zM7 16h10m-7-5h4"/>'),
  themes: outlineIcon('<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.4-3.4 1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/>'
    + '<path d="M7 12h.01M10 8h.01M15 8h.01M17 12h.01"/>'),
  stats: outlineIcon('<path d="M3 21h18M5 21v-6h3v6M11 21V10h3v11M17 21V4h3v17"/>'),
  settings: outlineIcon('<path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2"/>'
    + '<circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>'),
};
const MODE_ICON = {
  classic: outlineIcon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>'
    + '<rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  tower: NAV_ICON.tower,
  daily: outlineIcon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-12 6 2 2 4-4"/>'),
  rush: outlineIcon('<path d="M13 2 4 14h7l-1 8 10-12h-7l1-8Z"/>'),
  blitz: outlineIcon('<circle cx="12" cy="14" r="8"/><path d="M12 2v4m-3-4h6m3 5 2-2m-8 4v5l3 2"/>'),
  zen: outlineIcon('<path d="M20 4c-7 0-14 3-14 10a5 5 0 0 0 5 5c7 0 9-7 9-15ZM4 21l10-10"/>'),
};
const GEM_ICON = outlineIcon('<path d="M3 9 7 4h10l4 5-9 12L3 9h18M9 9l3 12 3-12m-6 0 3-5 3 5"/>');
const ICE_ICON = outlineIcon('<path d="M12 2v20m-8.7-5 17.4-10M3.3 7l17.4 10M9 4l3 3 3-3M9 20l3-3 3 3"/>');
const CRATE_ICON = outlineIcon('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18M3 16h18M5 19 19 5"/>');
const BOMB_ICON = outlineIcon('<circle cx="10" cy="14" r="7"/><path d="m14 8 3-3h3m-2-3 1 1m2 4h1"/>');
const LOCK_ICON = outlineIcon('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>');
const BLASTER_ICON = outlineIcon('<path d="M12 2v6m-3-3 3-3 3 3m7 7h-6m3-3 3 3-3 3m-7 7v-6m-3 3 3 3 3-3m-13-7h6m-3-3-3 3 3 3"/>');
const STONE_ICON = outlineIcon('<path d="m6 3-3 4v11l4 3h11l3-4V6l-4-3Z M7 3l3 6-3 4 4 4-1 4"/>');
const TROPHY_ICON = outlineIcon('<path d="M7 3h10v6a5 5 0 0 1-10 0V3Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 3v6m-5 1h10"/>');
const STAR_ICON = outlineIcon('<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.3L6 21l1-6.5-5-5 7-1Z"/>');
const CHECK_ICON = outlineIcon('<path d="m5 12 5 5L20 7"/>');
const ACHIEVEMENT_ICONS: Record<AchievementId, string> = {
  firstGame: outlineIcon('<path d="m8 4 12 8-12 8Z"/>'),
  builder: MODE_ICON.classic,
  lineStarter: outlineIcon('<path d="M4 12h16m-4-4 4 4-4 4"/>'),
  lineCentury: outlineIcon('<path d="M4 5h16M4 12h16M4 19h16"/>'),
  comboFour: MODE_ICON.rush,
  cleanSlate: STAR_ICON,
  gemCollector: GEM_ICON,
  iceBreaker: ICE_ICON,
  crateBreaker: CRATE_ICON,
  bombSquad: BOMB_ICON,
  classicHigh: NAV_ICON.stats,
  rushHigh: outlineIcon('<path d="M12 22c-6 0-9-6-5-11 0 3 3 3 3-1 0-2 1-5 5-8-1 5 5 7 5 13a7 7 0 0 1-8 7Z"/>'),
  spireClimber: MODE_ICON.tower,
  floorFinale: outlineIcon('<path d="M4 4h4v4h8V4h4l-2 9H6L4 4Zm4 9-1 6m9-6 1 6M5 20h14"/>'),
  dailyFirst: MODE_ICON.daily,
  dailyWeek: outlineIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'),
  blitzSpeedster: MODE_ICON.blitz,
  chainBreaker: LOCK_ICON,
  blasterMaster: BLASTER_ICON,
  floorConqueror: TROPHY_ICON,
};
const THEME_REQUIREMENT: Partial<Record<ThemeId, MessageKey>> = {
  woodcraft: 'unlockWoodcraft', sakura: 'unlockSakura', arctic: 'unlockArctic', retro: 'unlockRetro',
};

const MODE_ART = {
  classic: [[0, 1], [1, 1], [2, 1], [2, 0], [2, 2], [3, 2], [3, 3]],
  tower: [[3, 0], [3, 1], [3, 2], [3, 3], [2, 1], [2, 2], [1, 1], [0, 1]],
  daily: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1], [3, 2]],
  rush: [[0, 2], [1, 1], [1, 2], [2, 1], [2, 2], [3, 1], [3, 0]],
  blitz: [[0, 1], [0, 2], [1, 1], [2, 1], [2, 2], [3, 2]],
  zen: [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]],
};

function number(value: number, language: Language): string {
  return value.toLocaleString(language);
}

function duration(days: number, t: Localize): string {
  return days === 1 ? t('oneDay') : t('days', { n: days });
}

export function countdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function button(action: string, label: string, style = 'secondary', attrs = ''): string {
  return `<button type="button" class="button ${style}" data-action="${action}" ${attrs}>${label}</button>`;
}

function heading(title: string, extra = ''): string {
  return `<header class="page-heading"><h1>${title}</h1>${extra}</header>`;
}

function art(mode: GameMode): string {
  return `<span class="mode-art" aria-hidden="true">${MODE_ART[mode].map(([r, c], index) =>
    `<i style="--r:${r};--c:${c};--i:${index}"></i>`).join('')}</span>`;
}

function metric(label: string, value: string | number): string {
  return `<div class="metric"><dt>${label}</dt><dd>${value}</dd></div>`;
}

export function nav(page: Page, t: Localize): string {
  return `<nav class="bottom-nav" aria-label="${t('navigation')}">${NAV.map(item =>
    `<button type="button" data-action="nav:${item}" ${page === item ? 'aria-current="page"' : ''}><span aria-hidden="true">${NAV_ICON[item]}</span>${t(item)}</button>`).join('')}</nav>`;
}

export function home(save: SaveData, today: string, t: Localize): string {
  const tower = getTowerCoordinates(save.highestUnlockedGlobalLevel);
  const daily = save.completedDates[today];
  return `<header class="home-heading">
    <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    <div><h1>BLOCK<span>SPIRE</span></h1><span class="ad-free"><i></i>${t('adFree')}</span></div>
  </header>
  <dl class="home-metrics">
    ${metric(t('classicBest'), number(save.stats.classicBest, save.settings.language))}
    ${metric(t('floor'), t('floorMetric', { floor: tower.floor, level: tower.levelInFloor }))}
    ${metric(t('streak'), duration(save.dailyStreak, t))}
  </dl>
  <section class="mode-list">
    ${MODES.map(mode => {
      const saved = save.savedSessions[mode];
      const resumed = saved && (mode !== 'daily' || saved.state.level?.daily?.date === today);
      const subtitle = mode === 'tower' ? t('towerDesc') :
        mode === 'daily' ? (daily ? t('todayDone') + ` <span class="inline-stars" aria-label="${t('stars', { n: daily.stars })}">${STAR_ICON.repeat(daily.stars)}</span>` : t('dailyDesc')) :
          t((mode + 'Desc') as MessageKey);
      const alt = mode === 'tower' ? button('nav:tower', t('towerMap'), 'subtle') :
        mode === 'daily' ? button('nav:daily', t('calendar'), 'subtle') : '';
      const title = t(MODE_TITLE[mode]);
      const playLabel = resumed ? t('resume') : mode === 'tower' ? t('quickPlay') : t('play');
      return `<article class="mode-card mode-${mode}">
        ${art(mode)}
        <span class="mode-icon" aria-hidden="true">${MODE_ICON[mode]}</span>
        <div class="mode-copy"><h2>${title}</h2><p>${subtitle}</p></div>
        <div class="mode-actions">${button('play:' + mode, playLabel, 'mode-play' + (resumed ? ' resume-badge' : ''),
          'aria-label="' + title + ' · ' + playLabel + '"')}${alt}</div>
      </article>`;
    }).join('')}
  </section>`;
}

export function towerMap(save: SaveData, floor: number, t: Localize): string {
  const biome = getFloorBiome(floor);
  const [a, b, c] = biome.accentPalette;
  const start = (floor - 1) * LEVELS_PER_FLOOR;
  const levels = Array.from({ length: LEVELS_PER_FLOOR }, (_, index) => index + 1);
  const complete = levels.filter(level => save.levelStars[start + level]).length;
  const stars = levels.reduce((n, level) => n + (save.levelStars[start + level] ?? 0), 0);
  const latest = getTowerCoordinates(save.highestUnlockedGlobalLevel);
  return heading(t('towerMap')) + `
    <section class="floor-panel" style="--biome-a:${a};--biome-b:${b};--biome-c:${c}">
      <div class="floor-switcher">
        ${button('floor:-1', '‹', 'icon-button', `aria-label="${t('prevFloor')}" ${floor === 1 ? 'disabled' : ''}`)}
        <div><h2>${t('floor')} ${floor}</h2><p>${biome.title[save.settings.language]}</p></div>
        ${button('floor:1', '›', 'icon-button', `aria-label="${t('nextFloorShort')}" ${floor >= latest.floor ? 'disabled' : ''}`)}
      </div>
      <div class="floor-progress"><span aria-label="${t('floorComplete')}">${complete} / 100</span>
        <b aria-label="${t('floorStars')}">★ ${stars} / 300</b></div>
      <progress value="${complete}" max="100" aria-label="${t('floorComplete')}"></progress>
    </section>
    <section class="levels" aria-label="${t('towerMap')}">
      ${levels.map(level => {
        const id = start + level;
        const rating = save.levelStars[id];
        const locked = id > save.highestUnlockedGlobalLevel;
        const current = id === save.highestUnlockedGlobalLevel;
        const boss = level === LEVELS_PER_FLOOR;
        const milestone = !boss && level % 10 === 0;
        const tag = boss ? t('boss') : milestone ? t('milestone') : t('level');
        const label = `${tag} ${level} · ${locked ? t('locked') : current ? t('current') : rating ? t('stars', { n: rating }) : t('available')}`;
        return `<button type="button" class="level-tile ${boss ? 'boss' : ''} ${current ? 'current' : ''} ${rating ? 'completed' : ''}"
          data-action="level:${id}" aria-label="${label}" ${locked ? 'disabled' : ''} ${current ? 'aria-current="step"' : ''}>
          ${boss ? '<span aria-hidden="true">♜</span>' : ''}<b>${level}</b>${boss ? `<strong>${t('boss')}</strong>` : ''}
          <small aria-hidden="true">${rating ? '★'.repeat(rating) : milestone ? '◆' : current ? '•' : locked ? '·' : ''}</small></button>`;
      }).join('')}
    </section>`;
}

export function calendar(save: SaveData, today: string, selected: string, t: Localize): string {
  const language = save.settings.language;
  const date = new Date(today + 'T12:00:00');
  const year = date.getFullYear();
  const month = date.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const week = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(language, { weekday: 'short' }).format(new Date(2024, 0, index + 1)));
  const format = (day: string) => new Intl.DateTimeFormat(language, { dateStyle: 'full' }).format(new Date(day + 'T12:00:00'));
  const archetype = generateDailyChallenge(today).daily!.archetype;
  const { title, description } = localizedPair(language, dailyCopy[archetype]);
  const result = save.completedDates[selected];
  const resumed = save.savedSessions.daily?.state.level?.daily?.date === today;
  const archive = selected !== today && isDailyPlayable(selected, today);
  const archiveResumed = save.savedSessions.daily?.state.level?.daily?.date === selected;
  return heading(t('daily'), button('nav:home', '‹', 'icon-button', `aria-label="${t('backHome')}"`)) + `
    <section class="daily-panel">
      <span class="mode-icon" aria-hidden="true">${MODE_ICON.daily}</span>
      <div><h2>${title}</h2><p>${description}</p></div>
      ${button('play:daily', resumed ? t('resume') : save.completedDates[today] ? t('replayToday') : t('playToday'), 'primary')}
    </section>
    <dl class="calendar-metrics">
      ${metric(t('streak'), duration(save.dailyStreak, t))}
      ${metric(t('bestStreak'), duration(save.bestDailyStreak, t))}
    </dl>
    <section class="calendar">
      <h2>${new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(date)}</h2>
      <div class="calendar-grid">
        ${week.map(label => `<span>${label}</span>`).join('')}
        ${'<i aria-hidden="true"></i>'.repeat(offset)}
        ${Array.from({ length: days }, (_, index) => {
          const key = localDate(new Date(year, month, index + 1));
          const stars = save.completedDates[key]?.stars;
          return `<button type="button" data-action="date:${key}" aria-label="${format(key)}${stars ? ' · ' + t('stars', { n: stars }) : ''}"
            ${key === today ? 'aria-current="date"' : ''} aria-pressed="${key === selected}">
            <b>${index + 1}</b><small aria-hidden="true">${stars ? '★'.repeat(stars) : key === today ? '•' : ''}</small></button>`;
        }).join('')}
      </div>
      <div class="calendar-detail"><h3>${selected === today ? t('today') : format(selected)}</h3>
        ${result ? `<p><span class="gold">${'★'.repeat(result.stars)}</span> · ${t('score')} ${number(result.score, language)} · ${t('moves')} ${result.moves}</p>` :
          selected !== today ? `<p>${t('dailyIncomplete')}</p>` : ''}
        ${archive ? `<p class="archive-note">${t('archiveStars')}</p>` + button('play-date:' + selected,
          t(archiveResumed ? 'resumeArchive' : result ? 'replayArchive' : 'playArchive'), 'primary') : ''}</div>
    </section>`;
}

export function themes(save: SaveData, t: Localize): string {
  return heading(t('themes')) + `<div class="theme-grid">${THEME_IDS.map(id => {
    const theme = THEMES[id];
    const unlocked = isThemeUnlocked(id, save);
    const active = save.settings.activeTheme === id;
    const requirement = THEME_REQUIREMENT[id];
    return `<button type="button" class="theme-card" data-action="theme:${id}" aria-pressed="${active}" ${unlocked ? '' : 'disabled'}>
      <span class="theme-preview" aria-hidden="true" style="--preview-bg:${theme.canvas.board};--preview-cell:${theme.canvas.empty}">
        ${theme.canvas.blocks.map((color, index) => `<i style="--tile:${color.base};--light:${color.light};--dark:${color.dark};--offset:${index % 3}"></i>`).join('')}
      </span>
      <strong>${t(id)}</strong><small>${active ? '✓ ' + t('selected') : unlocked ? t('available') : requirement ? t(requirement) : t('locked')}</small></button>`;
  }).join('')}</div>`;
}

export function runHistory(save: SaveData, mode: EndlessMode, t: Localize): string {
  const { language } = save.settings;
  const runs = save.topRuns[mode];
  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: 'short' });
  return `<h2 class="section-title">${t('topRuns')}</h2>
    <div class="segmented run-modes" role="group" aria-label="${t('runMode')}">
      ${ENDLESS_MODES.map(item => button('runs:' + item, t(item === 'zen' ? 'zenShort' : MODE_TITLE[item]), 'subtle',
        `aria-pressed="${item === mode}"`)).join('')}
    </div>
    ${runs.length ? `<table class="run-table" aria-label="${t('topRuns')}">
      <thead><tr><th scope="col">${t('score')}</th><th scope="col">${t('bestCombo')}</th>
        <th scope="col">${t('goalLines')}</th><th scope="col">${t('runDate')}</th></tr></thead>
      <tbody>${runs.map(run => `<tr><td><b>${number(run.score, language)}</b></td><td>×${number(run.bestCombo, language)}</td>
        <td>${number(run.lines, language)}</td><td><time datetime="${run.date}">${dateFormat.format(new Date(run.date + 'T12:00:00'))}</time></td></tr>`).join('')}</tbody>
    </table>` : `<p class="stats-empty">${t('noRuns')}</p>`}`;
}

export function stats(save: SaveData, historyMode: EndlessMode, t: Localize): string {
  const { language } = save.settings;
  const rank = getPlayerRank(save);
  const floorOneCompleted = Object.keys(save.levelStars).filter(id => Number(id) <= LEVELS_PER_FLOOR).length;
  return heading(t('stats')) + `
    <section class="rank-card" aria-label="${t('playerRank')}">
      <span class="rank-badge" aria-label="${t('rankNumber', { n: rank.level })}">${rank.level}</span>
      <div><h2>${rankTitles[rank.id][language === 'de' ? 1 : 0]}</h2><p>${t('rankXP', { n: number(rank.points, language) })}</p></div>
      <div class="rank-meter" role="progressbar" aria-label="${t('playerRank')}" aria-valuemin="0" aria-valuemax="100"
        aria-valuenow="${Math.round(rank.progress * 100)}"><span style="--progress:${rank.progress * 100}%"></span></div>
      <small>${rank.nextThreshold === null ? t('rankMax') : t('rankNext', { n: number(rank.nextThreshold, language) })}</small>
    </section>
    <section><h2 class="section-title">${t('floorTrophies')}</h2>
      ${save.completedFloors.length ? `<ul class="trophy-shelf">${save.completedFloors.map(floor => {
        const biome = getFloorBiome(floor);
        return `<li class="floor-trophy" style="--trophy-a:${biome.accentPalette[0]};--trophy-b:${biome.accentPalette[1]}">
          <span>${TROPHY_ICON}</span><strong>${t('floor')} ${number(floor, language)}</strong><small>${biome.title[language]}</small></li>`;
      }).join('')}</ul>` : `<div class="trophy-empty"><span>${TROPHY_ICON}</span><div>
        <p>${t('floorTrophyProgress')}</p><b>${t('floor')} 1 · ${floorOneCompleted} / ${LEVELS_PER_FLOOR}</b>
        <progress value="${floorOneCompleted}" max="${LEVELS_PER_FLOOR}" aria-label="${t('floorComplete')}"></progress></div></div>`}
    </section>
    <section class="run-history">${runHistory(save, historyMode, t)}</section>
    <section><h2 class="section-title">${t('lifetime')}</h2>
    <dl class="stats-grid">${(Object.entries(save.stats) as [keyof SaveData['stats'], number][])
      .map(([key, value]) => metric(t(key), number(value, language))).join('')}</dl>
  </section><section><h2 class="section-title achievement-heading">${t('achievements')}
    <span>${save.unlockedAchievements.length} / ${ACHIEVEMENTS.length}</span></h2>
    <div class="achievement-list">${ACHIEVEMENTS.map(({ id }) => {
      const earned = save.unlockedAchievements.includes(id);
      const { title, description } = achievementText(language, id);
      return `<article class="achievement ${earned ? 'earned' : ''}"><span aria-hidden="true">${ACHIEVEMENT_ICONS[id]}</span>
        <div><h3>${title}</h3><p>${description}</p></div><small>${earned ? t('unlocked') : t('locked')}</small></article>`;
    }).join('')}</div></section>`;
}

export const TOGGLES = ['soundEnabled', 'hapticsEnabled', 'colorblindSymbols'] as const;

export function toggle(key: typeof TOGGLES[number], active: boolean, t: Localize): string {
  return `<button type="button" class="toggle-row" role="switch" aria-checked="${active}" data-action="toggle:${key}">
    <span>${t(key)}</span><span class="switch" aria-hidden="true"></span></button>`;
}

export const LIFT_LABEL = { low: 'liftLow', normal: 'liftNormal', high: 'liftHigh' } as const;

export function touchLiftControl(lift: SaveData['settings']['touchLift'], t: Localize): string {
  return `<div class="touch-lift-row"><strong>${t('touchLift')}</strong>
    <div class="segmented" role="group" aria-label="${t('touchLift')}">${(Object.keys(LIFT_LABEL) as (keyof typeof LIFT_LABEL)[]).map(
      option => button('touch-lift:' + option, t(LIFT_LABEL[option]), 'subtle', `aria-pressed="${lift === option}"`),
    ).join('')}</div></div>`;
}

export function settings(save: SaveData, t: Localize): string {
  return heading(t('settings')) + `<section class="settings-panel">
    <div class="language-row"><strong>${t('language')}</strong><div class="segmented" role="group" aria-label="${t('language')}">
    ${(['de', 'en'] as const).map(lang => button('language:' + lang, lang === 'de' ? 'Deutsch' : 'English',
      'subtle', `lang="${lang}" aria-pressed="${save.settings.language === lang}"`)).join('')}</div></div>
    ${TOGGLES.map(key => toggle(key, save.settings[key], t)).join('')}
    ${touchLiftControl(save.settings.touchLift, t)}</section>
    <section class="backup-panel"><h2>${t('backup')}</h2>
      ${button('backup-export', t('exportBackup'))}${button('backup-import', t('importBackup'))}
    </section>
    <section class="guide"><h2 class="section-title">${t('guide')}</h2>
      <p>${t('guideBasic')}</p><p>${t('guideCombo')}</p>
      <ul>${([[GEM_ICON, 'guideGems'], [ICE_ICON, 'guideIce'], [CRATE_ICON, 'guideCrates'], [BOMB_ICON, 'guideBombs'],
        [LOCK_ICON, 'guideLocked'], [BLASTER_ICON, 'guideBlaster'], [STONE_ICON, 'guideStone'], [MODE_ICON.blitz, 'guideBlitz']] as const)
        .map(([icon, key]) => `<li><b aria-hidden="true">${icon}</b><span>${t(key)}</span></li>`).join('')}</ul>
    </section>
    ${button('reset', t('reset'), 'danger wide')}
    <aside class="offline-card"><span aria-hidden="true">${CHECK_ICON}</span>${t('offlineInfo')}
      <details class="privacy-policy"><summary>${t('privacyPolicy')}</summary>
        <p>${t('privacyCollection')}</p><p>${t('privacyStorage')}</p><p>${t('privacyContact')}</p>
      </details>
    </aside>`;
}

const GOAL_NAMES = { score: 'goalScore', gems: 'goalGems', ice: 'goalIce', crates: 'goalCrates',
  lines: 'goalLines', combo: 'goalCombo', locked: 'goalLocked' } as const;
const GEM_NAMES = ['gemPink', 'gemYellow', 'gemGreen', 'gemBlue'] as const;
const GEM_SYMBOLS = ['○', '△', '◇', '□'] as const;

export function scoreBest(state: Readonly<GameSessionState>, save: SaveData): number {
  switch (state.mode) {
    case 'classic': return save.stats.classicBest;
    case 'rush': return save.stats.rushBest;
    case 'blitz': return save.stats.blitzBest;
    case 'zen': return save.stats.zenBest;
    case 'daily': {
      const date = state.level?.daily?.date ?? '';
      return Math.max(state.score, save.dailyBestScores[date] ?? 0, save.completedDates[date]?.score ?? 0);
    }
    case 'tower': return Math.max(state.score, save.levelBestScores[state.level?.tower?.globalLevel ?? 0] ?? 0);
  }
}

export function gameHud(state: Readonly<GameSessionState>, save: SaveData, t: Localize, displayedScore: number): string {
  const language = save.settings.language;
  const tower = state.level?.tower;
  const levelTitle = tower ? t('floorLevel', { floor: tower.floor, level: tower.levelInFloor }) : t(MODE_TITLE[state.mode]);
  const accent = tower ? getFloorBiome(tower.floor).accentPalette[0] : state.mode === 'blitz' ? '#74e4ff' : '';
  const score = `<span data-score>${number(displayedScore, language)}</span>`;
  const pips = state.combo > 0 ? 3 - state.turnsSinceClear : 0;
  const feverCharge = Math.min(state.feverCharge, RUSH_FEVER_CAPACITY);
  const feverReady = feverCharge === RUSH_FEVER_CAPACITY;
  const limit = state.level?.moveLimit;
  const objectives = state.level?.objectives ?? [];
  return `<div class="game-top">
    ${button('pause', outlineIcon('<path d="M9 5v14m6-14v14"/>'), 'icon-button pause-button', `aria-label="${t('pause')}"`)}
    <h1 class="game-mode" ${accent ? `style="--mode-accent:${accent}"` : ''}>${levelTitle}</h1>
    <div class="combo ${state.combo >= 2 ? 'hot' : ''}"><b>${t('combo')} ×${state.combo}</b><span aria-hidden="true">
      ${[0, 1, 2].map(i => `<i class="${i < pips ? 'lit' : ''}"></i>`).join('')}</span></div>
    </div><dl class="hud-score">${metric(t('score'), score)}${metric(t('best'), number(scoreBest(state, save), language))}
      ${state.timeLeftMs === null ? '' : `<div class="metric blitz-time${state.timeLeftMs <= 10_000 ? ' urgent' : ''}">
        <dt>${t('timeLeft')}</dt><dd><span data-countdown>${countdown(state.timeLeftMs)}</span></dd></div>`}
      ${limit === undefined ? '' : metric(t('movesLeft'), Math.max(0, limit - state.moves))}
      ${state.mode === 'rush' ? `<div class="metric fever ${feverReady ? 'ready' : ''}">
        <dt>${t(feverReady ? 'feverReady' : 'fever')}</dt><dd>
          <span class="fever-bars" role="meter" aria-label="${t(feverReady ? 'feverReady' : 'fever')}"
            aria-valuemin="0" aria-valuemax="${RUSH_FEVER_CAPACITY}" aria-valuenow="${feverCharge}">${Array.from(
              { length: RUSH_FEVER_CAPACITY }, (_, i) => `<i class="${i < feverCharge ? 'lit' : ''}" aria-hidden="true"></i>`,
            ).join('')}</span>
        </dd></div>` : ''}
    </dl>
    ${objectives.length ? `<div class="objectives" aria-label="${t('goals')}">${objectives.map(goal => {
      const progress = Math.min(goal.target, getObjectiveProgress(state, goal));
      const complete = progress >= goal.target;
      const color = goal.type === 'gems' ? THEMES[save.settings.activeTheme].canvas.gems[goal.gemColor] : '';
      return `<span class="goal ${complete ? 'complete' : ''}">
        ${goal.type === 'gems' ? `<i style="--gem:${color}" aria-hidden="true"></i>${
          save.settings.colorblindSymbols ? GEM_SYMBOLS[goal.gemColor] + ' ' : ''}${t(GEM_NAMES[goal.gemColor])} ` : ''}${t(GOAL_NAMES[goal.type])}
        <b>${number(progress, language)} / ${number(goal.target, language)}</b>${complete ? ' ✓' : ''}</span>`;
    }).join('')}</div>` : ''}`;
}

export function starLine(stars: number, t: Localize): string {
  return `<div class="star-line" aria-label="${t('stars', { n: stars })}">
    ${[1, 2, 3].map(index => `<span aria-hidden="true" class="${index <= stars ? 'filled' : ''}" style="--star:${index}">★</span>`).join('')}</div>`;
}

export function gameSummary(state: Readonly<GameSessionState>, save: SaveData, t: Localize): string {
  return `<dl class="modal-metrics">${metric(t('score'), number(state.score, save.settings.language))}
    ${state.status === 'won' ? metric(t('bestCombo'), '×' + state.bestCombo) + metric(t('moves'), state.moves) :
      metric(t('best'), number(scoreBest(state, save), save.settings.language))}</dl>`;
}
