// The game's sound effects, made in the browser with Web Audio so there are no audio files to
// load. They are short and quiet: polish, never a feature. Nothing sounds until the player's
// first tap, because a browser only lets a page make sound after one.

/** The moments that make a sound. */
export type SoundName =
  /** An item picked up. */
  | 'tap'
  /** An item put back. */
  | 'untap'
  /** A match found: two rising notes. */
  | 'found'
  /** Three items that are not a match. */
  | 'wrong'
  /** A match that was already found. */
  | 'repeat'
  /** The last match found: the notes, then a closing phrase. */
  | 'finish';

export const MUTED_KEY = 'tern.muted';

/**
 * With `machine`, a sewing machine runs after the notes of `found` (briefly) and of `finish` (for
 * longer, with the closing phrase after it). This is how long after the tap each run starts and
 * how long it lasts, in seconds.
 */
export const FOUND_RUN = { delay: 0.4, length: 0.3 } as const;
export const FINISH_RUN = { delay: 0.5, length: 1.5 } as const;

/**
 * With `machine`, the finished cloth is then flicked: a soft thump as a wave runs through it.
 * This is how long the wave takes, in seconds; the closing phrase follows it.
 */
export const FINISH_WAVE = 0.7;

const readMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
};

let muted: boolean | null = null;
const listeners = new Set<() => void>();

/** True when the player has turned the sounds off on this device. */
export const isMuted = (): boolean => {
  muted ??= readMuted();
  return muted;
};

/** Calls `listener` whenever the sounds are turned on or off. Returns the function that stops it. */
export const subscribeMuted = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

type Engine = {
  context: AudioContext;
  /** Everything plays through this, so turning the sounds off silences what is already playing. */
  master: GainNode;
  /** A second of white noise, the raw material of the ticks. */
  noise: AudioBuffer;
};

let engine: Engine | null = null;
/** The output of the finish sound while it plays, so it can be cut short. */
let finishing: GainNode | null = null;

const MASTER_GAIN = 0.8;

const getEngine = (): Engine | null => {
  if (engine !== null) return engine;
  if (typeof AudioContext === 'undefined') return null;
  try {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = isMuted() ? 0 : MASTER_GAIN;
    master.connect(context.destination);
    const noise = context.createBuffer(
      1,
      context.sampleRate,
      context.sampleRate
    );
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.random() * 2 - 1;
    }
    engine = { context, master, noise };
    return engine;
  } catch {
    return null;
  }
};

