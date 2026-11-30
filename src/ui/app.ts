import { unlockAchievements } from '../achievements/achievements';
import { Synth } from '../audio/synth';
import { GameSession } from '../engine/gameSession';
import type { GameSessionOptions } from '../engine/gameSession';
import { getTowerCoordinates } from '../engine/tower';
import type { Board, EndlessMode, GameMode, GameSessionState, LossReason, MoveResult } from '../engine/types';
import { Haptics } from '../haptics/haptics';
import { achievementText } from '../i18n/translations';
import type { MessageKey } from '../i18n/translations';
import { updateAndroidSystemBars } from '../native/androidBridge';
import { canRotate, GameCanvas, STUCK_TRAY_MS } from '../renderer/gameCanvas';
import { createSave, exportSaveCode, importSaveCode, isDailyPlayable, isEndlessMode, loadSave, localDate, MODES, recordFinish, recordMove,
  updateDailyStreak, updateSessionSave, writeSave } from '../storage/persistence';
import type { RunBest, SaveData } from '../storage/persistence';
import { applyTheme, isThemeUnlocked, THEME_IDS, THEMES } from '../themes/themes';
import { button, calendar, countdown, gameHud, gameSummary, home, locale, nav, NAV, runHistory, scoreBest, settings,
  starLine, stats, themes, toggle, TOGGLES, touchLiftControl, towerMap } from './views';
import type { Page } from './views';

type Modal = 'pause' | 'won' | 'lost' | 'restart-confirm' | 'reset' | 'reset-final' | 'backup-export' | 'backup-import';
type Toast = { label: MessageKey; name: string };
type GameGeometry = ReturnType<GameCanvas['getGeometry']>;
interface TestHandle {
  readonly view: Page;
  readonly session: Readonly<GameSessionState> | null;
  readonly geometry: GameGeometry | null;
}

declare global {
  interface Window { readonly __BLOCKSPIRE__: TestHandle }
}

const LOSS: Record<LossReason, MessageKey> = {
  'no-placement': 'lossPlacement', 'move-limit': 'lossMoves', bomb: 'lossBomb', timeout: 'lossTimeout',
};
const BACKUP_ERROR = { format: 'backupFormat', corrupt: 'backupCorrupt', unsupported: 'backupUnsupported' } as const;

export class BlockspireApp {
  private saveData = loadSave();
  private readonly audio = new Synth();
  private readonly haptics = new Haptics();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly view: HTMLElement;
  private readonly navigation: HTMLElement;
  private readonly dialog: HTMLDialogElement;
  private readonly toast: HTMLElement;
  private page: Page = 'home';
  private floor = getTowerCoordinates(this.saveData.highestUnlockedGlobalLevel).floor;
  private selectedDate = localDate();
  private historyMode: EndlessMode = 'classic';
  private session?: GameSession;
  private renderer?: GameCanvas;
  private modal?: Modal;
  private finishTimer?: number;
  private blitzTimer?: number;
  private lastBlitzTick?: number;
  private runBest?: RunBest;
  private displayedScore = 0;
  private scoreFrame = 0;
  private bestBannerTimer?: number;
  private timeBonusTimer?: number;
  private returnFocus?: HTMLElement;
  private rotateTarget = false;
  private zenTip?: MessageKey;
  private toasts: Toast[] = [];
  private toastTimer?: number;

