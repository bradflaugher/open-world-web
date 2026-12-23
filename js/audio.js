// Generative Eno-style ambient Web Audio synthesizer for Open World.
// Prime-length pentatonic loops per biome, a soft breathing drone, harmonic
// beacon tones, and gentle tactile SFX — zero external audio files.

import { BIOME } from './world.js';

// Pentatonic / modal frequencies (Hz) per biome
const SCALES = {
  [BIOME.MEADOW]: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // C major pentatonic
  [BIOME.SHORE]: [293.66, 329.63, 392.0, 440.0, 523.25, 587.33], // D dorian pentatonic
  [BIOME.FOREST]: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // A minor pentatonic
  [BIOME.TUNDRA]: [246.94, 293.66, 329.63, 369.99, 440.0, 493.88], // B minor / crystalline
  [BIOME.DESERT]: [293.66, 311.13, 392.0, 440.0, 466.16, 587.33], // D phrygian color
  [BIOME.ROCK]: [196.0, 220.0, 261.63, 293.66, 329.63, 392.0], // G sparse
  [BIOME.ASH]: [196.0, 233.08, 261.63, 293.66, 349.23, 392.0], // G minor
  [BIOME.RUINS]: [220.0, 246.94, 293.66, 329.63, 392.0, 440.0], // A suspended
};

const DRONES = {
  [BIOME.MEADOW]: 130.81,
  [BIOME.SHORE]: 146.83,
  [BIOME.FOREST]: 110.0,
  [BIOME.TUNDRA]: 123.47,
  [BIOME.DESERT]: 146.83,
  [BIOME.ROCK]: 98.0,
  [BIOME.ASH]: 98.0,
  [BIOME.RUINS]: 110.0,
};

// Prime-length loop periods (seconds) so phrases never repeat in sync
const LOOP_PERIODS = [5.0, 7.0, 11.0, 13.0];

// One clear pitch per bell in the chime chambers
const BELLS = [329.63, 392.0, 440.0, 523.25, 659.25, 783.99];