/** Turns the sounds on or off and remembers the choice on this device. */
export const setMuted = (value: boolean): void => {
  muted = value;
  try {
    localStorage.setItem(MUTED_KEY, value ? '1' : '0');
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  if (engine !== null) {
    engine.master.gain.setTargetAtTime(
      value ? 0 : MASTER_GAIN,
      engine.context.currentTime,
      0.01
    );
  }
  for (const listener of listeners) listener();
};

/** A short burst of filtered noise: a pin into cloth, or one stitch of the machine. */
const tick = (
  { context, noise }: Engine,
  out: AudioNode,
  at: number,
  frequency: number,
  gain: number,
  length = 0.03
): void => {
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 1.2;
  const level = context.createGain();
  level.gain.setValueAtTime(gain, at);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(level).connect(out);
  source.start(at, Math.random() * 0.5, length + 0.02);
};

/** A soft tone that starts at once and dies away, sliding from one pitch to another. */
const tone = (
  { context }: Engine,
  out: AudioNode,
  at: number,
  shape: OscillatorType,
  from: number,
  to: number,
  gain: number,
  length: number
): void => {
  const oscillator = context.createOscillator();
  oscillator.type = shape;
  oscillator.frequency.setValueAtTime(from, at);
  if (to !== from) {
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  }
  const level = context.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(level).connect(out);
  oscillator.start(at);
  oscillator.stop(at + length + 0.02);
};

/** A plucked note: a triangle wave with a quiet octave above it. */
const pluck = (
  engine: Engine,
  out: AudioNode,
  at: number,
  frequency: number,
  gain: number,
  length = 0.32
): void => {
  tone(engine, out, at, 'triangle', frequency, frequency, gain, length);
  tone(
    engine,
    out,
    at,
    'sine',
    frequency * 2,
    frequency * 2,
    gain * 0.25,
    length * 0.6
  );
};

/** The sewing machine running: a quick row of stitches over a low hum that fades in and out. */
const machine = (
  engine: Engine,
  out: AudioNode,
  at: number,
  length: number
): void => {
  const { context } = engine;
  const hum = context.createOscillator();
  hum.type = 'sawtooth';
  hum.frequency.setValueAtTime(70, at);
  hum.frequency.linearRampToValueAtTime(92, at + Math.min(0.25, length / 2));
  hum.frequency.setValueAtTime(92, at + length - 0.12);
  hum.frequency.linearRampToValueAtTime(70, at + length);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 320;
  const level = context.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(0.035, at + 0.08);
  level.gain.setValueAtTime(0.035, at + length - 0.1);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  hum.connect(filter).connect(level).connect(out);
  hum.start(at);
  hum.stop(at + length + 0.02);
  const stitch = 1 / 15;
  for (let t = 0.03; t < length - 0.02; t += stitch) {
    tick(engine, out, at + t, 2400, 0.05, 0.022);
    tick(engine, out, at + t + stitch / 2, 900, 0.025, 0.02);
  }
};

const E5 = 659.25;
const A5 = 880;
const C6 = 1046.5;
const E6 = 1318.5;

const schedule = (
  engine: Engine,
  out: AudioNode,
  name: SoundName,
  machineRuns: boolean
): void => {
  const at = engine.context.currentTime + 0.005;
  switch (name) {
    case 'tap':
      tick(engine, out, at, 1700, 0.16);
      tone(engine, out, at, 'sine', 300, 190, 0.1, 0.07);
      return;
    case 'untap':
      tick(engine, out, at, 1100, 0.12);
      tone(engine, out, at, 'sine', 220, 150, 0.08, 0.07);
      return;
    case 'found':
      pluck(engine, out, at, E5, 0.13);
      pluck(engine, out, at + 0.09, A5, 0.13);
      if (machineRuns) {
        machine(engine, out, at + FOUND_RUN.delay, FOUND_RUN.length);
      }
      return;
    case 'wrong':
      tone(engine, out, at, 'sine', 150, 72, 0.22, 0.2);
      tick(engine, out, at, 380, 0.08, 0.05);
      return;
    case 'repeat':
      tick(engine, out, at, 1300, 0.12);
      tone(engine, out, at, 'sine', 240, 240, 0.07, 0.05);
      tick(engine, out, at + 0.11, 1300, 0.12);
      tone(engine, out, at + 0.11, 'sine', 240, 240, 0.07, 0.05);
      return;
    case 'finish': {
      pluck(engine, out, at, E5, 0.13);
      pluck(engine, out, at + 0.09, A5, 0.13);
      let end = at + 0.35;
      if (machineRuns) {
        machine(engine, out, at + FINISH_RUN.delay, FINISH_RUN.length);
        const flick = at + FINISH_RUN.delay + FINISH_RUN.length;
        tick(engine, out, flick, 240, 0.3, 0.3);
        tone(engine, out, flick, 'sine', 120, 60, 0.14, 0.35);
        end = flick + FINISH_WAVE * 0.6;
      }
      pluck(engine, out, end, A5, 0.12, 0.4);
      pluck(engine, out, end + 0.11, C6, 0.12, 0.4);
      pluck(engine, out, end + 0.22, E6, 0.13, 0.7);
      return;
    }
  }
};

/**
 * Plays a sound. Call it from the handler of the tap that causes it. It does nothing when the
 * sounds are off or the browser has no Web Audio. `machine` adds the sewing machine to the sounds
 * that have one.
 */
export const playSound = (name: SoundName, machine = false): void => {
  if (isMuted()) return;
  const current = getEngine();
  if (current === null) return;
  try {
    if (current.context.state === 'suspended') void current.context.resume();
    const out = current.context.createGain();
    out.connect(current.master);
    if (name === 'finish') finishing = out;
    schedule(current, out, name, machine);
  } catch (error) {
    console.warn('A sound could not be played.', error);
  }
};

/** Fades out the finish sound if it is still playing, for a player who skips ahead. */
export const stopFinishSound = (): void => {
  if (engine === null || finishing === null) return;
  finishing.gain.setTargetAtTime(0, engine.context.currentTime, 0.04);
  finishing = null;
};
