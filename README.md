# APEX VECTOR

> **100% Pure Code 3D Jet Fighter Combat Game**  
> Built with TypeScript, Three.js, Custom GLSL Shaders, Web Audio API, and HTML5 Canvas / SVG HUD. Zero external 3D models, zero external textures, zero external audio samples.

![Apex Vector Tactical Combat](https://img.shields.io/badge/Platform-Web-blue?style=flat-square)
![Three.js](https://img.shields.io/badge/Three.js-r187-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)

---

## ⚡ Key Features

1. **Post-Stall Vector-Thrust Drift (Pugachev's Cobra / PSM):**
   - High-fidelity bank-to-turn flight aerodynamics with realistic lift, drag, G-load, and afterburner consumption.
   - Hold `[SPACE]` to disengage flight stabilizers and pivot up to 180° on your momentum vector to snap-lock tailing bogeys mid-slide.

2. **Dynamic Storm-Cloud Stealth & Thermal Cover:**
   - Layered procedural volumetric cloud decks over an infinite GLSL Gerstner ocean.
   - Diving into storm clouds breaks radar locks, hides thermal signatures, and creates diegetic cockpit condensation.

3. **5v5 Tactical Squadron Dogfights + Airborne Carrier Boss:**
   - **Player + 4 Allied AI Aces (Vanguard Squad)** vs **5 Hostile AI Aces (Obsidian Wing) + 1 Massive Airborne Command Carrier**.
   - Destructible carrier sub-systems: Radar Array, 4 AA Flak/Missile Turrets, Shield Generators, and Thermal Core.
   - Live tactical wingman orders: `[1] Attack Target`, `[2] Cover Me`, `[3] Free Hunt / Engage Carrier`.

4. **3 Procedurally-Constructed Playable Jets:**
   - **VX-22 Phantom:** Vector-stealth fighter with forward-swept wings, twin vectoring nozzles, and rapid drift recovery.
   - **F-99 Valkyrie:** High-altitude delta-canard interceptor with maximum Mach speeds and extended missile range.
   - **A-40 Bastion:** Heavy twin-boom strike frame with reinforced titanium armor, rotary vulcan, and dual missile salvos.

5. **100% Synthesized Procedural Web Audio:**
   - Jet turbine noise pitched by throttle, afterburner rumble, Vulcan cannon fire bursts, dynamic lock-on alert tones, incoming missile warnings, and muffled sub-bass detonations.

6. **Diegetic Combat HUD & Dynamic Lead Indicator:**
   - 3D target brackets, dynamic velocity lead reticle pipper, airspeed/altitude ladders, G-meter, 3D radar scope, and tactical comms transcript.

---

## 🎮 Flight Controls

| Control | Action |
| :--- | :--- |
| **Mouse / Arrow Keys** | Pitch & Yaw (Flight Aim) |
| **W / S** | Pitch Down / Pitch Up |
| **A / D** | Roll Left / Roll Right |
| **Q / E** | Rudder Yaw Left / Right |
| **Left Shift** | Throttle Up / Afterburner |
| **Left Ctrl / X** | Throttle Down / Airbrakes |
| **SPACE** | **Vector-Drift Mode (Post-Stall Cobra)** |
| **Left Mouse / F** | Fire Vulcan Rotary Cannon |
| **Right Mouse / R** | Launch Radar Homing Missile |
| **C** | Deploy Countermeasure Flare Salvo |
| **TAB** | Cycle Target Lock |
| **V** | Cycle Camera (Chase / Cockpit HUD / Orbit) |
| **1 / 2 / 3** | Wingman Commands (Attack / Cover / Free Hunt) |
| **ESC** | Tactical Pause & Settings Menu |

---

## 🛠️ Development & Build Setup

```bash
# Clone the repository
git clone https://github.com/sevom005/Apex-Vector.git
cd Apex-Vector

# Install dependencies
npm install

# Start local dev server
npm run dev

# Run unit and stress test suites
npm run test
npm run test:stress

# Build production bundle
npm run build
```

---

## 📐 Architecture

- `src/core/`: Game state manager, event bus, settings, and input polling.
- `src/models/`: Pure procedural geometry for aircraft, carrier, turrets, and control surfaces.
- `src/physics/`: Aerodynamic flight model, vector-drift controller, and multi-mode camera rig.
- `src/combat/`: Vulcan ballistics, proportional-navigation homing missiles, flares, and GPU particle VFX.
- `src/ai/`: Finite state machine aces, collision avoidance, tactical wingman orders, and carrier defense AI.
- `src/audio/`: Web Audio API procedural synthesis engine.
- `src/world/`: GLSL sky atmosphere, Gerstner ocean shader, procedural island spires, and cloud layers.
- `src/ui/`: Interactive 3D hangar menu, SVG/Canvas fighter HUD, pause modal, and post-match debrief.

---

## 📄 License
MIT License. Created by [sevom005](https://github.com/sevom005).
