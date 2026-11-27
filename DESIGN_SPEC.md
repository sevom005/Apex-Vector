# APEX VECTOR — Technical Design Specification

## 1. Coordinate & Unit Conventions
- **Coordinate System:** Three.js right-handed Y-up:
  - `+Y`: Altitude (Sea level `Y = 0`)
  - `-Z`: Aircraft nose forward (identity orientation)
  - `+X`: Starboard (right wingtip)
- **Scale:** `1.0 unit = 1.0 meter`
- **Arena Geometry:**
  - Ocean Extent: `18,000 m × 18,000 m` (`±9,000 m`)
  - Combat Arena Radius: `7,500 m` (soft turn-back boundary at `6,800 m`)
  - Flight Ceiling: `4,200 m` (thin-air thrust/lift falloff above `3,500 m`)
  - Archipelago Spires: Peak heights `300 m – 760 m`, central canyon ring radius `~1,800 m`
- **Physical Constants:**
  - Gravity `g = 9.81 m/s²`
  - Speed of Sound (Mach 1) = `340 m/s`
  - Fixed Simulation Step: `FIXED_DT = 1 / 60 s` (`16.6667 ms`), clamped frame delta `<= 0.05 s`

## 2. Color & Visual Tokens
- **Style Mandate:** Pure tactical aerospace & sleek sci-fi/cyberpunk engineering aesthetics. Zero human characters, pilot portraits, or animals anywhere in 3D or UI.
- **Vanguard (Allied):** `#2be4ff` (Cyan Telemetry)
- **Obsidian (Hostile):** `#ff3d5a` (Crimson Alert), `#ff9f2e` (Amber Warning)
- **Vector-Drift / Mach Boost:** `#3effb4` (Neon Mint), `#52c8ff` (Plasma Core)
- **HUD Background Glass:** `rgba(7, 13, 22, 0.72)` with `1px solid rgba(43, 228, 255, 0.35)`

## 3. Controls & Key Bindings
- **Mouse-Aim Virtual Joystick (default ON, non-inverted):** Move cursor relative to screen center reticle to steer; toggleable in Hangar & Pause (`ESC`).
- **Keyboard Flight:**
  - `W` / `S`: Pitch Nose Down / Pitch Nose Up (respects Invert-Y setting)
  - `A` / `D`: Yaw Left / Yaw Right
  - `Q` / `E`: Roll Left / Roll Right
  - `Shift`: Afterburner / Throttle Up
  - `Ctrl` or `X`: Airbrake / Throttle Down
  - `Space`: **Post-Stall Vector-Thrust Drift** (exclusive binding; no `Shift+S`)
- **Combat & Squad:**
  - `LMB` / `J`: Rotary Vulcan Cannon
  - `RMB` / `K`: Fire Lock-On Missile
  - `R`: Switch Missile Mode (`IR` Short-Range / `RADAR` Long-Range)
  - `Tab`: Cycle Target Lock
  - `F`: Deploy Flares / Chaff Countermeasures
  - `C`: Cycle Camera (`CHASE` / `COCKPIT` / `ORBIT`)
  - `1` / `2` / `3`: Wingman Orders (`Attack Target` / `Cover Me` / `Engage Carrier`)
  - `ESC`: Pause / Settings

## 4. Playable Aircraft Specs
| ID | Name | Role | Cruise / AB (m/s) | Turn Rate | Drift Recovery | Hull HP | Flares |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `VX22` | VX-22 Phantom | Vector-Stealth | `315 / 435` | `2.35 rad/s` | `1.45x` | `100` | `10` |
| `F99` | F-99 Valkyrie | Interceptor | `365 / 515` | `1.95 rad/s` | `1.00x` | `95` | `8` |
| `A40` | A-40 Bastion | Heavy Strike | `285 / 390` | `1.80 rad/s` | `1.15x` | `165` | `14` |

## 5. Depth Precision, Module Size & Software WebGL Guardrails
- `WebGLRenderer` uses `logarithmicDepthBuffer: true` to prevent Z-fighting across `0.35 m` cockpit struts out to `24,000 m` horizon ocean. Every depth-writing custom `ShaderMaterial` includes Three.js `<logdepthbuf_pars_vertex>`, `<logdepthbuf_vertex>`, `<logdepthbuf_pars_fragment>`, and `<logdepthbuf_fragment>`.
- Every `.ts` file in `src/` (including `src/main.ts`) MUST remain strictly `< 500` lines.
- Renderer inspects `WEBGL_debug_renderer_info` on boot to flag software WebGL (`SwiftShader`/`llvmpipe`). On software WebGL, full visual fidelity is preserved; pass criteria verify `0` console/shader errors, `< 120` draw calls, pooled instancing, and `< 6 ms` average simulation CPU tick time.
