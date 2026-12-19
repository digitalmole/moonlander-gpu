// Moon Lander GPU - WebGL Renderer + WASM Game Engine
// Features: High Scores, Sound Effects, Earth Background, 2-Player Splitscreen

// ===== GAME STATE =====
const game = {
    mode: 'single', // 'single' or 'dual'
    players: [],
    scores: [],
    soundEnabled: true,
    gameState: 'playing', // 'playing', 'landed', 'crashed', 'gameover'
};

function createPlayer(id, startX) {
    return {
        id: id,
        x: startX,
        y: 0.8,
        vx: 0,
        vy: 0,
        angle: 0,
        fuel: 100,
        score: 0,
        landed: false,
        crashed: false,
        keys: {
            left: false,
            right: false,
            thrust: false,
        },
    };
}

function resetGame() {
    game.players = [];
    if (game.mode === 'single') {
        game.players.push(createPlayer(1, 0.5));
    } else {
        game.players.push(createPlayer(1, 0.25));
        game.players.push(createPlayer(2, 0.75));
    }
    game.gameState = 'playing';
    hideMessage();
    updateUI();
}

// ===== HIGH SCORES =====
const HIGH_SCORE_KEY = 'moonlander_highscores';

function loadHighScores() {
    try {
        const stored = localStorage.getItem(HIGH_SCORE_KEY);
        return stored ? JSON.parse(stored) : [];
    } catch (e) {
        return [];
    }
}

function saveHighScore(score, playerName = 'Speler') {
    const scores = loadHighScores();
    scores.push({ score, name: playerName, date: new Date().toISOString() });
    scores.sort((a, b) => b.score - a.score);
    const topScores = scores.slice(0, 10);
    localStorage.setItem(HIGH_SCORE_KEY, JSON.stringify(topScores));
    return topScores;
}

function displayHighScores() {
    const scores = loadHighScores();
    const listEl = document.getElementById('scoreItems');
    const containerEl = document.getElementById('highScoreList');
    
    if (scores.length === 0) {
        containerEl.style.display = 'none';
        return;
    }
    
    containerEl.style.display = 'block';
    listEl.innerHTML = scores.slice(0, 5).map((entry, i) => `
        <div class="score-item">
            <span class="rank">${i + 1}.</span>
            <span>${entry.name}</span>
            <span>${entry.score}</span>
        </div>
    `).join('');
}

// ===== SOUND SYSTEM =====
const Sound = {
    ctx: null,
    enabled: true,
    
    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
    },
    
    playThrust() {
        if (!this.enabled) return;
        this.init();
        const ctx = this.ctx;
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(80, ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.1);
        
        gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.1);
    },
    
    playLanding() {
        if (!this.enabled) return;
        this.init();
        const ctx = this.ctx;
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        oscillator.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
        oscillator.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
        
        gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
        
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.5);
    },
    
    playCrash() {
        if (!this.enabled) return;
        this.init();
        const ctx = this.ctx;
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(200, ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(50, ctx.currentTime + 0.3);
        
        gainNode.gain.setValueAtTime(0.4, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        
        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.3);
    },
    
    toggle() {
        this.enabled = !this.enabled;
        document.getElementById('soundToggle').textContent = this.enabled ? '🔊' : '🔇';
    }
};

// ===== WEBGL SETUP =====
let canvas, gl;
let shaderProgram;
let positionBuffer;
let landerBuffer;
let terrainBuffer;
let earthBuffer;

