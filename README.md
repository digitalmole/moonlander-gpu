# Moon Lander GPU

Een Moon Lander game voor iPad met touch controls, GPU graphics (WebGL) en WebAssembly game engine.

##Features

- **Touch controls** geoptimaliseerd voor iPad
- **GPU graphics** via WebGL
- **WebAssembly** game engine geschreven in Rust
- **Responsive design** voor verschillende schermformaten
- **PWA-ready** voor offline gebruik

## Controls

- **◀ Left button**: Draai lander linksom
- **▶ Right button**: Draai lander rechtsom  
- **▲ Thrust button**: Activeer motor voor thrust

## Landing criteria

Om veilig te landen moet je:
- Op het groene landing platform landen
- Met lage verticale snelheid (< 0.3)
- Met lage horizontale snelheid (< 0.2)
- Met een hoek kleiner dan ~17 graden

## Build

```bash
# Installeer Rust en WASM target
rustup target add wasm32-unknown-unknown

# Build de game
./build.sh
```

## Deploy

Deploy de `www/` folder naar een web server of hosting service. De game werkt in elke moderne browser op iPad en desktop.

## Technology

- **Frontend**: HTML5, WebGL, JavaScript
- **Game Engine**: Rust compiled to WebAssembly
- **Controls**: Touch events API
