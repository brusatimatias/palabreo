// Game sounds (docs/SPEC.md §7.8, §7.13): short effects for a hit, a full word, the goal, the
// last 10 seconds and the level end, played by the game page itself. They are synthesized
// with Web Audio (our own tones, no third-party recordings, so there is no license to track),
// at a low volume, and stay silent when the streamer turns `soundEnabled` off.
import type { ServerMessage } from '@palabreo/shared';

export type SoundName = 'found' | 'fullWord' | 'goal' | 'tick' | 'levelPassed' | 'levelFailed';

/** Seconds left in which every second ticks (§7.8 "10 segundos finales"). */
export const TICK_SECONDS = 10;

/** Overall volume: low by default (§7.8). */
export const MASTER_VOLUME = 0.12;

type Note = {
  /** Hz. */
  frequency: number;
  /** Seconds from the start of the sound. */
  at: number;
  duration: number;
  type?: OscillatorType;
  /** Relative to the master volume. */
  gain?: number;
};

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;
const E6 = 1318.51;
const G4 = 392;
const E4 = 329.63;
const C4 = 261.63;

/** Each sound as a few short notes: bright arpeggios up for good news, a soft fall down. */
export const SOUNDS: Readonly<Record<SoundName, readonly Note[]>> = {
  found: [
    { frequency: E5, at: 0, duration: 0.09 },
    { frequency: G5, at: 0.07, duration: 0.14 },
  ],
  fullWord: [
    { frequency: C5, at: 0, duration: 0.09 },
    { frequency: E5, at: 0.07, duration: 0.09 },
    { frequency: G5, at: 0.14, duration: 0.09 },
    { frequency: C6, at: 0.21, duration: 0.22 },
  ],
  goal: [
    { frequency: G5, at: 0, duration: 0.12, type: 'triangle' },
    { frequency: C6, at: 0.1, duration: 0.12, type: 'triangle' },
    { frequency: E6, at: 0.2, duration: 0.3, type: 'triangle' },
  ],
  tick: [{ frequency: 880, at: 0, duration: 0.05, type: 'square', gain: 0.35 }],
  levelPassed: [
    { frequency: C5, at: 0, duration: 0.14, type: 'triangle' },
    { frequency: E5, at: 0.12, duration: 0.14, type: 'triangle' },
    { frequency: G5, at: 0.24, duration: 0.14, type: 'triangle' },
    { frequency: C6, at: 0.36, duration: 0.4, type: 'triangle' },
  ],
  levelFailed: [
    { frequency: G4, at: 0, duration: 0.18, type: 'triangle' },
    { frequency: E4, at: 0.16, duration: 0.18, type: 'triangle' },
    { frequency: C4, at: 0.32, duration: 0.4, type: 'triangle' },
  ],
};

/** The sounds a server message calls for (the countdown ticks come from the clock instead). */
export function soundsFor(message: ServerMessage): SoundName[] {
  switch (message.type) {
    case 'word.found':
      return [message.isFullWord ? 'fullWord' : 'found'];
    case 'goal.reached':
      return ['goal'];
    case 'round.ended':
      return [message.result === 'passed' ? 'levelPassed' : 'levelFailed'];
    default:
      return [];
  }
}

/**
 * The whole second the countdown is in, when it should tick: 10 down to 1 in the last
 * `TICK_SECONDS` of a running round, null otherwise. A tick plays when this changes.
 */
export function countdownSecond(timeLeftMs: number): number | null {
  if (timeLeftMs <= 0) return null;
  const second = Math.ceil(timeLeftMs / 1000);
  return second <= TICK_SECONDS ? second : null;
}

type AudioLike = Pick<
  AudioContext,
  'currentTime' | 'destination' | 'state' | 'resume' | 'createOscillator' | 'createGain'
>;

/**
 * Plays the sounds on one AudioContext, created on first use. Browsers keep it suspended
 * until the page gets a click or key press; `unlock` resumes it then, and sounds asked for
 * before that are dropped (nothing queues up to burst out later).
 */
export class SoundPlayer {
  private context: AudioLike | null = null;

  constructor(
    private readonly createContext: () => AudioLike | null = () =>
      typeof AudioContext === 'undefined' ? null : new AudioContext(),
  ) {}

  unlock(): void {
    const context = this.audio();
    if (context?.state === 'suspended') void context.resume().catch(() => undefined);
  }

  play(name: SoundName): void {
    const context = this.audio();
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    for (const note of SOUNDS[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = note.type ?? 'sine';
      oscillator.frequency.value = note.frequency;
      const begin = start + note.at;
      const end = begin + note.duration;
      const peak = MASTER_VOLUME * (note.gain ?? 1);
      // A quick attack and an exponential release: no clicks at the edges.
      gain.gain.setValueAtTime(0.0001, begin);
      gain.gain.exponentialRampToValueAtTime(peak, begin + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(begin);
      oscillator.stop(end + 0.02);
    }
  }

  private audio(): AudioLike | null {
    this.context ??= this.createContext();
    return this.context;
  }
}

let shared: SoundPlayer | null = null;

/**
 * The page's one sound player. The room screens unlock it on the tap that creates or enters a
 * room (§13.6), before the room view and its sounds exist.
 */
export function sharedSoundPlayer(): SoundPlayer {
  shared ??= new SoundPlayer();
  return shared;
}

/** Forgets the shared player, so the next one starts on a fresh AudioContext (tests). */
export function resetSharedSoundPlayer(): void {
  shared = null;
}