function initWebGL() {
    canvas = document.getElementById('gameCanvas');
    gl = canvas.getContext('webgl', { antialias: true, alpha: false }) ||
         canvas.getContext('experimental-webgl');
    
    if (!gl) {
        alert('WebGL niet beschikbaar!');
        return false;
    }
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    const vertexShaderSource = `
        attribute vec2 aPosition;
        uniform vec2 uOffset;
        uniform float uScale;
        uniform float uRotation;
        
        void main() {
            vec2 pos = aPosition * uScale;
            float cos_r = cos(uRotation);
            float sin_r = sin(uRotation);
            mat2 rot = mat2(cos_r, -sin_r, sin_r, cos_r);
            pos = rot * pos;
            pos += uOffset;
            gl_Position = vec4(pos, 0.0, 1.0);
        }
    `;
    
    const fragmentShaderSource = `
        precision mediump float;
        uniform vec4 uColor;
        
        void main() {
            gl_FragColor = uColor;
        }
    `;
    
    const vertexShader = createShader(gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
    
    shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);
    gl.linkProgram(shaderProgram);
    
    if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
        alert('Shader link error: ' + gl.getProgramInfoLog(shaderProgram));
        return false;
    }
    
    gl.useProgram(shaderProgram);
    
    positionBuffer = gl.createBuffer();
    landerBuffer = gl.createBuffer();
    terrainBuffer = gl.createBuffer();
    earthBuffer = gl.createBuffer();
    
    // Lander shape (triangle)
    const landerVertices = new Float32Array([
        0.0, 0.05,
        -0.03, -0.03,
        0.03, -0.03,
    ]);
    
    gl.bindBuffer(gl.ARRAY_BUFFER, landerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, landerVertices, gl.STATIC_DRAW);
    
    // Earth (circle approximated with triangle fan)
    const earthVertices = [];
    const earthSegments = 32;
    const earthRadius = 0.15;
    for (let i = 0; i < earthSegments; i++) {
        const angle1 = (i / earthSegments) * Math.PI * 2;
        const angle2 = ((i + 1) / earthSegments) * Math.PI * 2;
        earthVertices.push(0, 0);
        earthVertices.push(Math.cos(angle1) * earthRadius, Math.sin(angle1) * earthRadius);
        earthVertices.push(Math.cos(angle2) * earthRadius, Math.sin(angle2) * earthRadius);
    }
    
    gl.bindBuffer(gl.ARRAY_BUFFER, earthBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(earthVertices), gl.STATIC_DRAW);
    
    generateTerrain();
    
    return true;
}

function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        alert('Shader compile error: ' + gl.getShaderInfoLog(shader));
        return null;
    }
    
    return shader;
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    gl.viewport(0, 0, canvas.width, canvas.height);
}

function generateTerrain() {
    const segments = 50;
    const terrainPoints = [];
    
    for (let i = 0; i <= segments; i++) {
        const x = (i / segments) * 2 - 1;
        let y = -0.8;
        y += Math.sin(x * 10) * 0.05;
        y += Math.cos(x * 7) * 0.03;
        
        // Flatten landing pad areas
        if (game.mode === 'single') {
            const padCenter = 0.7 * 2 - 1;
            if (Math.abs(x - padCenter) < 0.15) y = -0.8;
        } else {
            const pad1Center = 0.25 * 2 - 1;
            const pad2Center = 0.75 * 2 - 1;
            if (Math.abs(x - pad1Center) < 0.1 || Math.abs(x - pad2Center) < 0.1) y = -0.8;
        }
        
        terrainPoints.push(x, y);
    }
    
    gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(terrainPoints), gl.STATIC_DRAW);
}

// ===== CONTROLS =====
function setupControls() {
    function setupButton(buttonId, playerId, key) {
        const button = document.getElementById(buttonId);
        if (!button) return;
        
        const press = (e) => {
            e.preventDefault();
            const player = game.players.find(p => p.id === playerId);
            if (player) {
                player.keys[key] = true;
                button.classList.add('active');
                if (key === 'thrust') Sound.playThrust();
            }
        };
        
        const release = (e) => {
            e.preventDefault();
            const player = game.players.find(p => p.id === playerId);
            if (player) {
                player.keys[key] = false;
                button.classList.remove('active');
            }
        };
        
        button.addEventListener('touchstart', press);
        button.addEventListener('touchend', release);
        button.addEventListener('touchcancel', release);
        button.addEventListener('mousedown', press);
        button.addEventListener('mouseup', release);
        button.addEventListener('mouseleave', release);
    }
    
    setupButton('p1LeftButton', 1, 'left');
    setupButton('p1RightButton', 1, 'right');
    setupButton('p1ThrustButton', 1, 'thrust');
    setupButton('p2LeftButton', 2, 'left');
    setupButton('p2RightButton', 2, 'right');
    setupButton('p2ThrustButton', 2, 'thrust');
    
    document.getElementById('restartButton').addEventListener('click', resetGame);
    document.getElementById('soundToggle').addEventListener('click', () => Sound.toggle());
    
    // Mode buttons
    document.getElementById('singleModeBtn').addEventListener('click', () => {
        game.mode = 'single';
        document.getElementById('singleModeBtn').classList.add('active');
        document.getElementById('dualModeBtn').classList.remove('active');
        document.getElementById('player2Controls').style.display = 'none';
        document.getElementById('bottomControls').className = 'single';
        generateTerrain();
        resetGame();
    });
    
    document.getElementById('dualModeBtn').addEventListener('click', () => {
        game.mode = 'dual';
        document.getElementById('dualModeBtn').classList.add('active');
        document.getElementById('singleModeBtn').classList.remove('active');
        document.getElementById('player2Controls').style.display = 'flex';
        document.getElementById('bottomControls').className = 'dual';
        generateTerrain();
        resetGame();
    });
}

