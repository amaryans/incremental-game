// Tiny synthesised sounds for the hands-on actions (payouts use the game's own
// Howler clink). Created on the first click, as browsers require.
export type Sfx = "step" | "place" | "remove" | "lever" | "deny";

const SOUNDS: Record<Sfx, { from: number; to: number; time: number; gain: number; type: OscillatorType; noise: number }> = {
  step: { from: 95, to: 55, time: 0.07, gain: 0.05, type: "sine", noise: 0.03 },
  place: { from: 210, to: 70, time: 0.14, gain: 0.3, type: "triangle", noise: 0.16 },
  remove: { from: 150, to: 300, time: 0.1, gain: 0.14, type: "triangle", noise: 0.05 },
  lever: { from: 120, to: 45, time: 0.3, gain: 0.35, type: "sawtooth", noise: 0.2 },
  deny: { from: 130, to: 110, time: 0.14, gain: 0.12, type: "square", noise: 0 },
};

export class SoundEffects {
  private ctx: AudioContext | null = null;
  private hiss: AudioBuffer | null = null;
  enabled = true;

  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
    } catch {
      this.ctx = null; // no audio device: play silently
    }
  }

  play(name: Sfx): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const s = SOUNDS[name];
    const now = ctx.currentTime;
    const env = (peak: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + s.time);
      g.connect(ctx.destination);
      return g;
    };
    const osc = ctx.createOscillator();
    osc.type = s.type;
    osc.frequency.setValueAtTime(s.from, now);
    osc.frequency.exponentialRampToValueAtTime(s.to, now + s.time);
    osc.connect(env(s.gain));
    osc.start(now);
    osc.stop(now + s.time);
    if (s.noise > 0) {
      if (!this.hiss) {
        this.hiss = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
        const d = this.hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const n = ctx.createBufferSource();
      n.buffer = this.hiss;
      n.connect(env(s.noise));
      n.start(now);
      n.stop(now + s.time);
    }
  }
}
