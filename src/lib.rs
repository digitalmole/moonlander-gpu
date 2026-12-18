// Moon Lander Game Engine - WebAssembly module
// Handles physics, game state, and collision detection

#[no_mangle]
pub extern "C" fn create_game() -> i32 {
    1 // Game state: 1 = playing
}

#[no_mangle]
pub extern "C" fn update_physics(
    lander_x: f32,
    lander_y: f32,
    lander_vx: f32,
    lander_vy: f32,
    angle: f32,
    thrust: f32,
    dt: f32,
) -> f32 {
    // Simple gravity
    let gravity: f32 = -9.81 * 0.1; // Scaled for game feel
    
    // Thrust applies force opposite to lander angle
    let thrust_force = thrust * 20.0;
    let thrust_x = thrust_force * angle.sin();
    let thrust_y = thrust_force * angle.cos();
    
    // Update velocities
    let new_vx = lander_vx + thrust_x * dt;
    let new_vy = lander_vy + (gravity + thrust_y) * dt;
    
    // Update position
    let _new_x = lander_x + new_vx * dt;
    let _new_y = lander_y + new_vy * dt;
    
    // Return new vertical velocity (simplified for now)
    new_vy
}

#[no_mangle]
pub extern "C" fn check_landing(
    _lander_x: f32,
    lander_y: f32,
    lander_vx: f32,
    lander_vy: f32,
    angle: f32,
    ground_y: f32,
) -> i32 {
    // Check if lander is at ground level
    if lander_y <= ground_y + 0.05 {
        // Check landing conditions
        let velocity_ok = lander_vy.abs() < 2.0 && lander_vx.abs() < 1.0;
        let angle_ok = angle.abs() < 0.3; // Less than ~17 degrees
        
        if velocity_ok && angle_ok {
            1 // Safe landing
        } else {
            2 // Crash
        }
    } else {
        0 // Still flying
    }
}

#[no_mangle]
pub extern "C" fn fuel_burn(thrust: f32, dt: f32) -> f32 {
    // Fuel consumption rate
    thrust * dt * 0.5
}