// ===== GAME LOGIC =====
function updateGame(dt) {
    if (game.gameState !== 'playing') return;
    
    const gravity = -0.5;
    const thrustPower = 2.0;
    const rotationSpeed = 2.0;
    
    for (const player of game.players) {
        if (player.landed || player.crashed) continue;
        
        // Rotation
        if (player.keys.left) player.angle -= rotationSpeed * dt;
        if (player.keys.right) player.angle += rotationSpeed * dt;
        player.angle = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, player.angle));
        
        // Thrust
        if (player.keys.thrust && player.fuel > 0) {
            const thrustX = Math.sin(player.angle) * thrustPower;
            const thrustY = Math.cos(player.angle) * thrustPower;
            player.vx += thrustX * dt;
            player.vy += thrustY * dt;
            player.fuel -= 10 * dt;
            if (player.fuel < 0) player.fuel = 0;
        }
        
        // Gravity
        player.vy += gravity * dt;
        
        // Update position
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        
        // Boundaries
        if (player.x < 0) { player.x = 0; player.vx = 0; }
        if (player.x > 1) { player.x = 1; player.vx = 0; }
        if (player.y > 1) { player.y = 1; player.vy = 0; }
        
        // Check landing
        const groundY = -0.8;
        const screenGroundY = (groundY + 1) / 2;
        
        if (player.y <= screenGroundY + 0.05) {
            let onPad = false;
            if (game.mode === 'single') {
                onPad = Math.abs(player.x - 0.7) < 0.075;
            } else {
                const pad1 = Math.abs(player.x - 0.25) < 0.05;
                const pad2 = Math.abs(player.x - 0.75) < 0.05;
                onPad = pad1 || pad2;
            }
            
            const velocityOk = Math.abs(player.vy) < 0.3 && Math.abs(player.vx) < 0.2;
            const angleOk = Math.abs(player.angle) < 0.3;
            
            if (onPad && velocityOk && angleOk) {
                player.landed = true;
                player.score = 100 + Math.floor(player.fuel);
                Sound.playLanding();
                const scores = saveHighScore(player.score, `Speler ${player.id}`);
                if (game.mode === 'single' || game.players.every(p => p.landed || p.crashed)) {
                    game.gameState = 'landed';
                    showMessage('Gelandeerd!', `Speler ${player.id} heeft geland met ${player.score} punten!`, scores);
                }
            } else {
                player.crashed = true;
                Sound.playCrash();
                if (game.mode === 'single' || game.players.every(p => p.landed || p.crashed)) {
                    game.gameState = 'crashed';
                    showMessage('Gecrasht!', `Speler ${player.id} is neergestort!`, loadHighScores());
                }
            }
        }
    }
    
    updateUI();
}

function updateUI() {
    const player = game.players[0];
    if (!player) return;
    
    document.getElementById('fuelValue').textContent = Math.floor(player.fuel);
    document.getElementById('heightValue').textContent = Math.floor(player.y * 100);
    const speed = Math.sqrt(player.vx ** 2 + player.vy ** 2);
    document.getElementById('speedValue').textContent = (speed * 10).toFixed(1);
    document.getElementById('scoreValue').textContent = player.score;
}

function showMessage(title, text, scores = null) {
    document.getElementById('messageTitle').textContent = title;
    document.getElementById('messageText').textContent = text;
    if (scores) {
        const listEl = document.getElementById('scoreItems');
        listEl.innerHTML = scores.slice(0, 5).map((entry, i) => `
            <div class="score-item">
                <span class="rank">${i + 1}.</span>
                <span>${entry.name}</span>
                <span>${entry.score}</span>
            </div>
        `).join('');
        document.getElementById('highScoreList').style.display = 'block';
    } else {
        document.getElementById('highScoreList').style.display = 'none';
    }
    document.getElementById('messageOverlay').style.display = 'block';
}

function hideMessage() {
    document.getElementById('messageOverlay').style.display = 'none';
}

