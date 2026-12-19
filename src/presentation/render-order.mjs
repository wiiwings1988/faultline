/**
 * Unified 3D Battlefield Render Layer Contract (Three.js `Object3D.renderOrder`).
 *
 * Three.js renders `opaqueObjects` first, then `transparentObjects` sorted strictly by
 * `renderOrder` ascending before camera-space Z sorting. Any `depthWrite: false` transparent VFX
 * left at `renderOrder = 0` will draw BEFORE `renderOrder >= 1` transparent ground surfaces
 * (such as Zerg Creep, contact splats, selection rings, or building holograms), allowing those
 * ground/building passes to overwrite airborne bullets, flames, and explosions whenever they sit
 * above the Y=0 floor.
 *
 * Keep all stage layers strictly inside the 7 bands below (mirrored in `stage/environment/`):
 */
export const RENDER_ORDER = Object.freeze({
  // Band 0: Opaque terrain, rocks, opaque unit & building hulls, 3D warheads, casings & fragments
  OPAQUE_WORLD: 0,
  // Band 1: Elevated ground surfaces writing depth (Snow = 1, Coastal puddles = 1, Zerg Creep = 1)
  GROUND_SURFACE: 1,
  // Band 2: Ground contact decals & rain splashes (Building splats = 2, unit soft shadows = 2, rain impacts = 2)
  GROUND_DECAL: 2,
  // Band 3: Tactical ground indicators & command feedback (3..9)
  GROUND_GUIDE: 3,        // PushGuide flame range decal, rally lines, placement rings
  SELECTION_RING: 4,      // Selection & hover rings / command ripples (selection-rings.mjs: 4..8)
  PLACEMENT_PAD: 9,       // Building placement footprint grid pad
  // Band 4: Unit/Building transparent sub-meshes & construction holograms (10..12)
  MODEL_TRANSPARENT: 10,  // Helmet visors, cockpit glass, energy domes, cloaked/dissolve shells
  HOLO_DEPTH_PREPASS: 11, // Construction / placement hologram occlusion prepass
  HOLO_SHELL: 12,         // Construction / placement hologram translucent shell
  // Band 5: Combat projectiles, beams, smoke, burning flames & explosions (16..20)
  VFX_SMOKE: 16,          // Volumetric smoke clouds, Firebat chest vapor, Vespene smoke, NormalBlending smoke/goo
  VFX_PROJECTILE: 18,     // Rifle tracers, missile wakes, energy/acid bolts, laser beams, muzzle flashes
  VFX_FLAME: 19,          // Firebat burning flame jets & embers, flamethrower tongues, burning death flames
  VFX_GLOW: 20,           // Additive hit sparks, explosion fireballs, plasma cores, electric arcs
  // Band 6: Atmospheric weather overlays (environment/weather: 24..26)
  WEATHER_PRECIP: 24,
  WEATHER_VOLUME: 25,
  WEATHER_BOLT: 26,
})
