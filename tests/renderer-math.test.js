'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const math = require('../renderer.js');

function closeTo(actual, expected, tolerance = 0.00001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
}

test('normal matrix is the inverse transpose for rotation and scale', () => {
  const angle = 0.37;
  const model = math.mat4Compose(10, 20, 0, angle, 2, 3, 4);
  const normal = math.normalMatrix(model);
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const expected = [
    0.5 * cosine, 0.5 * sine, 0,
    -sine / 3, cosine / 3, 0,
    0, 0, 0.25
  ];
  assert.equal(normal.length, 9);
  for (let index = 0; index < expected.length; index += 1) {
    closeTo(normal[index], expected[index]);
  }
});

test('model composition applies scale, rotation, then translation', () => {
  const model = math.mat4Compose(10, 20, 0, Math.PI / 2, 2, 2, 2);
  const x = model[0] + model[12];
  const y = model[1] + model[13];
  const z = model[2] + model[14];
  closeTo(x, 10);
  closeTo(y, 22);
  closeTo(z, 0);
});

test('look-at view places the target in front of the camera', () => {
  const view = math.mat4LookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]);
  closeTo(view[12], 0);
  closeTo(view[13], 0);
  closeTo(view[14], -10);
  closeTo(view[15], 1);
});

test('perspective projection respects aspect ratio and depth conventions', () => {
  const fieldOfView = Math.PI / 2;
  const projection = math.mat4Perspective(fieldOfView, 2, 0.5, 100);
  closeTo(projection[0], 0.5);
  closeTo(projection[5], 1);
  closeTo(projection[11], -1);
  assert.ok(projection[10] < -1);
  assert.ok(projection[14] < 0);
});

test('matrix multiplication is associative for a transform chain', () => {
  const a = math.mat4Compose(1, 2, 3, 0.2, 2, 2, 2);
  const b = math.mat4Compose(-3, 4, 1, -0.4, 1, 3, 1);
  const c = math.mat4Compose(5, 0, 2, 0.7, 1, 1, 4);
  const left = math.mat4Multiply(math.mat4Multiply(a, b), c);
  const right = math.mat4Multiply(a, math.mat4Multiply(b, c));
  for (let index = 0; index < 16; index += 1) {
    closeTo(left[index], right[index]);
  }
});
