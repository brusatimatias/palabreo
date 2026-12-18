// A stand-in for the browser's AudioContext: records the notes the game schedules.
export type ScheduledNote = { type: string; frequency: number; start: number; stop: number };

export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: AudioContextState;
  currentTime = 0;
  readonly destination = {};
  readonly notes: ScheduledNote[] = [];
  resumed = 0;

  constructor(state: AudioContextState = 'running') {
    this.state = state;
    FakeAudioContext.instances.push(this);
  }

  resume() {
    this.resumed += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  createGain() {
    const ramp = () => undefined;
    return {
      gain: { setValueAtTime: ramp, exponentialRampToValueAtTime: ramp },
      connect: (target: unknown) => target,
    };
  }

  createOscillator() {
    const note: ScheduledNote = { type: 'sine', frequency: 0, start: -1, stop: -1 };
    const oscillator = {
      set type(value: string) {
        note.type = value;
      },
      frequency: {
        set value(value: number) {
          note.frequency = value;
        },
      },
      connect: (target: unknown) => target,
      start: (when: number) => {
        note.start = when;
        this.notes.push(note);
      },
      stop: (when: number) => {
        note.stop = when;
      },
    };
    return oscillator;
  }
}
