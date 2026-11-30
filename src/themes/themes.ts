import type { SaveData } from '../storage/persistence';

export const THEME_IDS = ['midnight', 'accessible', 'woodcraft', 'sakura', 'arctic', 'retro'] as const;
export type ThemeId = typeof THEME_IDS[number];

const UI_KEYS = [
  'bg', 'bgAlt', 'surface', 'surfaceRaised', 'text', 'textMuted',
  'accent', 'accentText', 'border', 'danger', 'success',
] as const;
type UiKey = typeof UI_KEYS[number];

export interface BlockPalette {
  base: string;
  light: string;
  dark: string;
  glow: string;
}

export interface Theme {
  id: ThemeId;
  ui: Record<UiKey, string>;
  canvas: {
    board: string;
    empty: string;
    bevel: string;
    gridGlow: string;
    blocks: readonly BlockPalette[];
    gems: readonly [string, string, string, string];
    ice: string;
    crate: string;
    bomb: string;
  };
}

type Colors<N extends number> = readonly string[] & { length: N };

function mix(hex: string, channel: number, amount: number): string {
  const rgb = [1, 3, 5].map(index => {
    const original = parseInt(hex.slice(index, index + 2), 16);
    return Math.round(original + (channel - original) * amount).toString(16).padStart(2, '0');
  });
  return '#' + rgb.join('');
}

function theme(
  id: ThemeId, ui: Colors<11>, grid: Colors<4>, blocks: Colors<7>,
  gems: Theme['canvas']['gems'], special: Colors<3>,
): Theme {
  return {
    id,
    ui: Object.fromEntries(UI_KEYS.map((key, index) => [key, ui[index]])) as Theme['ui'],
    canvas: {
      board: grid[0], empty: grid[1], bevel: grid[2], gridGlow: grid[3],
      blocks: blocks.map(base => ({
        base, light: mix(base, 255, 0.42), dark: mix(base, 0, 0.42), glow: mix(base, 255, 0.19),
      })),
      gems, ice: special[0], crate: special[1], bomb: special[2],
    },
  };
}

export const THEMES = {
  midnight: theme('midnight',
    ['#101424','#161c30','#191f35','#222b45','#f6f7ff','#aeb9d4','#adbdff','#131a31','#323d60','#ff858f','#88edc7'],
    ['#101525','#1c2540','#273354','#8f9eff'],
    ['#f05c7a','#f6b755','#34ca9c','#5d91ff','#a675f8','#31c9e2','#ff8266'],
    ['#ff8bc8','#ffc96e','#78ffc6','#a3beff'], ['#86ddff','#cb8b59','#ff6483']),
  accessible: theme('accessible',
    ['#090d15','#131a25','#161d29','#222d3d','#ffffff','#d2dfeb','#ffdb5c','#10141a','#607389','#ff899a','#90ffc4'],
    ['#05080f','#242e40','#566983','#ffdd74'],
    ['#ff5179','#ffe254','#04e2a0','#658dff','#de76ff','#43e5ff','#ff9c43'],
    ['#ff74c7','#ffea76','#72ffc0','#85baff'], ['#8aecff','#ffb76f','#ff596f']),
  woodcraft: theme('woodcraft',
    ['#241714','#2f1d16','#35241c','#493024','#fff0d9','#dfbea3','#f8bd79','#2b1a13','#684836','#ffa196','#bcdf9a'],
    ['#211612','#41291e','#5a3a29','#efae68'],
    ['#da684f','#e9ae53','#89aa66','#608fa8','#a989b4','#74b3a3','#ed8759'],
    ['#ff959f','#ffcd6b','#dbf5a5','#abd8ff'], ['#b2e5e9','#c9915f','#f36d59']),
  sakura: theme('sakura',
    ['#fff1f5','#f8dfea','#fff8fa','#f7d4e6','#492840','#77516c','#9e3d72','#ffffff','#e8aacb','#b33354','#206c55'],
    ['#51385b','#684e75','#826891','#fec9e6'],
    ['#f888a6','#f5c485','#90cfaa','#92b3f6','#c59be9','#81cbd3','#f29b8b'],
    ['#ffa6d8','#ffde8f','#a7f3bf','#acd5ff'], ['#c0e6ff','#d6a07e','#ed718e']),
  arctic: theme('arctic',
    ['#0e202e','#112838','#152e41','#20445b','#eafbff','#abd4e9','#8aebff','#102631','#39617c','#ff9fa9','#91f6d3'],
    ['#0b1d29','#18374c','#29546a','#83e5ff'],
    ['#e776ab','#f0bf76','#44d4bc','#6e9afa','#a18ce5','#57d8ef','#f08989'],
    ['#ff9bda','#ffe2a4','#a3ffe3','#aabfff'], ['#a6efff','#bc967e','#fa7796']),
  retro: theme('retro',
    ['#1a102c','#241337','#29183f','#391d54','#fff2fe','#dbbbea','#ff93f0','#2e123f','#684680','#ff879b','#76ffda'],
    ['#170f2a','#302048','#51336d','#f183ff'],
    ['#f64b99','#ffc046','#45e5a4','#6288ff','#bb68f8','#2de4f8','#ff8557'],
    ['#ff8ff1','#ffe18f','#77ffdf','#a0a0ff'], ['#84eaff','#e99968','#ff4d9c']),
} satisfies Record<ThemeId, Theme>;

type Progress = Pick<SaveData, 'highestUnlockedGlobalLevel' | 'completedDates' | 'stats'>;

export function isThemeUnlocked(id: ThemeId, { stats, highestUnlockedGlobalLevel, completedDates }: Progress): boolean {
  switch (id) {
    case 'midnight':
    case 'accessible':
      return true;
    case 'woodcraft':
      return stats.classicBest >= 1500 || highestUnlockedGlobalLevel >= 11;
    case 'sakura':
      return highestUnlockedGlobalLevel >= 26 || Object.keys(completedDates).length >= 1;
    case 'arctic':
      return stats.totalLinesCleared >= 100 || highestUnlockedGlobalLevel >= 51;
    case 'retro':
      return stats.bestCombo >= 4 || stats.rushBest >= 2000;
  }
}

export function applyTheme(theme: Theme): void {
  for (const [key, value] of Object.entries(theme.ui)) {
    document.documentElement.style.setProperty('--' + key.replace(/[A-Z]/g, match => '-' + match.toLowerCase()), value);
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.ui.bg);
}
