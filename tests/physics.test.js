'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const physics = require('../physics.js');

const level = {
  gravity: 1.7,
  thrust: 5.8,
  fuelBurn: 4.2,
  terrain: [[-120, 20], [0, 20], [60, 20], [90, 20], [120, 20]],
  pad: { start: 60, end: 90, y: 20 },
  start: { x: -86, y: 112, vx: 2.8, vy: 0, angle: 0, fuel: 100 }
};

const noInput = { thrust: false, rotate: 0 };

function playing(overrides = {}) {
  return {
    ...physics.createInitialState(level),
    status: 'playing',
    ...overrides
  };
}

function closeTo(actual, expected, tolerance = 0.000001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test('terrain height interpolates and clamps to the endpoints', () => {
  const sloped = {
    ...level,
    terrain: [[-10, 10], [10, 30]]
  };
  assert.equal(physics.terrainHeightAt(sloped, 0), 20);
  assert.equal(physics.terrainHeightAt(sloped, 5), 25);
  assert.equal(physics.terrainHeightAt(sloped, -20), 10);
  assert.equal(physics.terrainHeightAt(sloped, 20), 30);
});

test('gravity changes vertical velocity before position', () => {
  const result = physics.stepPhysics(playing({ x: 0, y: 100, vx: 0, vy: 0 }), noInput, level, 0.1);
  closeTo(result.state.vy, -0.17);
  closeTo(result.state.y, 99.983);
  assert.equal(result.state.fuel, 100);
  assert.equal(result.events.thrustActive, false);
});

test('main engine counters gravity and consumes fuel', () => {
  const result = physics.stepPhysics(
    playing({ x: 0, y: 100, vx: 0, vy: 0, angle: 0 }),
    { thrust: true, rotate: 0 },
    level,
    0.1
  );
  closeTo(result.state.vy, 0.41);
  closeTo(result.state.fuel, 99.58);
  assert.equal(result.events.thrustActive, true);
});

test('an empty tank disables thrust', () => {
  const result = physics.stepPhysics(
    playing({ x: 0, y: 100, vx: 0, vy: 0, fuel: 0 }),
    { thrust: true, rotate: 0 },
    level,
    0.1
  );
  closeTo(result.state.vy, -0.17);
  assert.equal(result.state.fuel, 0);
  assert.equal(result.events.thrustActive, false);
});

test('rotation input produces counterclockwise angular motion', () => {
  const result = physics.stepPhysics(
    playing({ x: 0, y: 100 }),
    { thrust: false, rotate: 1 },
    level,
    0.1
  );
  assert.ok(result.state.angularVelocity > 0);
  assert.ok(result.state.angle > 0);
});

test('altitude uses the lowest collision point', () => {
  const state = playing({ x: 75, y: 30, angle: 0 });
  closeTo(physics.getAltitude(state, level), 4.6);
});

test('a slow level touchdown on the pad succeeds', () => {
  const result = physics.stepPhysics(
    playing({ x: 75, y: 25.38, vx: 1, vy: -1, angle: 0, fuel: 50 }),
    noInput,
    level,
    0.01
  );
  assert.equal(result.state.status, 'landed');
  assert.equal(result.events.touchdown, 'landed');
  assert.equal(result.state.vx, 0);
  assert.equal(result.state.vy, 0);
});

test('excess vertical speed crashes the lander', () => {
  const result = physics.stepPhysics(
    playing({ x: 75, y: 25.38, vx: 0, vy: -8, angle: 0 }),
    noInput,
    level,
    0.01
  );
  assert.equal(result.state.status, 'crashed');
  assert.match(result.events.reason, /Vertical speed too high/);
});

test('excess horizontal speed crashes the lander', () => {
  const result = physics.stepPhysics(
    playing({ x: 75, y: 25.38, vx: 4, vy: -1, angle: 0 }),
    noInput,
    level,
    0.01
  );
  assert.equal(result.state.status, 'crashed');
  assert.match(result.events.reason, /Horizontal speed too high/);
});

test('excess tilt crashes the lander', () => {
  const state = playing({ x: 75, y: 25.4, vx: 0, vy: -1, angle: 0.3 });
  const points = physics.getCollisionPoints(state);
  const clearance = Math.min(...points.map(function (point) {
    return point.y - physics.terrainHeightAt(level, point.x);
  }));
  state.y += -0.02 - clearance;
  const result = physics.stepPhysics(state, noInput, level, 0.01);
  assert.equal(result.state.status, 'crashed');
  assert.match(result.events.reason, /Tilt too steep/);
});

test('touching down outside the pad crashes the lander', () => {
  const result = physics.stepPhysics(
    playing({ x: 20, y: 25.38, vx: 0, vy: -1, angle: 0 }),
    noInput,
    level,
    0.01
  );
  assert.equal(result.state.status, 'crashed');
  assert.match(result.events.reason, /Outside the landing pad/);
});

test('leaving the flight boundary ends the mission', () => {
  const result = physics.stepPhysics(
    playing({ x: 123, y: 100, vx: 0, vy: 0 }),
    noInput,
    level,
    0.01
  );
  assert.equal(result.state.status, 'crashed');
  assert.match(result.events.reason, /Left the landing zone/);
});

test('finished flights do not integrate further', () => {
  const state = playing({ status: 'landed' });
  const result = physics.stepPhysics(state, { thrust: true, rotate: 1 }, level, 0.1);
  assert.equal(result.state, state);
  assert.equal(result.events.touchdown, null);
  assert.equal(result.events.thrustActive, false);
});
