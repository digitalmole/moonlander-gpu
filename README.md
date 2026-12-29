# moonlander-gpu

A dependency-free HTML moonlander game with 2D flight physics, perspective 3D WebGL rendering, and multi-touch controls for iPadOS.

## Play

Open `index.html` in a current browser with WebGL 2 enabled. No build, package install, CDN, or network connection is required.

For a loopback-only local server:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8080`.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` verifies the game and publishes only its runtime files. It runs after pushes to `main` and supports manual dispatches.

1. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. Merge the game pull request. The push to `main` starts the **Deploy moonlander to Pages** workflow.
3. After the workflow finishes, open `https://digitalmole.github.io/moonlander-gpu/` in Safari or another WebGL 2-capable browser.

Pages availability and site visibility for a private repository depend on your GitHub plan and account or organization settings.

## Controls

- **Thrust:** hold **W**, **Up Arrow**, **Space**, or the on-screen **THRUST** button.
- **Rotate:** hold **A/D**, **Left/Right Arrow**, or the two on-screen **ROTATE** buttons.
- **Reset:** press **R** or the reset button.
- **Start:** press **Enter**, **Space**, or **Start descent**.
- **Sound:** press **M** or the **♪** button to mute or enable audio. The preference is saved locally.

The touch buttons use Pointer Events and pointer capture, so rotation and thrust can be held simultaneously on an iPad. The layout accounts for device safe areas and caps rendering at 2× device pixel ratio.

Sound is synthesized with Web Audio and starts only after your first input, following browser autoplay rules. Engine, rotation, landing, crash, and low-fuel effects use no downloaded audio assets. The iPad's silent switch and system volume still apply.

## Landing limits

Touch down with both feet on the illuminated cyan pad:

- Vertical speed at most **4.2 m/s**
- Horizontal speed at most **3.0 m/s**
- Tilt at most **8°**

Telemetry turns red when a speed or tilt limit is exceeded. Fuel is consumed only while the main engine fires.

## Implementation

- `level.js` contains the shared terrain, landing pad, flight constants, and starting state.
- `physics.js` contains deterministic, fixed-step-friendly 2D physics, terrain collision, fuel, rotation, and landing classification.
- `renderer.js` contains the raw WebGL 2 renderer, matrix math, 3D mesh generation, lighting, terrain, lander, star field, and GPU point particles.
- `audio.js` contains the Web Audio graph, synthesized effects, smooth engine loops, and mute state.
- `game.js` contains the fixed-timestep game loop, input, telemetry, particles, audio event wiring, and mission state flow.
- `index.html` and `styles.css` provide the responsive interface and touch controls.

The simulation is constrained to the XY plane. Depth, perspective, mesh lighting, and visual-only particle Z motion provide the 3D presentation without changing the 2D gameplay.

## Verify

Node.js 18 or newer is sufficient; there are no dependencies to install.

```sh
npm run check
npm test
```
