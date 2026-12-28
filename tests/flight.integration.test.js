'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const physics = require('../physics.js');
const level = require('../level.js');

test('the supplied level is winnable with the production flight constants', () => {
  let state = { ...physics.createInitialState(level), status: 'playing' };
  let result = null;

  for (let tick = 0; tick < 120 * 90 && state.status === 'playing'; tick += 1) {
    const altitude = Math.max(0, physics.getAltitude(state, level));
    const distance = 75 - state.x;
    const desiredVx = Math.max(-4, Math.min(4, distance * 0.2));
    const targetAltitude = Math.min(85, Math.abs(distance) * 0.28);
    const desiredVy = Math.max(-5, Math.min(3, (targetAltitude - altitude) * 0.7));
    const desiredAngle = Math.max(-0.55, Math.min(0.55, (state.vx - desiredVx) * 0.22));
    const angleError = desiredAngle - state.angle;
    const rotate = Math.abs(angleError) < 0.018 ? 0 : Math.sign(angleError);
    let thrust = state.vy < desiredVy;
    if (altitude < 0.8 && Math.abs(state.vx) < 2.5 && Math.abs(state.angle) < 0.12) {
      thrust = false;
    }
    result = physics.stepPhysics(state, { thrust: thrust, rotate: rotate }, level, 1 / 120);
    state = result.state;
  }

  assert.equal(state.status, 'landed', result ? result.events.reason : 'Flight did not finish');
  assert.ok(state.fuel > 40, `Expected fuel reserve, got ${state.fuel}`);
  assert.ok(state.time < 60, `Expected an efficient descent, got ${state.time}`);
  assert.ok(state.x >= level.pad.start && state.x <= level.pad.end);
});
