type Cue =
  | 'pickup' | 'place' | 'invalid' | 'gem' | 'iceCrack' | 'crateBreak'
  | 'chainUnlock' | 'blaster' | 'newBest' | 'timerTick'
  | 'bombDefuse' | 'bombExplode' | 'allClear' | 'win' | 'floorAscend' | 'lose' | 'button' | 'unlock';

type Note = [frequency: number, length: number, volume: number, delay?: number,
  wave?: OscillatorType, glide?: number];
type Noise = [filter: BiquadFilterType, frequency: number, length: number, volume: number,
  delay?: number, glide?: number, resonance?: number];

const CUES: Record<Cue, Note[]> = {
  pickup: [[355, .065, .13, 0, 'sine', 520]],
  place: [[160, .095, .23, 0, 'triangle', 76], [510, .036, .06], [73, .14, .14, 0, 'sine', 39]],
  invalid: [[160, .13, .16, 0, 'triangle', 95]],
  gem: [[880, .13, .12], [1318, .21, .10, .047], [1760, .21, .05, .093]],
  iceCrack: [[1640, .05, .10, 0, 'triangle', 690], [2360, .07, .08, .035, 'triangle', 940]],
  crateBreak: [[330, .10, .13, 0, 'triangle', 125], [650, .06, .09, .023, 'triangle', 195]],
  chainUnlock: [[1673, .125, .09], [2557, .08, .065, .019], [3061, .14, .048, .04], [843, .16, .06, .053]],
  blaster: [[180, .21, .12, 0, 'triangle', 1520], [125, .33, .27, .12, 'sine', 38],
    [1040, .22, .08, .14, 'triangle', 270]],
  newBest: [[523, .16, .11], [659, .19, .12, .055], [784, .22, .12, .11], [1047, .34, .15, .17],
    [1319, .38, .09, .23], [2093, .29, .037, .23]],
  timerTick: [[940, .028, .06, 0, 'triangle', 580]],
  bombDefuse: [[480, .08, .13], [720, .13, .12, .065], [960, .21, .10, .13]],
  bombExplode: [[155, .39, .25, 0, 'triangle', 38], [1400, .23, .10, 0, 'triangle', 60]],
  allClear: [[523, .16, .16], [659, .17, .14, .07], [784, .21, .14, .14], [1047, .42, .14, .22]],
  win: [[523, .15, .12], [659, .17, .13, .08], [784, .26, .12, .16], [1047, .38, .10, .25]],
  floorAscend: [[392, .24, .11], [523, .24, .11, .10], [659, .24, .11, .20], [784, .27, .11, .30],
    [1047, .50, .13, .43], [1318, .46, .07, .43], [1568, .49, .07, .43]],
  lose: [[392, .22, .12], [294, .25, .12, .105], [196, .34, .12, .23]],
  button: [[450, .045, .085, 0, 'sine', 550]],
  unlock: [[698, .10, .10], [880, .13, .10, .065], [1047, .26, .11, .13]],
};

const NOISE_CUES: Partial<Record<Cue, readonly Noise[]>> = {
  place: [['lowpass', 120, .12, .65, 0, 48, 2.4]],
  iceCrack: [['highpass', 3700, .08, .15], ['highpass', 5100, .062, .11, .034]],
  crateBreak: [['bandpass', 910, .12, .34, 0, 360, 1.1], ['bandpass', 1850, .065, .22, .023, 640]],
  chainUnlock: [['bandpass', 3200, .12, .24, 0, 1650, 4], ['highpass', 5500, .086, .11, .031]],
  blaster: [['bandpass', 240, .23, .22, 0, 4500, 2], ['lowpass', 138, .34, .73, .12, 46, 2.4]],
  timerTick: [['highpass', 2800, .029, .10]],
};

