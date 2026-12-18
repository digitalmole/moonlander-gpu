// Moon Lander GPU - WebGL Renderer + WASM Game Engine

// Game state
const game = {
    lander: {
        x: 0.5,
        y: 0.8,
        vx: 0,
        vy: 0,
        angle: 0,
        fuel: 100,
    },
    terrain: [],
    landingPad: { x: 0.7, width: 0.15 },
    score: 0,
    gameState: 'playing', // playing, landed, crashed
    keys: {
        left: false,
        right: false,
        thrust: false,
    },
};

// WebGL setup
let canvas, gl;
let shaderProgram;
let positionBuffer;
let landerBuffer;
let terrainBuffer;

// WASM module
let wasmModule = null;
let wasmMemory = null;

// Initialize WebGL
function initWebGL() {
    canvas = document.getElementById('gameCanvas');
    gl = canvas.getContext('webgl', { antialias: true, alpha: false }) ||
         canvas.getContext('experimental-webgl');
    
    if (!gl) {
        alert('WebGL niet beschikbaar!');
        return false;
    }
    
    // Resize canvas
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    // Create shaders
    const vertexShaderSource = `
        attribute vec2 aPosition;
        uniform vec2 uOffset;
        uniform float uScale;
        uniform float uRotation;
        
        void main() {
            vec2 pos = aPosition * uScale;
            
            // Apply rotation
            float cos_r = cos(uRotation);
            float sin_r = sin(uRotation);
            mat2 rot = mat2(cos_r, -sin_r, sin_r, cos_r);
            pos = rot * pos;
            
            // Apply offset and convert to clip space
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
    
    // Create buffers
    positionBuffer = gl.createBuffer();
    landerBuffer = gl.createBuffer();
    terrainBuffer = gl.createBuffer();
    
    // Setup lander shape (triangle)
    const landerVertices = new Float32Array([
        0.0, 0.05,   // top
        -0.03, -0.03, // bottom left
        0.03, -0.03,  // bottom right
    ]);
    
    gl.bindBuffer(gl.ARRAY_BUFFER, landerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, landerVertices, gl.STATIC_DRAW);
    
    // Setup terrain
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
    // Generate simple terrain with a landing pad
    const segments = 50;
    const terrainPoints = [];
    
    for (let i = 0; i <= segments; i++) {
        const x = (i / segments) * 2 - 1; // -1 to 1
        let y = -0.8;
        
        // Add some hills
        y += Math.sin(x * 10) * 0.05;
        y += Math.cos(x * 7) * 0.03;
        
        // Flatten landing pad area
        const padCenter = game.landingPad.x * 2 - 1;
        const padHalfWidth = game.landingPad.width;
        if (Math.abs(x - padCenter) < padHalfWidth) {
            y = -0.8;
        }
        
        terrainPoints.push(x, y);
    }
    
    game.terrain = terrainPoints;
    
    gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(terrainPoints), gl.STATIC_DRAW);
}

// Load WASM module
async function loadWASM() {
    try {
        const response = await fetch('wasm/moonlander_engine.wasm');
        const bytes = await response.arrayBuffer();
        const result = await WebAssembly.instantiate(bytes, {});
        wasmModule = result.instance;
        console.log('WASM module loaded');
        return true;
    } catch (e) {
        console.warn('WASM not available, using JavaScript physics:', e);
        return false;
    }
}

// Touch/mouse controls
function setupControls() {
    const leftBtn = document.getElementById('leftButton');
    const rightBtn = document.getElementById('rightButton');
    const thrustBtn = document.getElementById('thrustButton');
    
    function setupButton(button, key) {
        button.addEventListener('touchstart', (e) => {
            e.preventDefault();
            game.keys[key] = true;
            button.classList.add('active');
        });
        
        button.addEventListener('touchend', (e) => {
            e.preventDefault();
            game.keys[key] = false;
            button.classList.remove('active');
        });
        
        button.addEventListener('touchcancel', (e) => {
            e.preventDefault();
            game.keys[key] = false;
            button.classList.remove('active');
        });
        
        // Mouse support for desktop testing
        button.addEventListener('mousedown', (e) => {
            e.preventDefault();
            game.keys[key] = true;
            button.classList.add('active');
        });
        
        button.addEventListener('mouseup', (e) => {
            e.preventDefault();
            game.keys[key] = false;
            button.classList.remove('active');
        });
        
        button.addEventListener('mouseleave', (e) => {
            game.keys[key] = false;
            button.classList.remove('active');
        });
    }
    
    setupButton(leftBtn, 'left');
    setupButton(rightBtn, 'right');
    setupButton(thrustBtn, 'thrust');
    
    // Restart button
    document.getElementById('restartButton').addEventListener('click', () => {
        resetGame();
    });
}

// Game logic
function updateGame(dt) {
    if (game.gameState !== 'playing') return;
    
    const lander = game.lander;
    const gravity = -0.5;
    const thrustPower = 2.0;
    const rotationSpeed = 2.0;
    
    // Rotation
    if (game.keys.left) {
        lander.angle -= rotationSpeed * dt;
    }
    if (game.keys.right) {
        lander.angle += rotationSpeed * dt;
    }
    
    // Clamp angle
    lander.angle = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, lander.angle));
    
    // Thrust
    let thrusting = false;
    if (game.keys.thrust && lander.fuel > 0) {
        thrusting = true;
        const thrustX = Math.sin(lander.angle) * thrustPower;
        const thrustY = Math.cos(lander.angle) * thrustPower;
        
        lander.vx += thrustX * dt;
        lander.vy += thrustY * dt;
        lander.fuel -= 10 * dt;
        
        if (lander.fuel < 0) lander.fuel = 0;
    }
    
    // Gravity
    lander.vy += gravity * dt;
    
    // Update position
    lander.x += lander.vx * dt;
    lander.y += lander.vy * dt;
    
    // Boundary checks
    if (lander.x < 0) { lander.x = 0; lander.vx = 0; }
    if (lander.x > 1) { lander.x = 1; lander.vx = 0; }
    if (lander.y > 1) { lander.y = 1; lander.vy = 0; }
    
    // Check landing
    const groundY = -0.8;
    const screenGroundY = (groundY + 1) / 2; // Convert to 0-1 range
    
    if (lander.y <= screenGroundY + 0.05) {
        const padCenter = game.landingPad.x;
        const padHalfWidth = game.landingPad.width / 2;
        const onPad = Math.abs(lander.x - padCenter) < padHalfWidth;
        const velocityOk = Math.abs(lander.vy) < 0.3 && Math.abs(lander.vx) < 0.2;
        const angleOk = Math.abs(lander.angle) < 0.3;
        
        if (onPad && velocityOk && angleOk) {
            game.gameState = 'landed';
            game.score += 100 + Math.floor(lander.fuel);
            showMessage('Gelandeerd!', `Je hebt veilig geland met ${Math.floor(lander.fuel)}% brandstof over!`);
        } else {
            game.gameState = 'crashed';
            showMessage('Gecrasht!', 'De lander is neergestort. Probeer opnieuw!');
        }
    }
    
    // Update UI
    updateUI();
}

function updateUI() {
    document.getElementById('fuelValue').textContent = Math.floor(game.lander.fuel);
    document.getElementById('heightValue').textContent = Math.floor(game.lander.y * 100);
    const speed = Math.sqrt(game.lander.vx ** 2 + game.lander.vy ** 2);
    document.getElementById('speedValue').textContent = (speed * 10).toFixed(1);
    document.getElementById('scoreValue').textContent = game.score;
}

function showMessage(title, text) {
    document.getElementById('messageTitle').textContent = title;
    document.getElementById('messageText').textContent = text;
    document.getElementById('messageOverlay').style.display = 'block';
}

function hideMessage() {
    document.getElementById('messageOverlay').style.display = 'none';
}

function resetGame() {
    game.lander = {
        x: 0.5,
        y: 0.8,
        vx: 0,
        vy: 0,
        angle: 0,
        fuel: 100,
    };
    game.gameState = 'playing';
    hideMessage();
    updateUI();
}

// Rendering
function render() {
    gl.clearColor(0.0, 0.0, 0.1, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    
    // Get uniform locations
    const posLocation = gl.getAttribLocation(shaderProgram, 'aPosition');
    const offsetLocation = gl.getUniformLocation(shaderProgram, 'uOffset');
    const scaleLocation = gl.getUniformLocation(shaderProgram, 'uScale');
    const rotationLocation = gl.getUniformLocation(shaderProgram, 'uRotation');
    const colorLocation = gl.getUniformLocation(shaderProgram, 'uColor');
    
    gl.enableVertexAttribArray(posLocation);
    
    // Draw terrain (as line strip)
    gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuffer);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(offsetLocation, 0, 0);
    gl.uniform1f(scaleLocation, 1.0);
    gl.uniform1f(rotationLocation, 0);
    gl.uniform4f(colorLocation, 0.5, 0.5, 0.5, 1.0);
    gl.drawArrays(gl.LINE_STRIP, 0, game.terrain.length / 2);
    
    // Draw landing pad marker
    const padCenter = game.landingPad.x * 2 - 1;
    const padLeft = padCenter - game.landingPad.width;
    const padRight = padCenter + game.landingPad.width;
    const padY = -0.8;
    
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const padVertices = new Float32Array([
        padLeft, padY,
        padRight, padY,
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, padVertices, gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    gl.uniform4f(colorLocation, 0, 1, 0, 1.0);
    gl.drawArrays(gl.LINES, 0, 2);
    
    // Draw lander
    gl.bindBuffer(gl.ARRAY_BUFFER, landerBuffer);
    gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);
    
    // Convert lander position from 0-1 to -1 to 1 clip space
    const landerX = game.lander.x * 2 - 1;
    const landerY = game.lander.y * 2 - 1;
    
    gl.uniform2f(offsetLocation, landerX, landerY);
    gl.uniform1f(scaleLocation, 1.0);
    gl.uniform1f(rotationLocation, -game.lander.angle);
    
    if (game.gameState === 'crashed') {
        gl.uniform4f(colorLocation, 1.0, 0.2, 0.2, 1.0);
    } else if (game.keys.thrust && game.lander.fuel > 0) {
        gl.uniform4f(colorLocation, 1.0, 1.0, 0.2, 1.0);
    } else {
        gl.uniform4f(colorLocation, 1.0, 1.0, 1.0, 1.0);
    }
    
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    
    // Draw stars (background)
    drawStars();
}

function drawStars() {
    // Simple star field - draw some points
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const starVertices = [];
    for (let i = 0; i < 50; i++) {
        const x = (Math.random() * 2 - 1);
        const y = (Math.random() * 2 - 1);
        starVertices.push(x, y);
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

// Main game loop
let lastTime = 0;

function gameLoop(currentTime) {
    const dt = Math.min((currentTime - lastTime) / 1000, 0.05); // Cap at 50ms
    lastTime = currentTime;
    
    updateGame(dt);
    render();
    
    requestAnimationFrame(gameLoop);
}

// Initialize game
async function init() {
    if (!initWebGL()) return;
    
    setupControls();
    await loadWASM();
    resetGame();
    
    requestAnimationFrame(gameLoop);
}

// Start game when page loads
window.addEventListener('load', init);
