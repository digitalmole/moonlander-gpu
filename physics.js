(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MoonlanderPhysics = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LIMITS = Object.freeze({
    maxVerticalSpeed: 4.2,
    maxHorizontalSpeed: 3,
    maxTilt: 0.14
  });

  const COLLISION_POINTS = Object.freeze([
    Object.freeze({ x: -5.2, y: -5.4, kind: 'foot' }),
    Object.freeze({ x: 5.2, y: -5.4, kind: 'foot' }),
    Object.freeze({ x: 0, y: -3.8, kind: 'body' }),
    Object.freeze({ x: -3.2, y: -3.2, kind: 'body' }),
    Object.freeze({ x: 3.2, y: -3.2, kind: 'body' })
  ]);

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function normalizeAngle(angle) {
    let normalized = angle;
    while (normalized > Math.PI) {
      normalized -= Math.PI * 2;
    }
    while (normalized < -Math.PI) {
      normalized += Math.PI * 2;
    }
    return normalized;
  }

  function terrainHeightAt(level, x) {
    const points = level.terrain;
    if (x <= points[0][0]) {
      return points[0][1];
    }
    const last = points[points.length - 1];
    if (x >= last[0]) {
      return last[1];
    }
    for (let index = 0; index < points.length - 1; index += 1) {
      const left = points[index];
      const right = points[index + 1];
      if (x >= left[0] && x <= right[0]) {
        const amount = (x - left[0]) / (right[0] - left[0]);
        return left[1] + (right[1] - left[1]) * amount;
      }
    }
    return last[1];
  }

  function getCollisionPoints(state) {
    const cosine = Math.cos(state.angle);
    const sine = Math.sin(state.angle);
    return COLLISION_POINTS.map(function (point) {
      return {
        x: state.x + point.x * cosine - point.y * sine,
        y: state.y + point.x * sine + point.y * cosine,
        kind: point.kind
      };
    });
  }

  function getAltitude(state, level) {
    let altitude = Infinity;
    const points = getCollisionPoints(state);
    for (const point of points) {
      altitude = Math.min(altitude, point.y - terrainHeightAt(level, point.x));
    }
    return altitude;
  }

  function createInitialState(level) {
    const start = level.start;
    return {
      x: start.x,
      y: start.y,
      vx: start.vx || 0,
      vy: start.vy || 0,
      angle: start.angle || 0,
      angularVelocity: 0,
      fuel: start.fuel ?? 100,
      status: 'ready',
      time: 0
    };
  }

  function classifyLanding(state, level, contacts) {
    const reasons = [];
    const pad = level.pad;
    const points = getCollisionPoints(state);
    const feet = points.filter(function (point) {
      return point.kind === 'foot';
    });
    const contactsOnPad = contacts.length > 0 && contacts.every(function (point) {
      return point.x >= pad.start && point.x <= pad.end;
    });
    const feetOnPad = feet.every(function (point) {
      const nearSurface = Math.abs(point.y - terrainHeightAt(level, point.x)) <= 2.2;
      return point.x >= pad.start && point.x <= pad.end && nearSurface;
    });
    const verticalSpeed = Math.abs(state.vy);
    const horizontalSpeed = Math.abs(state.vx);
    const tilt = Math.abs(normalizeAngle(state.angle));

    if (!contactsOnPad || !feetOnPad) {
      reasons.push('Outside the landing pad');
    }
    if (verticalSpeed > LIMITS.maxVerticalSpeed) {
      reasons.push('Vertical speed too high');
    }
    if (horizontalSpeed > LIMITS.maxHorizontalSpeed) {
      reasons.push('Horizontal speed too high');
    }
    if (tilt > LIMITS.maxTilt) {
      reasons.push('Tilt too steep');
    }
    if (state.vy > 0.5) {
      reasons.push('Ascending at contact');
    }

    return {
      landed: reasons.length === 0,
      reasons: reasons,
      verticalSpeed: verticalSpeed,
      horizontalSpeed: horizontalSpeed,
      tilt: tilt
    };
  }

  function stepPhysics(state, input, level, dt) {
    const inactiveEvents = { thrustActive: false, touchdown: null, reason: '' };
    if (state.status !== 'playing' || dt <= 0) {
      return { state: state, events: inactiveEvents };
    }

    const next = { ...state };
    const rotate = clamp(input.rotate || 0, -1, 1);
    const damping = Math.exp(-(rotate === 0 ? 3.4 : 1.4) * dt);
    next.angularVelocity = clamp(
      (next.angularVelocity + rotate * 3.2 * dt) * damping,
      -1.7,
      1.7
    );
    next.angle = normalizeAngle(next.angle + next.angularVelocity * dt);

    const thrustActive = Boolean(input.thrust) && next.fuel > 0;
    if (thrustActive) {
      next.fuel = Math.max(0, next.fuel - level.fuelBurn * dt);
      next.vx -= Math.sin(next.angle) * level.thrust * dt;
      next.vy += Math.cos(next.angle) * level.thrust * dt;
    }

    next.vy -= level.gravity * dt;
    next.x += next.vx * dt;
    next.y += next.vy * dt;
    next.time += dt;

    const events = { thrustActive: thrustActive, touchdown: null, reason: '' };
    if (next.x < -122 || next.x > 122 || next.y > 175 || next.y < -20) {
      next.status = 'crashed';
      next.vx = 0;
      next.vy = 0;
      next.angularVelocity = 0;
      events.touchdown = 'crashed';
      events.reason = next.y > 175 ? 'Lost in deep space' : 'Left the landing zone';
      return { state: next, events: events };
    }

    const points = getCollisionPoints(next);
    const contacts = points.filter(function (point) {
      return point.y <= terrainHeightAt(level, point.x);
    });

    if (contacts.length > 0) {
      let penetration = 0;
      for (const point of contacts) {
        penetration = Math.max(penetration, terrainHeightAt(level, point.x) - point.y);
      }
      next.y += penetration + 0.001;

      const adjustedPoints = getCollisionPoints(next);
      const adjustedContacts = adjustedPoints.filter(function (point) {
        return point.y <= terrainHeightAt(level, point.x) + 0.08;
      });
      const landing = classifyLanding(next, level, adjustedContacts);
      next.status = landing.landed ? 'landed' : 'crashed';
      next.vx = 0;
      next.vy = 0;
      next.angularVelocity = 0;
      events.touchdown = next.status;
      events.reason = landing.landed ? 'Touchdown confirmed' : landing.reasons.join(' · ');
    }

    return { state: next, events: events };
  }

  return {
    LIMITS: LIMITS,
    COLLISION_POINTS: COLLISION_POINTS,
    clamp: clamp,
    normalizeAngle: normalizeAngle,
    terrainHeightAt: terrainHeightAt,
    getCollisionPoints: getCollisionPoints,
    getAltitude: getAltitude,
    createInitialState: createInitialState,
    classifyLanding: classifyLanding,
    stepPhysics: stepPhysics
  };
});
