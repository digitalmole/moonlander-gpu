(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MoonlanderAudio = api.MoonlanderAudio;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  class MoonlanderAudio {
    constructor(options) {
      const settings = options || {};
      this.contextFactory = settings.contextFactory || null;
      this.random = settings.random || Math.random;
      this.muted = Boolean(settings.muted);
      this.volume = settings.volume ?? 0.7;
      this.context = null;
      this.master = null;
      this.noiseBuffer = null;
      this.engineGain = null;
      this.engineRumbleGain = null;
      this.rotationGain = null;
      this.rotationFilter = null;
      this.engineActive = false;
      this.rotationActive = false;
      this.rotationDirection = 0;
      this.unlocked = false;
    }

    isSupported() {
      if (this.contextFactory) {
        return true;
      }
      return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
    }

    createContext() {
      if (this.contextFactory) {
        return this.contextFactory();
      }
      const Context = window.AudioContext || window.webkitAudioContext;
      return new Context();
    }

    async unlock() {
      if (this.muted || !this.isSupported()) {
        return false;
      }
      if (!this.context) {
        try {
          this.context = this.createContext();
          this.buildGraph();
        } catch (error) {
          this.context = null;
          this.unlocked = false;
          return false;
        }
      }
      try {
        if (this.context.state !== 'running' && this.context.state !== 'closed') {
          await this.context.resume();
        }
      } catch (error) {
        this.unlocked = false;
        return false;
      }
      this.unlocked = this.context.state === 'running';
      if (this.unlocked) {
        this.applyLevels();
      }
      return this.unlocked;
    }

    buildGraph() {
      const context = this.context;
      this.master = context.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(context.destination);

      const length = Math.floor(context.sampleRate * 1.5);
      this.noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = this.random() * 2 - 1;
      }

      const engineSource = context.createBufferSource();
      const engineFilter = context.createBiquadFilter();
      this.engineGain = context.createGain();
      engineSource.buffer = this.noiseBuffer;
      engineSource.loop = true;
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineFilter.Q.value = 0.7;
      this.engineGain.gain.value = 0;
      engineSource.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      engineSource.start();

      const rumble = context.createOscillator();
      this.engineRumbleGain = context.createGain();
      rumble.type = 'sine';
      rumble.frequency.value = 48;
      this.engineRumbleGain.gain.value = 0;
      rumble.connect(this.engineRumbleGain);
      this.engineRumbleGain.connect(this.master);
      rumble.start();

      const rotationSource = context.createBufferSource();
      this.rotationFilter = context.createBiquadFilter();
      this.rotationGain = context.createGain();
      rotationSource.buffer = this.noiseBuffer;
      rotationSource.loop = true;
      this.rotationFilter.type = 'bandpass';
      this.rotationFilter.frequency.value = 1700;
      this.rotationFilter.Q.value = 0.8;
      this.rotationGain.gain.value = 0;
      rotationSource.connect(this.rotationFilter);
      this.rotationFilter.connect(this.rotationGain);
      this.rotationGain.connect(this.master);
      rotationSource.start();

      this.applyLevels();
    }

    setTarget(parameter, value, timeConstant) {
      if (!parameter || !this.context) {
        return;
      }
      const now = this.context.currentTime;
      parameter.cancelScheduledValues(now);
      parameter.setValueAtTime(parameter.value, now);
      parameter.setTargetAtTime(value, now, timeConstant || 0.03);
    }

    applyLevels() {
      if (!this.context) {
        return;
      }
      this.setTarget(this.master.gain, this.muted ? 0 : this.volume, 0.015);
      this.setTarget(this.engineGain.gain, this.engineActive && !this.muted ? 0.12 : 0, 0.035);
      this.setTarget(this.engineRumbleGain.gain, this.engineActive && !this.muted ? 0.045 : 0, 0.035);
      this.setTarget(this.rotationGain.gain, this.rotationActive && !this.muted ? 0.028 : 0, 0.025);
      this.setTarget(
        this.rotationFilter.frequency,
        this.rotationDirection < 0 ? 1100 : 1700,
        0.03
      );
    }

    setEngine(active) {
      this.engineActive = Boolean(active);
      this.applyLevels();
    }

    setRotation(active, direction) {
      this.rotationActive = Boolean(active);
      this.rotationDirection = direction || 0;
      this.applyLevels();
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this.applyLevels();
    }

    canPlay() {
      return Boolean(
        this.context &&
        this.unlocked &&
        !this.muted &&
        this.context.state === 'running'
      );
    }

    tone(frequency, offset, duration, volume, type) {
      if (!this.canPlay()) {
        return;
      }
      const context = this.context;
      const start = context.currentTime + offset;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type || 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    }

    landing() {
      const notes = [523.25, 659.25, 783.99];
      for (let index = 0; index < notes.length; index += 1) {
        this.tone(notes[index], index * 0.12, 0.38, 0.12, 'sine');
      }
    }

    lowFuel() {
      this.tone(880, 0, 0.12, 0.065, 'square');
      this.tone(880, 0.18, 0.12, 0.065, 'square');
    }

    crash() {
      if (!this.canPlay()) {
        return;
      }
      const context = this.context;
      const now = context.currentTime;
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now);
      source.stop(now + 0.8);

      const oscillator = context.createOscillator();
      const thump = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(95, now);
      oscillator.frequency.exponentialRampToValueAtTime(35, now + 0.45);
      thump.gain.setValueAtTime(0.18, now);
      thump.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      oscillator.connect(thump);
      thump.connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + 0.6);
    }
  }

  return { MoonlanderAudio: MoonlanderAudio };
});