// ===== RENDERING =====
function render() {
    gl.clearColor(0.0, 0.0, 0.1, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    const offsetLocation = gl.getUniformLocation(shaderProgram, 'uOffset');
    const scaleLocation = gl.getUniformLocation(shaderProgram, 'uScale');
    const rotationLocation = gl.getUniformLocation(shaderProgram, 'uRotation');
    const colorLocation = gl.getUniformLocation(shaderProgram, 'uColor');
    
    gl.enableVertexAttribArray(posLocation);
    
    // Draw stars background
    drawStars();
    
    // Draw Earth in background
    drawEarth();
    
    // Draw terrain
    gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuffer);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(offsetLocation, 0, 0);
    gl.uniform1f(scaleLocation, 1.0);
    gl.uniform1f(rotationLocation, 0);
    gl.uniform4f(colorLocation, 0.5, 0.5, 0.5, 1.0);
    gl.drawArrays(gl.LINE_STRIP, 0, 51);
    
    // Draw landing pads
    drawLandingPads();
    
    // Draw players
    for (const player of game.players) {
        drawPlayer(player);
    }
}

function drawStars() {
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const starVertices = [];
    for (let i = 0; i < 50; i++) {
        starVertices.push(Math.random() * 2 - 1, Math.random() * 2 - 1);
    }
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(starVertices), gl.DYNAMIC_DRAW);
    
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(shaderProgram, 'uOffset'), 0, 0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uScale'), 0.02);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uRotation'), 0);
    gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 1.0, 1.0, 1.0, 0.5);
    gl.drawArrays(gl.POINTS, 0, 50);
}

function drawEarth() {
    // Draw Earth in top-right corner of the screen
    gl.bindBuffer(gl.ARRAY_BUFFER, earthBuffer);
    
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    
    // Position Earth at top right
    const earthX = 0.7;
    const earthY = 0.7;
    
    gl.uniform2f(gl.getUniformLocation(shaderProgram, 'uOffset'), earthX, earthY);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uScale'), 1.0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uRotation'), 0);
    
    // Earth blue color
    gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 0.2, 0.4, 0.8, 1.0);
    gl.drawArrays(gl.TRIANGLES, 0, 96);
    
    // Draw a smaller inner circle for detail
    gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 0.3, 0.6, 0.9, 1.0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uScale'), 0.7);
    gl.drawArrays(gl.TRIANGLES, 0, 96);
}

function drawLandingPads() {
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(shaderProgram, 'uOffset'), 0, 0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uScale'), 1.0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uRotation'), 0);
    gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 0, 1, 0, 1.0);
    
    const padY = -0.8;
    
    if (game.mode === 'single') {
        const padCenter = 0.7 * 2 - 1;
        const vertices = new Float32Array([
            padCenter - 0.15, padY,
            padCenter + 0.15, padY,
        ]);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.LINES, 0, 2);
    } else {
        const pad1Center = 0.25 * 2 - 1;
        const pad2Center = 0.75 * 2 - 1;
        const vertices = new Float32Array([
            pad1Center - 0.1, padY,
            pad1Center + 0.1, padY,
            pad2Center - 0.1, padY,
            pad2Center + 0.1, padY,
        ]);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.LINES, 0, 4);
    }
}

function drawPlayer(player) {
    gl.bindBuffer(gl.ARRAY_BUFFER, landerBuffer);
    
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    
    const landerX = player.x * 2 - 1;
    const landerY = player.y * 2 - 1;
    
    gl.uniform2f(gl.getUniformLocation(shaderProgram, 'uOffset'), landerX, landerY);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uScale'), 1.0);
    gl.uniform1f(gl.getUniformLocation(shaderProgram, 'uRotation'), -player.angle);
    
    if (player.crashed) {
        gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 1.0, 0.2, 0.2, 1.0);
    } else if (player.landed) {
        gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 0.2, 1.0, 0.2, 1.0);
    } else if (player.keys.thrust && player.fuel > 0) {
        gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 1.0, 1.0, 0.2, 1.0);
    } else if (player.id === 2) {
        gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 0.4, 0.6, 1.0, 1.0);
    } else {
        gl.uniform4f(gl.getUniformLocation(shaderProgram, 'uColor'), 1.0, 1.0, 1.0, 1.0);
    }
    
    gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ===== MAIN LOOP =====
let lastTime = 0;

function gameLoop(currentTime) {
    const dt = Math.min((currentTime - lastTime) / 1000, 0.05);
    lastTime = currentTime;
    
    updateGame(dt);
    render();
    
    requestAnimationFrame(gameLoop);
}

// ===== INIT =====
async function init() {
    if (!initWebGL()) return;
    
    setupControls();
    resetGame();
    
    requestAnimationFrame(gameLoop);
}

window.addEventListener('load', init);
