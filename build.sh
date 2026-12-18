#!/bin/bash
# Build script for Moon Lander GPU

set -e

echo "Building Moon Lander GPU..."

# Build Rust WASM module
cargo build --target wasm32-unknown-unknown --release

# Copy WASM to www directory
mkdir -p www/wasm
cp target/wasm32-unknown-unknown/release/moonlander_engine.wasm www/wasm/

echo "Build complete!"
echo "Open www/index.html in a web browser or deploy the www/ directory."
