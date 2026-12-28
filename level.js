(function (root, factory) {
  const level = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = level;
  }
  if (root) {
    root.MoonlanderLevel = level;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  return {
    name: 'Mare Tranquillitatis',
    gravity: 1.7,
    thrust: 5.8,
    fuelBurn: 4.2,
    terrain: [
      [-120, 20], [-108, 26], [-96, 18], [-82, 24],
      [-68, 19], [-54, 28], [-40, 23], [-26, 32],
      [-12, 27], [2, 34], [16, 29], [30, 22],
      [44, 26], [58, 20], [74, 20], [90, 20],
      [104, 27], [120, 23]
    ],
    pad: { start: 60, end: 90, y: 20 },
    start: { x: -86, y: 112, vx: 2.8, vy: 0, angle: 0, fuel: 100 }
  };
});
