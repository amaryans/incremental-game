// Payout sounds through Howler.js. Placeholder audio: a short "clink" is
// synthesised into a WAV in memory, so no sound files are needed until real
// ones arrive. Combos raise the pitch a semitone per step (two octaves max).
// Render-only: nothing here touches the Sim.
import { Howl, Howler } from "howler";
import type { GameAudio } from "./controller/GameController.js";

const RATE = 22050;

/** A mono 16-bit WAV of a decaying two-partial chime, as a data URI. */
export function clinkWav(seconds = 0.16): string {
  const n = Math.floor(RATE * seconds);
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const text = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const env = Math.exp(-t * 28) * Math.min(1, t * 400);
    const s = 0.6 * Math.sin(2 * Math.PI * 1320 * t) + 0.3 * Math.sin(2 * Math.PI * 1980 * t);
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s * env)) * 32767 * 0.5, true);
  }
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/** Pitch for a combo step: one semitone per step, capped at two octaves. */
export function comboRate(combo: number): number {
  return Math.pow(2, Math.min(24, Math.max(0, combo - 1)) / 12);
}

/**
 * Howler-backed payout sounds. Bursts are thinned to one sound per `gapMs`,
 * keeping the highest combo of the burst, so 2,000 marbles don't make a roar.
 */
export function createHowlerAudio(volume = 0.6, gapMs = 45): GameAudio {
  const clink = new Howl({ src: [clinkWav()], format: ["wav"], volume, preload: true });
  let enabled = true;
  let last = -Infinity;
  let pending = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const play = (combo: number) => {
    const id = clink.play();
    clink.rate(comboRate(combo), id);
    last = performance.now();
  };
  return {
    payout(combo) {
      if (!enabled) return;
      const now = performance.now();
      if (now - last >= gapMs) {
        play(combo);
        return;
      }
      pending = Math.max(pending, combo);
      timer ??= setTimeout(() => {
        timer = null;
        if (enabled && pending > 0) play(pending);
        pending = 0;
      }, gapMs);
    },
    setEnabled(on) {
      enabled = on;
      Howler.mute(!on);
    },
    setVolume(v) {
      clink.volume(Math.max(0, Math.min(1, v)));
    },
  };
}