export class Synth {
  private context?: AudioContext;
  private output?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.output && this.context) this.output.gain.setTargetAtTime(enabled ? .46 : 0, this.context.currentTime, .012);
  }

  unlock(): void {
    if (!this.enabled) return;
    try {
      const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      if (!this.context || this.context.state === 'closed') {
        this.context = new Audio();
        this.noiseBuffer = undefined;
        this.output = this.context.createGain();
        this.output.gain.value = .46;
        this.output.connect(this.context.destination);
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch {
      // An unavailable output device or browser audio policy can keep audio disabled.
    }
  }

  play(cue: Cue): void {
    this.notes(CUES[cue], cue === 'allClear' || cue === 'floorAscend');
    for (const layer of NOISE_CUES[cue] ?? []) this.playNoise(...layer);
  }

  clear(lineCount: number, combo: number): void {
    const root = 392 * 2 ** (Math.min(8, Math.max(0, combo - 1)) / 12);
    const scale = [0, 2, 4, 7, 9, 12, 14];
    const notes: Note[] = [];
    for (let step = 0; step < Math.min(scale.length, 2 + lineCount); step++) {
      const frequency = root * 2 ** (scale[step] / 12);
      notes.push([frequency, .22, .15, step * .044, 'triangle']);
      notes.push([frequency * 3, .085, .024, step * .044]);
    }
    if (lineCount >= 2) {
      notes.push([root * 2, .44, .075, .12], [root * 2.5, .39, .051, .14], [root * 3, .46, .045, .15]);
      notes.push([90, .24, .17, 0, 'sine', 38]);
      this.playNoise('lowpass', 126, .21, .65, 0, 50, 2.5);
    }
    this.notes(notes, combo >= 2 || lineCount >= 2);
  }

  private playNoise(filterType: BiquadFilterType, frequency: number, length: number, volume: number,
    delay = 0, glide?: number, resonance = .7): void {
    const ctx = this.context;
    const output = this.output;
    if (!this.enabled || !ctx || !output || ctx.state !== 'running') return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const voice = ctx.createBufferSource();
    voice.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    const envelope = ctx.createGain();
    const start = ctx.currentTime + delay;
    filter.type = filterType;
    filter.Q.value = resonance;
    filter.frequency.setValueAtTime(frequency, start);
    if (glide) filter.frequency.exponentialRampToValueAtTime(glide, start + length);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + .004);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
    voice.connect(filter).connect(envelope).connect(output);
    voice.onended = () => { voice.disconnect(); filter.disconnect(); envelope.disconnect(); };
    voice.start(start, Math.random() * (1 - length), length);
  }

  private notes(notes: readonly Note[], echo = false): void {
    const ctx = this.context;
    const output = this.output;
    if (!this.enabled || !ctx || !output || ctx.state !== 'running') return;
    const start = ctx.currentTime;
    const echoInput = echo ? this.echo(ctx, output, notes) : undefined;
    for (const [frequency, length, volume, delay = 0, wave = 'sine', glide] of notes) {
      const time = start + delay;
      const voice = ctx.createOscillator();
      const envelope = ctx.createGain();
      voice.type = wave;
      voice.frequency.setValueAtTime(frequency, time);
      if (glide) voice.frequency.exponentialRampToValueAtTime(glide, time + length);
      envelope.gain.setValueAtTime(.0001, time);
      envelope.gain.exponentialRampToValueAtTime(volume, time + .007);
      envelope.gain.exponentialRampToValueAtTime(.0001, time + length);
      voice.connect(envelope).connect(output);
      if (echoInput) envelope.connect(echoInput);
      voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
      voice.start(time);
      voice.stop(time + length + .015);
    }
  }

  private echo(ctx: AudioContext, output: GainNode, notes: readonly Note[]): GainNode {
    const send = ctx.createGain();
    send.gain.value = .19;
    const delay = ctx.createDelay(.25);
    delay.delayTime.value = .124;
    const damping = ctx.createBiquadFilter();
    damping.type = 'lowpass';
    damping.frequency.value = 2200;
    const feedback = ctx.createGain();
    feedback.gain.value = .27;
    send.connect(delay).connect(damping).connect(output);
    damping.connect(feedback).connect(delay);

    // Use audio time so suspending the context does not truncate the echo tail.
    const cleanup = ctx.createConstantSource();
    const duration = Math.max(...notes.map(([, length, , offset = 0]) => length + offset));
    cleanup.offset.value = 0;
    cleanup.connect(send);
    cleanup.onended = () => {
      cleanup.disconnect();
      send.disconnect();
      delay.disconnect();
      damping.disconnect();
      feedback.disconnect();
    };
    cleanup.start();
    cleanup.stop(ctx.currentTime + duration + .8);
    return send;
  }
}