export class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.droneOsc = null;
    this.droneGain = null;
    this._suspended = false;
    this.timers = LOOP_PERIODS.map((p, i) => p * (0.25 + i * 0.2));
    this.stepIdx = [0, 2, 4, 1];
    this.currentBiome = BIOME.MEADOW;
  }

  _isHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  unlock() {
    if (!this.enabled || this._suspended || this._isHidden()) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.28;
        this.master.connect(this.ctx.destination);

        // Soft breathing biome drone
        this.droneOsc = this.ctx.createOscillator();
        this.droneOsc.type = 'sine';
        this.droneOsc.frequency.value = 130.81;
        this.droneGain = this.ctx.createGain();
        this.droneGain.gain.value = 0.045;
        this.droneOsc.connect(this.droneGain).connect(this.master);
        this.droneOsc.start();
      }
      if (this.master) {
        this.master.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.05);
      }
      if (this.ctx.state === 'suspended') {
        Promise.resolve(this.ctx.resume()).catch(() => {});
      }
    } catch {
      // AudioContext unavailable or blocked
    }
  }

  suspend() {
    this._suspended = true;
    if (!this.ctx) return;
    try {
      if (this.master) {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues?.(now);
        this.master.gain.setTargetAtTime(0.0001, now, 0.015);
      }
      if (this.ctx.state === 'running') {
        Promise.resolve(this.ctx.suspend()).catch(() => {});
      }
    } catch {
      // Ignore suspend errors
    }
  }

  resume() {
    this._suspended = false;
    if (!this.enabled || this._isHidden() || !this.ctx) return;
    try {
      if (this.master) {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues?.(now);
        this.master.gain.setTargetAtTime(0.28, now, 0.05);
      }
      if (this.ctx.state === 'suspended') {
        Promise.resolve(this.ctx.resume()).catch(() => {});
      }
    } catch {
      // Ignore resume errors
    }
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!this.enabled) {
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      }
      if (this.ctx && this.ctx.state === 'running') {
        Promise.resolve(this.ctx.suspend()).catch(() => {});
      }
      return;
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.08);
    }
    this.unlock();
  }

  _note(freq, dur = 0.6, type = 'triangle', vol = 0.09, delay = 0) {
    if (!this.enabled || this._suspended || this._isHidden() || !this.ctx || !this.master) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain).connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    } catch {
      // Ignore scheduling errors
    }
  }

  update(dt, biome, litBeacons) {
    if (!this.enabled || this._suspended || this._isHidden() || !this.ctx || this.ctx.state !== 'running') return;
    this.currentBiome = biome;
    const targetFreq = DRONES[biome] || 130.81;
    if (this.droneOsc) {
      this.droneOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 1.5);
    }
    const scale = SCALES[biome] || SCALES[BIOME.MEADOW];
    const activeVoices = Math.min(LOOP_PERIODS.length, 1 + litBeacons);
    for (let i = 0; i < activeVoices; i++) {
      this.timers[i] -= dt;
      if (this.timers[i] <= 0) {
        this.timers[i] = LOOP_PERIODS[i];
        const idx = (this.stepIdx[i] + i + 1) % scale.length;
        this.stepIdx[i] = idx;
        const f = scale[idx] * (i === 3 ? 2 : 1);
        this._note(f, 1.6 + i * 0.3, i === 0 ? 'sine' : 'triangle', 0.045, 0);
        // Gentle echo (Channel 2 homage)
        this._note(f, 1.2, 'sine', 0.02, 0.42);
      }
    }
  }

  handleEvent(ev) {
    if (!this.enabled || this._suspended || this._isHidden()) return;
    this.unlock();
    switch (ev.type) {
      case 'step':
        this._note(115 + Math.random() * 25, 0.055, 'sine', 0.025);
        break;
      case 'fire-lit':
        this._note(329.63, 0.25, 'triangle', 0.08, 0);
        this._note(440.0, 0.4, 'triangle', 0.08, 0.09);
        break;
      case 'bramble-burnt':
        this._note(220, 0.14, 'sawtooth', 0.045, 0);
        this._note(330, 0.2, 'triangle', 0.05, 0.06);
        break;
      case 'beacon-lit':
        [261.63, 329.63, 392.0, 523.25, 659.25].forEach((f, i) => {
          this._note(f, 0.9, 'triangle', 0.09, i * 0.11);
        });
        break;
      case 'item-found':
        [392.0, 493.88, 587.33, 783.99].forEach((f, i) => {
          this._note(f, 0.5, 'triangle', 0.09, i * 0.09);
        });
        break;
      case 'stepstone':
      case 'cairn-built':
        this._note(196, 0.12, 'triangle', 0.08, 0);
        this._note(261.63, 0.16, 'sine', 0.06, 0.05);
        break;
      case 'cairn-removed':
        this._note(246.94, 0.1, 'sine', 0.06);
        break;
      case 'glide':
        this._note(392, 0.28, 'sine', 0.06, 0);
        this._note(523.25, 0.35, 'triangle', 0.05, 0.08);
        break;
      case 'wisp-collected':
        this._note(587.33, 0.45, 'sine', 0.09, 0);
        this._note(880.0, 0.85, 'sine', 0.09, 0.14);
        break;
      case 'heart-reached':
        [261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, i) => {
          this._note(f, 2.2, 'sine', 0.085, i * 0.16);
        });
        break;
      case 'hollow-fx':
        this._hollowFx(ev);
        break;
      case 'hollow-enter':
        [392.0, 329.63, 261.63, 196.0].forEach((f, i) => this._note(f, 0.5, 'triangle', 0.06, i * 0.1));
        break;
      case 'hollow-exit':
        [196.0, 261.63, 329.63, 392.0].forEach((f, i) => this._note(f, 0.5, 'triangle', 0.06, i * 0.1));
        break;
      case 'room-solved':
        [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._note(f, 0.7, 'triangle', 0.08, i * 0.08));
        break;
      case 'hollow-relic':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this._note(f, 1.6, 'sine', 0.08, i * 0.13));
        break;
      case 'hollow-hint':
        this._note(ev.stuck || ev.unsure ? 207.65 : 880, 0.4, 'sine', 0.06);
        break;
      case 'hollow-found':
        this._note(293.66, 1.4, 'sine', 0.06, 0);
        this._note(440.0, 1.6, 'sine', 0.05, 0.22);
        break;
      case 'place-found':
        this._note(659.25, 0.9, 'sine', 0.035);
        break;
      case 'ring-lit':
      case 'hand-points':
        [329.63, 440.0, 659.25].forEach((f, i) => this._note(f, 1.3, 'sine', 0.07, i * 0.15));
        break;
      case 'guide-appears':
      case 'guide-hop':
        this._note(1318.5, 0.09, 'sine', 0.045, 0);
        this._note(1568.0, 0.11, 'sine', 0.045, 0.1);
        break;
      case 'item-switch':
        this._note(440, 0.07, 'triangle', 0.045);
        break;
      default:
        break;
    }
  }

  // Every puzzle piece has its own small voice.
  _hollowFx({ fx, bell }) {
    switch (fx) {
      case 'step':
      case 'twin':
        this._note(115 + Math.random() * 25, 0.055, 'sine', 0.025);
        break;
      case 'bump':
        this._note(98, 0.07, 'triangle', 0.05);
        break;
      case 'push':
        this._note(82, 0.16, 'sawtooth', 0.03);
        this._note(110, 0.12, 'triangle', 0.05, 0.02);
        break;
      case 'seat':
        this._note(130.81, 0.12, 'triangle', 0.08);
        this._note(523.25, 0.4, 'sine', 0.07, 0.09);
        break;
      case 'slide':
        this._note(740, 0.16, 'sine', 0.025);
        this._note(622.25, 0.2, 'sine', 0.025, 0.07);
        break;
      case 'crumble':
        this._note(170 + Math.random() * 40, 0.08, 'triangle', 0.05);
        break;
      case 'turn':
        this._note(246.94, 0.08, 'triangle', 0.06);
        this._note(293.66, 0.08, 'triangle', 0.05, 0.05);
        break;
      case 'crystal':
      case 'ember':
        this._note(783.99, 0.5, 'sine', 0.07);
        this._note(1174.66, 0.7, 'sine', 0.06, 0.1);
        break;
      case 'flame':
        this._note(220, 0.14, 'sawtooth', 0.035);
        this._note(349.23, 0.2, 'triangle', 0.05, 0.05);
        break;
      case 'flow':
      case 'tide':
        this._note(293.66, 0.3, 'sine', 0.06);
        this._note(220.0, 0.4, 'sine', 0.06, 0.1);
        this._note(329.63, 0.4, 'sine', 0.05, 0.2);
        break;
      case 'bell':
        this._note(BELLS[bell] || 440, 0.9, 'triangle', 0.1);
        this._note((BELLS[bell] || 440) * 2, 0.6, 'sine', 0.03, 0.01);
        break;
      case 'wrong':
        this._note((BELLS[bell] || 440) / 2, 0.35, 'triangle', 0.07);
        this._note(155.56, 0.35, 'triangle', 0.05, 0.06);
        break;
      case 'undo':
      case 'reset':
        this._note(392, 0.07, 'triangle', 0.045);
        this._note(329.63, 0.09, 'triangle', 0.045, 0.06);
        break;
      default:
        break;
    }
  }
}