  constructor(private root: HTMLElement) {
    root.innerHTML = '<div class="app-shell"><main id="view"></main><div id="navigation"></div>' +
      '<div class="toast" role="status" aria-live="polite" aria-atomic="true"></div>' +
      '<dialog class="dialog" aria-labelledby="modal-title"><div class="dialog-content"></div></dialog></div>';
    this.view = root.querySelector('#view')!;
    this.navigation = root.querySelector('#navigation')!;
    this.dialog = root.querySelector('dialog')!;
    this.toast = root.querySelector('.toast')!;
    root.addEventListener('pointerdown', () => this.audio.unlock(), { passive: true, capture: true });
    root.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') this.audio.unlock();
      if (event.key === 'Escape' && !this.dialog.open && this.page === 'game') {
        event.preventDefault();
        this.pause();
      }
    });
    root.addEventListener('click', this.click);
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (this.modal !== 'won' && this.modal !== 'lost') this.dismissDialog();
    });
    document.addEventListener('visibilitychange', () => {
      if (this.session?.state.mode !== 'blitz' || this.session.state.status !== 'playing') return;
      if (document.hidden) {
        if (this.syncBlitzClock()) this.saveSession();
        this.lastBlitzTick = undefined;
      } else if (!this.modal) this.lastBlitzTick = performance.now();
    });
    this.applySettings();
    unlockAchievements(this.saveData);
    this.renderPage();
    const app = this;
    Object.defineProperty(window, '__BLOCKSPIRE__', {
      value: Object.freeze({
        get view() { return app.page; },
        get session() { return app.session?.serialize().state ?? null; },
        get geometry() { return app.renderer?.getGeometry() ?? null; },
      } satisfies TestHandle),
    });
  }

  private get t() {
    return locale(this.saveData.settings.language);
  }

  handleBack(): boolean {
    if (this.dialog.open) {
      if (this.modal === 'won' || this.modal === 'lost') this.navigate('home');
      else this.dismissDialog();
    } else if (this.page === 'game' && (this.session?.state.status === 'playing' || this.rotateTarget)) {
      this.pause();
    } else if (this.page !== 'home') {
      this.navigate('home');
    } else {
      return false;
    }
    return true;
  }

  private applySettings(): void {
    const settings = this.saveData.settings;
    document.documentElement.lang = settings.language;
    applyTheme(THEMES[settings.activeTheme]);
    updateAndroidSystemBars(settings.activeTheme === 'sakura');
    this.audio.setEnabled(settings.soundEnabled);
    this.haptics.enabled = settings.hapticsEnabled;
    this.renderer?.setTouchLift(settings.touchLift);
  }

  private renderPage(preserveScroll = false, focusAction?: string): void {
    const previous = preserveScroll ? this.view.scrollTop : 0;
    const today = localDate();
    const t = this.t;
    const save = this.saveData;
    this.root.dataset.view = this.page;
    this.navigation.innerHTML = this.page === 'game' ? '' : nav(this.page, t);
    this.view.className = 'view view-' + this.page;
    switch (this.page) {
      case 'home':
        updateDailyStreak(save, today);
        const savedDate = save.savedSessions.daily?.state.level?.daily?.date;
        if (savedDate && !isDailyPlayable(savedDate, today)) {
          delete save.savedSessions.daily;
          writeSave(save);
        }
        this.view.innerHTML = home(save, today, t);
        break;
      case 'tower': this.view.innerHTML = towerMap(save, this.floor, t); break;
      case 'daily':
        updateDailyStreak(save, today);
        if (this.selectedDate.slice(0, 7) !== today.slice(0, 7)) this.selectedDate = today;
        this.view.innerHTML = calendar(save, today, this.selectedDate, t);
        break;
      case 'themes': this.view.innerHTML = themes(save, t); break;
      case 'stats': this.view.innerHTML = stats(save, this.historyMode, t); break;
      case 'settings': this.view.innerHTML = settings(save, t); break;
      case 'game': this.mountGame(); break;
    }
    this.view.scrollTop = previous;
    if (focusAction) this.view.querySelector<HTMLElement>('[data-action="' + CSS.escape(focusAction) + '"]')?.focus({ preventScroll: true });
  }

  private navigate(page: Page): void {
    if (this.session?.state.mode === 'zen' && this.session.state.status === 'lost') this.finishZenLoss();
    if (page === 'tower' && this.page !== 'game') this.floor = getTowerCoordinates(this.saveData.highestUnlockedGlobalLevel).floor;
    if (page === 'daily') this.selectedDate = this.session?.state.level?.daily?.date ?? localDate();
    this.detachGame();
    this.session = undefined;
    this.page = page;
    this.renderPage();
  }

  private play(mode: GameMode, globalLevel?: number): void {
    const today = localDate();
    const saved = this.saveData.savedSessions[mode];
    if (mode === 'tower') {
      const target = globalLevel ?? saved?.state.level?.tower?.globalLevel ?? this.saveData.highestUnlockedGlobalLevel;
      if (target > this.saveData.highestUnlockedGlobalLevel || target < 1 || !Number.isSafeInteger(target)) return;
      if (saved?.state.level?.tower?.globalLevel === target) this.openGame(GameSession.deserialize(saved));
      else this.newGame({ mode, ...getTowerCoordinates(target) });
    } else if (mode === 'daily') {
      this.playDaily(today);
    } else if (saved) this.openGame(GameSession.deserialize(saved), saved.runBest);
    else this.newGame({ mode });
  }

  private playDaily(date: string): void {
    if (!isDailyPlayable(date)) return;
    const saved = this.saveData.savedSessions.daily;
    if (saved?.state.level?.daily?.date === date) this.openGame(GameSession.deserialize(saved));
    else this.newGame({ mode: 'daily', date });
  }

  private newGame(options: GameSessionOptions): void {
    delete this.saveData.savedSessions[options.mode];
    writeSave(this.saveData);
    this.openGame(new GameSession(options));
  }

  private restart(): void {
    const state = this.session?.state;
    if (!state) return;
    if (state.mode === 'zen' && state.status === 'lost') this.finishZenLoss();
    if (state.mode === 'tower' && state.level?.tower) this.newGame({ mode: 'tower', ...state.level.tower });
    else if (state.mode === 'daily') this.newGame({ mode: 'daily', date: state.level?.daily?.date ?? localDate() });
    else if (state.mode !== 'tower') this.newGame({ mode: state.mode });
  }

  private detachGame(): void {
    clearInterval(this.blitzTimer);
    this.blitzTimer = undefined;
    this.lastBlitzTick = undefined;
    cancelAnimationFrame(this.scoreFrame);
    this.scoreFrame = 0;
    clearTimeout(this.bestBannerTimer);
    clearTimeout(this.timeBonusTimer);
    clearTimeout(this.finishTimer);
    this.finishTimer = undefined;
    this.renderer?.destroy();
    this.renderer = undefined;
    this.hideDialog(false);
    this.rotateTarget = false;
    this.zenTip = undefined;
  }

  private openGame(session: GameSession, savedRunBest?: RunBest): void {
    this.detachGame();
    this.session = session;
    const { mode, score } = session.state;
    this.runBest = isEndlessMode(mode)
      ? savedRunBest ?? { baseline: scoreBest(session.state, this.saveData), celebrated: false }
      : undefined;
    this.displayedScore = score;
    if (session.state.level?.tower) this.floor = session.state.level.tower.floor;
    this.page = 'game';
    this.renderPage();
    if (session.state.status !== 'playing') this.finish();
  }

  private mountGame(): void {
    const session = this.session!;
    this.view.innerHTML = '<header class="hud"><div class="hud-values"></div>' +
      '<div class="hud-celebration" role="status" aria-atomic="true"></div></header><div class="game-space"><canvas></canvas></div>' +
      '<footer class="game-footer"><div class="zen-tools"></div><p class="game-tip" aria-live="polite"></p></footer>';
    const canvas = this.view.querySelector('canvas')!;
    canvas.setAttribute('aria-label', this.t('board'));
    const { activeTheme, language, colorblindSymbols, touchLift, tutorialSeen } = this.saveData.settings;
    this.renderer = new GameCanvas(canvas, session, THEMES[activeTheme], language, colorblindSymbols, {
      pickup: () => { this.audio.play('pickup'); this.haptics.trigger('pickup'); },
      invalid: () => { this.audio.play('invalid'); this.haptics.trigger('invalid'); },
      beforePlace: () => session.state.mode !== 'blitz' || this.syncBlitzClock(),
      move: (move, before) => this.placed(move, before),
      rotate: index => this.rotatePiece(index),
    });
    this.renderer.setTouchLift(touchLift);
    this.renderer.setTutorialHint(!tutorialSeen);
    this.updateHud();
    if (session.state.mode === 'blitz' && session.state.status === 'playing') {
      this.lastBlitzTick = document.hidden ? undefined : performance.now();
      this.blitzTimer = window.setInterval(() => this.syncBlitzClock(), 100);
    }
  }

  private syncBlitzClock(): boolean {
    const session = this.session;
    if (!session || session.state.status !== 'playing') return false;
    if (this.lastBlitzTick === undefined) return true;
    const now = performance.now();
    const previousSeconds = Math.ceil((session.state.timeLeftMs ?? 0) / 1000);
    const expired = session.tick(now - this.lastBlitzTick);
    this.lastBlitzTick = now;
    const timer = this.view.querySelector('[data-countdown]');
    const time = session.state.timeLeftMs ?? 0;
    const label = countdown(time);
    if (timer && timer.textContent !== label) timer.textContent = label;
    timer?.closest('.blitz-time')?.classList.toggle('urgent', time <= 10_000);
    const seconds = Math.ceil(time / 1000);
    if (!document.hidden && !expired && seconds <= 10 && seconds < previousSeconds) this.audio.play('timerTick');
    if (expired) this.finish();
    return !expired;
  }

  private updateHud(): void {
    const session = this.session!;
    const t = this.t;
    const hud = this.view.querySelector<HTMLElement>('.hud-values')!;
    const pauseFocused = document.activeElement === hud.querySelector('[data-action="pause"]');
    const bonus = hud.querySelector('.time-bonus');
    hud.innerHTML = gameHud(session.state, this.saveData, t, this.displayedScore);
    if (bonus) hud.querySelector('.blitz-time dd')?.append(bonus);
    if (pauseFocused) hud.querySelector<HTMLElement>('[data-action="pause"]')?.focus({ preventScroll: true });
    const tools = this.view.querySelector<HTMLElement>('.zen-tools')!;
    const tip = this.view.querySelector<HTMLElement>('.game-tip')!;
    if (session.state.mode !== 'zen') {
      tools.hidden = true;
      tip.textContent = t('trayHint');
      return;
    }
    const history = session.undoCount;
    const rotationUsed = session.state.rotatedThisTray;
    const active = document.activeElement instanceof HTMLElement && tools.contains(document.activeElement)
      ? document.activeElement.dataset.action : undefined;
    tools.innerHTML =
      button('undo', '↶ ' + t('undo') + ' <small>' + history + '</small>', 'tool', history ? '' : 'disabled') +
      button('rotate', '↻ ' + t('rotate') + ' <small>' + (rotationUsed ? 0 : 1) + '</small>', 'tool',
        'aria-pressed="' + this.rotateTarget + '"' + (rotationUsed ? ' disabled' : '')) +
      button('refresh', '⤨ ' + t('refresh'), 'tool');
    tip.textContent = t(this.zenTip ?? 'trayHint');
    if (active) tools.querySelector<HTMLElement>('[data-action="' + CSS.escape(active) + '"]')?.focus({ preventScroll: true });
  }

  private saveSession(): void {
    if (this.session) updateSessionSave(this.saveData, this.session, this.runBest);
    writeSave(this.saveData);
  }

  private showScore(target: number): void {
    cancelAnimationFrame(this.scoreFrame);
    const startValue = this.displayedScore;
    const started = performance.now();
    const step = (time: number): void => {
      const progress = this.reducedMotion.matches || target <= startValue ? 1 : Math.max(0, Math.min(1, (time - started) / 240));
      this.displayedScore = Math.round(startValue + (target - startValue) * (1 - (1 - progress) ** 3));
      const node = this.view.querySelector('[data-score]');
      if (node) node.textContent = this.displayedScore.toLocaleString(this.saveData.settings.language);
      this.scoreFrame = progress < 1 ? requestAnimationFrame(step) : 0;
    };
    step(started);
  }

  private announceRecord(score: number): boolean {
    const record = this.runBest;
    if (!record || record.celebrated || !record.baseline || score <= record.baseline) return false;
    record.celebrated = true;
    const banner = this.view.querySelector('.hud-celebration')!;
    const text = document.createElement('strong');
    text.textContent = this.t('newBest');
    banner.replaceChildren(text);
    this.audio.play('newBest');
    this.haptics.trigger('win');
    this.bestBannerTimer = window.setTimeout(() => banner.replaceChildren(), 1900);
    return true;
  }

  private showTimeBonus(milliseconds: number): void {
    const container = this.view.querySelector('.blitz-time dd');
    if (!container || milliseconds <= 0) return;
    clearTimeout(this.timeBonusTimer);
    container.querySelector('.time-bonus')?.remove();
    const badge = document.createElement('strong');
    const seconds = Math.max(.1, Math.round(milliseconds / 100) / 10);
    badge.textContent = this.t('timeBonus', { seconds: seconds.toLocaleString(this.saveData.settings.language) });
    badge.className = 'time-bonus';
    container.append(badge);
    this.timeBonusTimer = window.setTimeout(() => badge.remove(), 1050);
  }

  private placed(move: MoveResult, before: Board): void {
    const state = this.session!.state;
    const existingThemes = THEME_IDS.filter(id => isThemeUnlocked(id, this.saveData));
    if (!this.saveData.settings.tutorialSeen) {
      this.saveData.settings.tutorialSeen = true;
      this.renderer?.setTutorialHint(false);
    }
    recordMove(this.saveData, state, move);
    const lines = move.clearedRows.length + move.clearedCols.length;
    this.audio.play('place');
    const newBest = this.announceRecord(state.score);
    if (!newBest) {
      this.haptics.trigger(lines >= 3 || move.allClear || move.triggeredBlasters.length ? 'bigClear' : lines ? 'clear' : 'place');
    }
    if (lines) this.audio.clear(lines, move.combo);
    if (Object.keys(move.collectedGems).length) this.audio.play('gem');
    if (move.shatteredIce || move.affectedCells.some(({ row, col }) => before[row][col]?.kind === 'ice')) this.audio.play('iceCrack');
    if (move.brokenCrates) this.audio.play('crateBreak');
    if (move.unlockedCells.length) this.audio.play('chainUnlock');
    if (move.triggeredBlasters.length) this.audio.play('blaster');
    if (move.defusedBombs.length) this.audio.play('bombDefuse');
    if (move.explodedBombs.length) this.audio.play('bombExplode');
    if (move.allClear) this.audio.play('allClear');
    this.zenTip = undefined;
    if (state.status === 'playing') {
      this.notifyUnlocks(existingThemes);
      this.saveSession();
    } else this.finish(existingThemes, newBest);
    this.updateHud();
    this.showScore(state.score);
    this.showTimeBonus(move.timeBonusMs);
  }

  private finish(existingThemes = THEME_IDS.filter(id => isThemeUnlocked(id, this.saveData)), newBest = false): void {
    const session = this.session!;
    const state = session.state;
    if (state.status === 'playing') return;
    clearInterval(this.blitzTimer);
    this.blitzTimer = undefined;
    this.lastBlitzTick = undefined;
    // Zen can recover from a stuck tray through the end screen.
    if (state.mode !== 'zen') recordFinish(this.saveData, state);
    this.notifyUnlocks(existingThemes);
    this.saveSession();
    if (state.status === 'won') {
      this.audio.play(state.level?.tower?.isFinale ? 'floorAscend' : 'win');
      this.haptics.trigger('win');
    } else if (state.lossReason !== 'bomb') {
      this.audio.play('lose');
      if (!newBest) this.haptics.trigger('lose');
    } else if (!newBest) this.haptics.trigger('bigClear');
    this.renderer?.setEnabled(false);
    this.queueFinishDialog(state);
  }

  private queueFinishDialog(state: Readonly<GameSessionState>): void {
    const stuck = state.lossReason === 'no-placement';
    if (stuck) this.renderer?.showStuckTray();
    clearTimeout(this.finishTimer);
    this.finishTimer = window.setTimeout(() => {
      this.finishTimer = undefined;
      this.showDialog(state.status === 'won' ? 'won' : 'lost');
    }, this.reducedMotion.matches ? 170 : stuck ? STUCK_TRAY_MS : 690);
  }

  private finishZenLoss(): void {
    if (this.session?.state.status !== 'lost') return;
    recordFinish(this.saveData, this.session.state);
    this.notifyUnlocks(THEME_IDS.filter(id => isThemeUnlocked(id, this.saveData)));
    this.saveSession();
  }

  private notifyUnlocks(previous: readonly (typeof THEME_IDS[number])[]): void {
    const language = this.saveData.settings.language;
    const earned: Toast[] = unlockAchievements(this.saveData).map(id => ({
      label: 'achievementUnlocked', name: achievementText(language, id).title,
    }));
    for (const id of THEME_IDS) {
      if (!previous.includes(id) && isThemeUnlocked(id, this.saveData)) {
        earned.push({ label: 'themeUnlocked', name: this.t(id) });
      }
    }
    if (!earned.length) return;
    this.audio.play('unlock');
    this.toasts.push(...earned);
    if (this.toastTimer === undefined) this.showNextToast();
  }

  private showNextToast(): void {
    const next = this.toasts.shift();
    this.toast.replaceChildren();
    this.toast.classList.toggle('visible', !!next);
    if (!next) return;
    const label = document.createElement('small');
    label.textContent = this.t(next.label);
    const name = document.createElement('strong');
    name.textContent = next.name;
    this.toast.append(label, name);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = undefined;
      this.showNextToast();
    }, 2600);
  }

  private pause(): void {
    if (this.session?.state.status === 'playing' && !this.modal) {
      if (this.session.state.mode === 'blitz') {
        if (!this.syncBlitzClock()) return;
        this.lastBlitzTick = undefined;
        this.saveSession();
      }
      this.showDialog('pause');
    }
    else if (this.rotateTarget && this.session?.state.status === 'lost') {
      this.setRotateTarget(false);
      this.showDialog('lost');
    }
  }

  private setRotateTarget(enabled: boolean, tip?: MessageKey): void {
    this.rotateTarget = enabled;
    this.zenTip = tip;
    this.renderer?.setRotateTarget(enabled);
    this.updateHud();
  }

  private targetRotation(): void {
    const state = this.session?.state;
    if (!state || state.mode !== 'zen' || state.rotatedThisTray) return;
    if (this.rotateTarget) {
      this.setRotateTarget(false);
      if (state.status === 'lost') this.showDialog('lost');
      return;
    }
    if (!state.tray.some(canRotate)) {
      this.setRotateTarget(false, 'rotateNone');
      return;
    }
    if (this.modal === 'lost') this.hideDialog();
    this.setRotateTarget(true, 'rotateReady');
  }

  private rotatePiece(index: number): boolean {
    const session = this.session!;
    if (!canRotate(session.state.tray[index])) {
      this.setRotateTarget(true, 'rotateSymmetric');
      return false;
    }
    if (!session.rotateTrayPiece(index)) return false;
    this.audio.play('button');
    this.haptics.trigger('place');
    this.setRotateTarget(false, 'rotateUsed');
    this.saveSession();
    if (session.state.status === 'lost') {
      this.renderer?.setEnabled(false);
      this.queueFinishDialog(session.state);
    }
    return true;
  }

  private adjustZen(action: 'undo' | 'refresh'): void {
    const session = this.session;
    if (!session || session.state.mode !== 'zen') return;
    const changed = action === 'undo' ? session.undo() : session.refreshTray();
    if (!changed) return;
    clearTimeout(this.finishTimer);
    this.finishTimer = undefined;
    this.setRotateTarget(false);
    this.showScore(session.state.score);
    this.saveSession();
    this.renderer?.sync(action === 'refresh');
    if (session.state.status === 'playing') this.hideDialog();
    else this.showDialog('lost');
  }

  private showDialog(modal: Modal): void {
    const t = this.t;
    const state = this.session?.state;
    let title: string;
    let content: string;
    switch (modal) {
      case 'pause':
        title = t('pause');
        content = '<div class="quick-toggles">' +
          toggle('soundEnabled', this.saveData.settings.soundEnabled, t) +
          toggle('hapticsEnabled', this.saveData.settings.hapticsEnabled, t) +
          touchLiftControl(this.saveData.settings.touchLift, t) + '</div>' +
          button('close-dialog', t('resume'), 'primary') + button('restart', t('restart')) + button('nav:home', t('backHome'), 'subtle');
        break;
      case 'restart-confirm':
        title = t('restartQuestion');
        content = '<p>' + t('restartDetails') + '</p>' + button('confirm-restart', t('restart'), 'danger') +
          button('close-dialog', t('cancel'));
        break;
      case 'won': {
        if (!state) return;
        const tower = state.level?.tower;
        title = t(tower?.isFinale ? 'floorAscend' : 'victory');
        content = starLine(state.stars, t) +
          (tower?.isFinale ? '<p class="ascend">' + t('floorAscendDesc', { floor: tower.floor + 1 }) + '</p>' : '') +
          gameSummary(state, this.saveData, t) +
          (tower ? button('next-level', t(tower.isFinale ? 'nextFloor' : 'nextLevel'), 'primary') : '') +
          button('restart', t('replay'), tower ? 'secondary' : 'primary') +
          (tower ? button('nav:tower', t('towerMap'), 'subtle') : button('nav:daily', t('calendar'), 'subtle')) +
          button('nav:home', t('home'), 'subtle');
        break;
      }
      case 'lost':
        if (!state) return;
        title = t('gameOver');
        content = '<p>' + t(LOSS[state.lossReason ?? 'no-placement']) + '</p>' + gameSummary(state, this.saveData, t) +
          (state.mode === 'zen' ? '<div class="recovery">' +
            button('undo', t('undo'), 'tool', this.session?.undoCount ? '' : 'disabled') +
            button('rotate', t('rotate'), 'tool', !state.rotatedThisTray && state.tray.some(canRotate) ? '' : 'disabled') +
            button('refresh', t('refresh'), 'tool') + '</div>' : '') +
          button('restart', t('playAgain'), 'primary') + button('nav:home', t('home'), 'subtle');
        break;
      case 'reset':
        title = t('resetQuestion');
        content = '<p>' + t('resetDetails') + '</p>' + button('reset-next', t('continued')) + button('close-dialog', t('cancel'), 'subtle');
        break;
      case 'reset-final':
        title = t('resetFinal');
        content = button('close-dialog', t('cancel')) + button('erase', t('erase'), 'danger');
        break;
      case 'backup-export':
      case 'backup-import': {
        const exporting = modal === 'backup-export';
        title = t(exporting ? 'exportBackup' : 'importBackup');
        content = '<p>' + t(exporting ? 'backupExportHelp' : 'backupImportHelp') + '</p>' +
          '<label for="backup-code">' + t('backupCode') + '</label>' +
          '<textarea id="backup-code" class="backup-code" rows="5" spellcheck="false" autocapitalize="off" ' +
          'autocomplete="off" aria-describedby="backup-feedback"' + (exporting ? ' readonly' : '') + '></textarea>' +
          '<p id="backup-feedback" class="backup-feedback" role="status"></p>' +
          (exporting ? button('backup-copy', t('copyCode'), 'primary') : button('backup-restore', t('restoreBackup'), 'primary')) +
          button('close-dialog', t(exporting ? 'close' : 'cancel'), 'subtle');
        break;
      }
    }
    this.modal = modal;
    this.dialog.dataset.modal = modal;
    this.dialog.classList.toggle('finale', modal === 'won' && state?.level?.tower?.isFinale === true);
    this.dialog.querySelector('.dialog-content')!.innerHTML = '<h2 id="modal-title" tabindex="-1">' + title + '</h2>' + content;
    if (!this.dialog.open) {
      this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      this.dialog.showModal();
    }
    this.dialog.querySelector<HTMLElement>('#modal-title')?.focus({ preventScroll: true });
    this.renderer?.setEnabled(false);
  }

  private hideDialog(restoreFocus = true): void {
    if (restoreFocus && this.modal === 'pause' && this.session?.state.mode === 'blitz' && !document.hidden) {
      this.lastBlitzTick = performance.now();
    }
    if (this.dialog.open) this.dialog.close();
    this.modal = undefined;
    this.renderer?.setEnabled(true);
    if (restoreFocus && this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = undefined;
  }

  private dismissDialog(): void {
    if (this.modal === 'restart-confirm') {
      this.showDialog('pause');
      this.dialog.querySelector<HTMLElement>('[data-action="restart"]')?.focus({ preventScroll: true });
    } else this.hideDialog();
  }

  private exportBackup(): void {
    this.showDialog('backup-export');
    const field = this.dialog.querySelector<HTMLTextAreaElement>('.backup-code')!;
    field.value = exportSaveCode(this.saveData);
    void this.copyBackup(false);
  }

  private async copyBackup(selectOnFailure: boolean): Promise<void> {
    if (this.modal !== 'backup-export') return;
    const field = this.dialog.querySelector<HTMLTextAreaElement>('.backup-code')!;
    const feedback = this.dialog.querySelector<HTMLElement>('.backup-feedback')!;
    try {
      await navigator.clipboard.writeText(field.value);
      if (feedback.isConnected) feedback.textContent = this.t('copied');
      return;
    } catch {
      if (!field.isConnected) return;
    }
    const active = document.activeElement;
    field.focus();
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* The selected code remains available for manual copying. */ }
    if (copied || !selectOnFailure) {
      if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
    }
    if (copied) feedback.textContent = this.t('copied');
    else if (selectOnFailure) feedback.textContent = this.t('copyManually');
  }

  private restoreBackup(): void {
    if (this.modal !== 'backup-import') return;
    const field = this.dialog.querySelector<HTMLTextAreaElement>('.backup-code')!;
    const feedback = this.dialog.querySelector<HTMLElement>('.backup-feedback')!;
    const result = importSaveCode(field.value);
    if (!result.ok) {
      field.setAttribute('aria-invalid', 'true');
      feedback.textContent = this.t(BACKUP_ERROR[result.reason]);
      field.focus();
      return;
    }
    unlockAchievements(result.save);
    if (!writeSave(result.save)) {
      field.removeAttribute('aria-invalid');
      feedback.textContent = this.t('backupStorage');
      return;
    }
    this.saveData = result.save;
    this.floor = getTowerCoordinates(result.save.highestUnlockedGlobalLevel).floor;
    this.selectedDate = localDate();
    this.historyMode = 'classic';
    this.hideDialog();
    this.applySettings();
    this.renderPage(true, 'backup-import');
    clearTimeout(this.toastTimer);
    this.toasts = [{ label: 'backupRestored', name: 'BLOCKSPIRE' }];
    this.showNextToast();
  }

  private reset(): void {
    if (this.modal !== 'reset-final') return;
    const previous = this.saveData.settings;
    this.saveData = createSave(previous.language);
    this.saveData.settings = { ...previous, activeTheme: 'midnight' };
    this.floor = 1;
    this.toasts = [];
    clearTimeout(this.toastTimer);
    this.toastTimer = undefined;
    this.showNextToast();
    this.hideDialog();
    this.applySettings();
    writeSave(this.saveData);
    this.renderPage(true, 'reset');
  }

  private click = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-action]') : null;
    const action = target?.dataset.action;
    if (!target || target.disabled || !action) return;
    const [kind, value] = action.split(':');
    this.audio.play('button');
    switch (kind) {
      case 'nav':
        if (NAV.some(page => page === value) || value === 'daily') this.navigate(value as Page);
        break;
      case 'play':
        if (MODES.some(mode => mode === value)) this.play(value as GameMode);
        break;
      case 'level': this.play('tower', Number(value)); break;
      case 'play-date': this.playDaily(value); break;
      case 'floor': {
        const highest = getTowerCoordinates(this.saveData.highestUnlockedGlobalLevel).floor;
        this.floor = Math.max(1, Math.min(highest, this.floor + Number(value)));
        this.renderPage(false, action);
        break;
      }
      case 'date':
        this.selectedDate = value;
        this.renderPage(true, action);
        break;
      case 'runs': {
        if (this.page !== 'stats' || !isEndlessMode(value as GameMode)) return;
        this.historyMode = value as EndlessMode;
        const history = this.view.querySelector<HTMLElement>('.run-history')!;
        history.innerHTML = runHistory(this.saveData, this.historyMode, this.t);
        history.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
        break;
      }
      case 'theme': {
        const id = THEME_IDS.find(id => id === value);
        if (!id || !isThemeUnlocked(id, this.saveData)) return;
        this.saveData.settings.activeTheme = id;
        this.applySettings();
        writeSave(this.saveData);
        this.renderPage(true, action);
        break;
      }
      case 'language':
        if (value !== 'de' && value !== 'en') return;
        this.saveData.settings.language = value;
        this.applySettings();
        writeSave(this.saveData);
        this.renderPage(true, action);
        break;
      case 'toggle': {
        const key = TOGGLES.find(key => key === value);
        if (!key) return;
        const next = !this.saveData.settings[key];
        this.saveData.settings[key] = next;
        this.applySettings();
        if (next && key === 'soundEnabled') { this.audio.unlock(); this.audio.play('button'); }
        if (next && key === 'hapticsEnabled') this.haptics.trigger('place');
        writeSave(this.saveData);
        target.setAttribute('aria-checked', String(next));
        break;
      }
      case 'touch-lift': {
        if (value !== 'low' && value !== 'normal' && value !== 'high') return;
        this.saveData.settings.touchLift = value;
        this.renderer?.setTouchLift(value);
        writeSave(this.saveData);
        target.closest('.segmented')?.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        target.setAttribute('aria-pressed', 'true');
        break;
      }
      case 'pause': this.pause(); break;
      case 'close-dialog': this.dismissDialog(); break;
      case 'restart': {
        const state = this.session?.state;
        if (this.modal === 'pause' && state && (state.moves > 0 || state.score > 0)) this.showDialog('restart-confirm');
        else this.restart();
        break;
      }
      case 'confirm-restart': if (this.modal === 'restart-confirm') this.restart(); break;
      case 'next-level': {
        const tower = this.session?.state.level?.tower;
        if (tower && this.session?.state.status === 'won') {
          const next = getTowerCoordinates(tower.globalLevel + 1);
          this.floor = next.floor;
          this.newGame({ mode: 'tower', ...next });
        }
        break;
      }
      case 'undo':
      case 'refresh': this.adjustZen(kind); break;
      case 'rotate': this.targetRotation(); break;
      case 'reset': this.showDialog('reset'); break;
      case 'reset-next': this.showDialog('reset-final'); break;
      case 'erase': this.reset(); break;
      case 'backup-export': this.exportBackup(); break;
      case 'backup-import': this.showDialog('backup-import'); break;
      case 'backup-copy': void this.copyBackup(true); break;
      case 'backup-restore': this.restoreBackup(); break;
    }
  };
}
