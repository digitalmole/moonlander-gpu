'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MoonlanderAudio } = require('../audio.js');

class FakeParam {
  constructor(value) {
    this.value = value;
    this.events = [];
  }

  cancelScheduledValues(time) {
    this.events.push(['cancel', time]);
  }

  setValueAtTime(value, time) {
    this.value = value;
    this.events.push(['set', value, time]);
  }

  setTargetAtTime(value, time, constant) {
    this.value = value;
    this.events.push(['target', value, time, constant]);
  }

  exponentialRampToValueAtTime(value, time) {
    this.value = value;
    this.events.push(['ramp', value, time]);
  }
}

class FakeNode {
  constructor(context, kind) {
    this.context = context;
    this.kind = kind;
    this.connections = [];
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }
}

class FakeSource extends FakeNode {
  start(time) {
    this.startTime = time ?? this.context.currentTime;
    this.context.started.push(this);
  }

  stop(time) {
    this.stopTime = time ?? this.context.currentTime;
  }
}

class FakeContext {
  constructor(state) {
    this.state = state || 'running';
    this.currentTime = 1;
    this.sampleRate = 100;
    this.destination = {};
    this.started = [];
    this.resumeCalls = 0;
  }

  createGain() {
    const node = new FakeNode(this, 'gain');
    node.gain = new FakeParam(1);
    return node;
  }

  createBufferSource() {
    return new FakeSource(this, 'buffer-source');
  }

  createOscillator() {
    const node = new FakeSource(this, 'oscillator');
    node.frequency = new FakeParam(440);
    return node;
  }

  createBiquadFilter() {
    const node = new FakeNode(this, 'filter');
    node.frequency = new FakeParam(350);
    node.Q = new FakeParam(1);
    return node;
  }

  createBuffer(channels, length) {
    const samples = new Float32Array(length);
    return {
      getChannelData: function () {
        return samples;
      }
    };
  }

  async resume() {
    this.resumeCalls += 1;
    this.state = 'running';
  }
}

function createAudio(options = {}) {
  const context = new FakeContext(options.state);
  let creations = 0;
  const audio = new MoonlanderAudio({
    ...options,
    contextFactory: function () {
      creations += 1;
      return context;
    },
    random: function () {
      return 0.5;
    }
  });
  return {
    audio: audio,
    context: context,
    creations: function () {
      return creations;
    }
  };
}

test('audio context is created only after an unmuted unlock', async () => {
  const setup = createAudio({ muted: true });
  setup.audio.setEngine(true);
  setup.audio.landing();
  assert.equal(setup.creations(), 0);
  assert.equal(await setup.audio.unlock(), false);
  assert.equal(setup.creations(), 0);
  setup.audio.setMuted(false);
  assert.equal(await setup.audio.unlock(), true);
  assert.equal(setup.creations(), 1);
  assert.equal(setup.audio.engineGain.gain.value, 0.12);
});

test('unlock resumes a suspended context and loops follow controls', async () => {
  const setup = createAudio({ state: 'suspended' });
  assert.equal(await setup.audio.unlock(), true);
  assert.equal(setup.context.resumeCalls, 1);
  setup.audio.setEngine(true);
  assert.equal(setup.audio.engineGain.gain.value, 0.12);
  assert.equal(setup.audio.engineRumbleGain.gain.value, 0.045);
  setup.audio.setEngine(false);
  assert.equal(setup.audio.engineGain.gain.value, 0);
  setup.audio.setRotation(true, -1);
  assert.equal(setup.audio.rotationGain.gain.value, 0.028);
  assert.equal(setup.audio.rotationFilter.frequency.value, 1100);
  setup.audio.setRotation(false, 1);
  assert.equal(setup.audio.rotationGain.gain.value, 0);
  assert.equal(setup.audio.rotationFilter.frequency.value, 1700);
});

test('mute silences the master and active loops', async () => {
  const setup = createAudio();
  await setup.audio.unlock();
  setup.audio.setEngine(true);
  setup.audio.setRotation(true, 1);
  setup.audio.setMuted(true);
  assert.equal(setup.audio.master.gain.value, 0);
  assert.equal(setup.audio.engineGain.gain.value, 0);
  assert.equal(setup.audio.engineRumbleGain.gain.value, 0);
  assert.equal(setup.audio.rotationGain.gain.value, 0);
  setup.audio.setMuted(false);
  assert.equal(setup.audio.master.gain.value, 0.7);
  assert.equal(setup.audio.engineGain.gain.value, 0.12);
  assert.equal(setup.audio.rotationGain.gain.value, 0.028);
});

test('landing, low-fuel, and crash effects schedule sources', async () => {
  const setup = createAudio();
  await setup.audio.unlock();
  const initialSources = setup.context.started.length;
  setup.audio.landing();
  assert.equal(setup.context.started.length, initialSources + 3);
  setup.audio.lowFuel();
  assert.equal(setup.context.started.length, initialSources + 5);
  setup.audio.crash();
  assert.equal(setup.context.started.length, initialSources + 7);
  setup.audio.setMuted(true);
  const mutedSources = setup.context.started.length;
  setup.audio.landing();
  setup.audio.lowFuel();
  setup.audio.crash();
  assert.equal(setup.context.started.length, mutedSources);
});

test('unsupported browsers remain silent without throwing', async () => {
  const audio = new MoonlanderAudio();
  assert.equal(audio.isSupported(), false);
  assert.equal(await audio.unlock(), false);
  audio.setEngine(true);
  audio.setRotation(true, 1);
  audio.landing();
  audio.lowFuel();
  audio.crash();
  assert.equal(audio.engineActive, true);
  assert.equal(audio.rotationActive, true);
});

test('context creation failures fall back to silence', async () => {
  const audio = new MoonlanderAudio({
    contextFactory: function () {
      throw new Error('Audio denied');
    }
  });
  assert.equal(await audio.unlock(), false);
  assert.equal(audio.context, null);
  assert.equal(audio.unlocked, false);
});
