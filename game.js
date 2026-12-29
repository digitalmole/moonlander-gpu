(function () {
  'use strict';

  const physics = window.MoonlanderPhysics;
  const Renderer = window.MoonlanderRenderer;
  const Audio = window.MoonlanderAudio;
  const LEVEL = window.MoonlanderLevel;

  const canvas = document.getElementById('game-canvas');
  const ui = {
    altitude: document.getElementById('altitude'),
    verticalSpeed: document.getElementById('vertical-speed'),
    horizontalSpeed: document.getElementById('horizontal-speed'),
    tilt: document.getElementById('tilt'),
    fuelValue: document.getElementById('fuel-value'),
    fuelBar: document.getElementById('fuel-bar'),
    flightStatus: document.getElementById('flight-status'),
    gpuStatus: document.getElementById('gpu-status'),
    overlay: document.getElementById('overlay'),
    overlayEyebrow: document.getElementById('overlay-eyebrow'),
    overlayTitle: document.getElementById('overlay-title'),
    overlayCopy: document.getElementById('overlay-copy'),
    overlayStats: document.getElementById('overlay-stats'),
    primaryButton: document.getElementById('primary-button'),
    restartButton: document.getElementById('restart-button'),
    announcer: document.getElementById('announcer'),
    fatalError: document.getElementById('fatal-error'),
    fatalMessage: document.getElementById('fatal-message'),
    soundButton: document.getElementById('sound-button'),
    soundIcon: document.getElementById('sound-icon')
  };

  let renderer;
  try {
    renderer = new Renderer(canvas, LEVEL, physics);
    ui.gpuStatus.textContent = 'WEBGL 2 · GPU';
  } catch (error) {
    showFatalError(error);
    return;
  }

  let state = physics.createInitialState(LEVEL);
  let particles = [];
  let lastTime = performance.now();
  let accumulator = 0;
  let resultTimer = 0;
  let exhaustRemainder = 0;
  let lastReason = '';
  let lowFuelWarningPlayed = false;
  let running = true;
  const activePointers = new Map();
  const touchControls = { left: false, right: false, thrust: false };
  const keyControls = { left: false, right: false, thrust: false };
  const controlButtons = Array.from(document.querySelectorAll('[data-control]'));
  const audio = new Audio({ muted: readMutedPreference() });

  function showFatalError(error) {
    const message = error && error.message === 'WebGL 2 is not available'
      ? 'This game requires WebGL 2. Open it in a current version of Safari on iPadOS with hardware acceleration enabled.'
      : 'The GPU renderer could not start. Reload the page or try a current browser with WebGL 2 enabled.';
    ui.fatalMessage.textContent = message;
    ui.fatalError.classList.remove('is-hidden');
    ui.fatalError.setAttribute('aria-hidden', 'false');
    ui.overlay.classList.add('is-hidden');
    ui.overlay.setAttribute('aria-hidden', 'true');
  }

  function readMutedPreference() {
    try {
      return window.localStorage.getItem('moonlander-muted') === 'true';
    } catch (error) {
      return false;
    }
  }

  function storeMutedPreference(muted) {
    try {
      window.localStorage.setItem('moonlander-muted', String(muted));
      return true;
    } catch (error) {
      return false;
    }
  }

  function updateSoundButton() {
    const label = audio.muted ? 'Enable sound' : 'Mute sound';
    ui.soundButton.setAttribute('aria-label', label);
    ui.soundButton.setAttribute('aria-pressed', String(audio.muted));
    ui.soundButton.title = `${label} (M)`;
    ui.soundButton.classList.toggle('is-muted', audio.muted);
    ui.soundIcon.textContent = audio.muted ? '×' : '♪';
  }

  async function unlockAudio() {
    const unlocked = await audio.unlock();
    const unavailable = !unlocked && !audio.muted;
    ui.soundButton.classList.toggle('is-unavailable', unavailable);
    if (unavailable) {
      ui.soundButton.title = 'Audio could not start · tap to retry';
    } else {
      updateSoundButton();
    }
  }

  function toggleSound() {
    const muted = !audio.muted;
    audio.setMuted(muted);
    storeMutedPreference(muted);
    updateSoundButton();
    ui.announcer.textContent = muted ? 'Sound muted' : 'Sound enabled';
    if (!muted) {
      unlockAudio();
    }
  }

  function readInput() {
    const left = touchControls.left || keyControls.left;
    const right = touchControls.right || keyControls.right;
    return {
      thrust: touchControls.thrust || keyControls.thrust,
      rotate: (left ? 1 : 0) - (right ? 1 : 0)
    };
  }

  function clearControls() {
    audio.setEngine(false);
    audio.setRotation(false, 0);
    activePointers.clear();
    for (const key of Object.keys(touchControls)) {
      touchControls[key] = false;
      keyControls[key] = false;
    }
    for (const button of controlButtons) {
      button.classList.remove('is-active');
    }
  }

  function updateTouchControls() {
    const next = { left: false, right: false, thrust: false };
    for (const control of activePointers.values()) {
      next[control] = true;
    }
    Object.assign(touchControls, next);
    for (const button of controlButtons) {
      button.classList.toggle('is-active', next[button.dataset.control]);
    }
  }

  function setOverlayContent(eyebrow, title, copy, stats, buttonLabel) {
    ui.overlayEyebrow.textContent = eyebrow;
    ui.overlayTitle.textContent = title;
    ui.overlayCopy.textContent = copy;
    ui.overlayStats.textContent = stats;
    ui.primaryButton.textContent = buttonLabel;
  }

  function showOverlay(mode) {
    if (mode === 'ready') {
      setOverlayContent(
        'LUNAR FLIGHT TRAINING',
        'Moonlander',
        'Guide ML-01 to the illuminated pad. Flight physics stay in two dimensions while the lunar surface, lander, and effects render in 3D.',
        'Safe touchdown · descent ≤ 4.2 m/s · drift ≤ 3.0 m/s · tilt ≤ 8°',
        'Start descent'
      );
    } else if (mode === 'landed') {
      setOverlayContent(
        'MISSION COMPLETE',
        'Touchdown confirmed',
        `ML-01 is safe on the pad with ${Math.ceil(state.fuel)}% fuel remaining.`,
        `Flight time ${state.time.toFixed(1)} s · Precision landing certified`,
        'Fly again'
      );
    } else {
      setOverlayContent(
        'MISSION FAILED',
        'Lander lost',
        lastReason || 'The lander exceeded its structural limits.',
        `Flight time ${state.time.toFixed(1)} s · ${Math.ceil(state.fuel)}% fuel remaining`,
        'Retry descent'
      );
    }
    ui.overlay.classList.remove('is-hidden');
    ui.overlay.setAttribute('aria-hidden', 'false');
  }

  function hideOverlay() {
    ui.overlay.classList.add('is-hidden');
    ui.overlay.setAttribute('aria-hidden', 'true');
  }

  function resetGame() {
    state = physics.createInitialState(LEVEL);
    particles = [];
    accumulator = 0;
    resultTimer = 0;
    exhaustRemainder = 0;
    lastReason = '';
    lowFuelWarningPlayed = false;
    clearControls();
    showOverlay('ready');
    updateSoundButton();
    updateHud();
  }

  function startFlight() {
    unlockAudio();
    lowFuelWarningPlayed = false;
    if (state.status !== 'ready') {
      resetGame();
    }
    state = { ...state, status: 'playing' };
    lastReason = '';
    resultTimer = 0;
    accumulator = 0;
    lastTime = performance.now();
    hideOverlay();
    ui.announcer.textContent = 'Descent started';
  }

  function addParticle(particle) {
    if (particles.length < 512) {
      particles.push(particle);
    }
  }

  function spawnExhaust(dt) {
    exhaustRemainder += dt * 58;
    const cosine = Math.cos(state.angle);
    const sine = Math.sin(state.angle);
    while (exhaustRemainder >= 1) {
      exhaustRemainder -= 1;
      const localX = (Math.random() - 0.5) * 1.4;
      const localY = -4.1;
      const speed = 7 + Math.random() * 6;
      const life = 0.35 + Math.random() * 0.45;
      const directionX = sine;
      const directionY = -cosine;
      addParticle({
        x: state.x + localX * cosine - localY * sine,
        y: state.y + localX * sine + localY * cosine,
        z: (Math.random() - 0.5) * 2.4,
        vx: state.vx + directionX * speed + (Math.random() - 0.5) * 2,
        vy: state.vy + directionY * speed + (Math.random() - 0.5) * 2,
        vz: (Math.random() - 0.5) * 1.5,
        life: life,
        maxLife: life,
        size: 7 + Math.random() * 8,
        color: Math.random() > 0.32 ? [1, 0.38, 0.08] : [0.35, 0.7, 1],
        alpha: 0.85
      });
    }
  }

  function spawnExplosion() {
    for (let index = 0; index < 120; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 5 + Math.random() * 24;
      const life = 0.7 + Math.random() * 1.25;
      const palette = Math.random();
      addParticle({
        x: state.x + (Math.random() - 0.5) * 3,
        y: state.y + (Math.random() - 0.5) * 3,
        z: (Math.random() - 0.5) * 5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: (Math.random() - 0.5) * 8,
        life: life,
        maxLife: life,
        size: 7 + Math.random() * 15,
        color: palette > 0.66 ? [1, 0.75, 0.32] : palette > 0.33 ? [1, 0.25, 0.05] : [0.35, 0.38, 0.45],
        alpha: 1
      });
    }
  }

  function spawnLandingDust() {
    for (let index = 0; index < 42; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const life = 0.55 + Math.random() * 0.8;
      addParticle({
        x: state.x + side * 5,
        y: LEVEL.pad.y + 0.4,
        z: (Math.random() - 0.5) * 8,
        vx: side * (2 + Math.random() * 5),
        vy: 1 + Math.random() * 3,
        vz: (Math.random() - 0.5) * 2,
        life: life,
        maxLife: life,
        size: 5 + Math.random() * 8,
        color: [0.2, 0.85, 0.65],
        alpha: 0.8
      });
    }
  }

  function fixedUpdate(dt) {
    const result = physics.stepPhysics(state, readInput(), LEVEL, dt);
    state = result.state;
    if (!lowFuelWarningPlayed && state.status === 'playing' && state.fuel <= 25 && state.fuel > 0) {
      lowFuelWarningPlayed = true;
      audio.lowFuel();
    }
    if (result.events.thrustActive) {
      spawnExhaust(dt);
    } else {
      exhaustRemainder = 0;
    }
    if (result.events.touchdown) {
      lastReason = result.events.reason;
      resultTimer = 0;
      accumulator = 0;
      clearControls();
      if (result.events.touchdown === 'landed') {
        audio.landing();
        spawnLandingDust();
        ui.announcer.textContent = 'Touchdown confirmed';
      } else {
        audio.crash();
        spawnExplosion();
        ui.announcer.textContent = `Lander lost. ${lastReason}`;
      }
    }
  }

  function updateParticles(dt) {
    const drag = Math.exp(-0.45 * dt);
    for (const particle of particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      particle.vx *= drag;
      particle.vy = particle.vy * drag - LEVEL.gravity * 0.22 * dt;
      if (particle.y < physics.terrainHeightAt(LEVEL, particle.x)) {
        particle.life = 0;
      }
    }
    particles = particles.filter(function (particle) {
      return particle.life > 0;
    });
  }

  function setWarning(element, warning) {
    element.classList.toggle('is-warning', warning);
  }

  function updateHud() {
    const altitude = Math.max(0, physics.getAltitude(state, LEVEL));
    const tiltDegrees = state.angle * 180 / Math.PI;
    ui.altitude.textContent = altitude.toFixed(1);
    ui.verticalSpeed.textContent = state.vy.toFixed(1);
    ui.horizontalSpeed.textContent = state.vx.toFixed(1);
    ui.tilt.textContent = `${tiltDegrees.toFixed(0)}°`;
    ui.fuelValue.textContent = `${Math.ceil(state.fuel)}%`;
    ui.fuelBar.style.transform = `scaleX(${physics.clamp(state.fuel / 100, 0, 1)})`;
    setWarning(ui.verticalSpeed, Math.abs(state.vy) > physics.LIMITS.maxVerticalSpeed);
    setWarning(ui.horizontalSpeed, Math.abs(state.vx) > physics.LIMITS.maxHorizontalSpeed);
    setWarning(ui.tilt, Math.abs(state.angle) > physics.LIMITS.maxTilt);
    setWarning(ui.fuelValue, state.fuel < 25);
    const labels = {
      ready: 'AWAITING LAUNCH',
      playing: 'DESCENT ACTIVE',
      landed: 'TOUCHDOWN',
      crashed: 'SIGNAL LOST'
    };
    if (ui.flightStatus.textContent !== labels[state.status]) {
      ui.flightStatus.textContent = labels[state.status];
    }
    ui.flightStatus.dataset.state = state.status;
    document.body.dataset.flightState = state.status;
  }

  function animate(now) {
    if (!running) {
      return;
    }
    const elapsed = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
    lastTime = now;
    if (!document.hidden) {
      if (state.status === 'playing') {
        const fixedStep = 1 / 120;
        accumulator += elapsed;
        let steps = 0;
        while (accumulator >= fixedStep && steps < 14 && state.status === 'playing') {
          fixedUpdate(fixedStep);
          accumulator -= fixedStep;
          steps += 1;
        }
      } else {
        accumulator = 0;
      }

      updateParticles(elapsed);
      if ((state.status === 'landed' || state.status === 'crashed')
        && ui.overlay.classList.contains('is-hidden')) {
        resultTimer += elapsed;
        if (resultTimer >= 0.9) {
          showOverlay(state.status);
        }
      }

      updateHud();
      const input = readInput();
      const thrustActive = state.status === 'playing' && input.thrust && state.fuel > 0;
      audio.setEngine(thrustActive);
      audio.setRotation(state.status === 'playing' && input.rotate !== 0, input.rotate);
      renderer.render(state, particles, thrustActive, now / 1000);
    }
    requestAnimationFrame(animate);
  }

  for (const button of controlButtons) {
    const control = button.dataset.control;
    button.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      unlockAudio();
      activePointers.set(event.pointerId, control);
      button.setPointerCapture(event.pointerId);
      updateTouchControls();
    });
    const release = function (event) {
      event.preventDefault();
      activePointers.delete(event.pointerId);
      updateTouchControls();
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
  }

  const keyMap = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'thrust',
    KeyW: 'thrust',
    Space: 'thrust'
  };

  window.addEventListener('keydown', function (event) {
    if (event.code === 'KeyM' && !event.repeat) {
      event.preventDefault();
      toggleSound();
      return;
    }
    if (event.code === 'KeyR') {
      event.preventDefault();
      resetGame();
      return;
    }
    if (event.code === 'Enter' && state.status !== 'playing') {
      event.preventDefault();
      startFlight();
      return;
    }
    if (event.code === 'Space' && state.status !== 'playing') {
      event.preventDefault();
      startFlight();
      keyControls.thrust = true;
      return;
    }
    const control = keyMap[event.code];
    if (control) {
      event.preventDefault();
      unlockAudio();
      keyControls[control] = true;
    }
  });

  window.addEventListener('keyup', function (event) {
    const control = keyMap[event.code];
    if (control) {
      event.preventDefault();
      keyControls[control] = false;
    }
  });

  ui.primaryButton.addEventListener('click', startFlight);
  ui.restartButton.addEventListener('click', resetGame);
  ui.soundButton.addEventListener('click', toggleSound);
  window.addEventListener('blur', clearControls);
  window.addEventListener('resize', function () {
    renderer.resize();
  });
  document.addEventListener('visibilitychange', function () {
    lastTime = performance.now();
    accumulator = 0;
    clearControls();
  });
  canvas.addEventListener('webglcontextlost', function (event) {
    event.preventDefault();
    running = false;
    showFatalError(new Error('WebGL context lost'));
  });

  resetGame();
  requestAnimationFrame(animate);
})();
