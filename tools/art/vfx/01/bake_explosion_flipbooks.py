#!/usr/bin/env python3
"""
Own-authored HD 8x8 (2048x2048, 256x256/frame) volumetric explosion flipbook baker.

Runs headlessly inside Blender 5.2 LTS (`CYCLES` volumetric path tracing, 40° RTS ortho camera):
  - Multi-lobe smooth-union (smin) asymmetric blast cluster + ground shock Mach ring + radial ejecta jets
  - Advected 3D fluid coordinates (eddies expand & rise with the plume instead of swimming through static noise)
  - Dual-octave Voronoi F1 cauliflower billow domes + curl-distorted multi-octave fBm micro-filaments
  - Core-vs-rind adiabatic cooling: outer billow crowns cool into dark 40°-sunlit carbon soot while
    inner core and inter-lobe creases glow with incandescent blackbody magma
  - Linear float OpenEXR capture -> associative premultiplied AgX/filmic highlight roll-off -> RGBA WebP

Usage:
  blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/01/bake_explosion_flipbooks.py -- --preview
  blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/01/bake_explosion_flipbooks.py -- --all
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parents[4]
OUT_DIR = REPO_ROOT / "assets/vfx/flipbooks/01"


def median3_2d(a: np.ndarray) -> np.ndarray:
    p = np.pad(a, 1, mode="edge")
    neighbors = np.stack([p[dy : dy + a.shape[0], dx : dx + a.shape[1]] for dy in range(3) for dx in range(3)], axis=0)
    return np.median(neighbors, axis=0)


def blur5_2d(a: np.ndarray) -> np.ndarray:
    p = np.pad(a, ((0, 0), (2, 2)), mode="edge")
    h = (p[:, 0:-4] + 4.0 * p[:, 1:-3] + 6.0 * p[:, 2:-2] + 4.0 * p[:, 3:-1] + p[:, 4:]) / 16.0
    p2 = np.pad(h, ((2, 2), (0, 0)), mode="edge")
    return (p2[0:-4, :] + 4.0 * p2[1:-3, :] + 6.0 * p2[2:-2, :] + 4.0 * p2[3:-1, :] + p2[4:, :]) / 16.0
def smoothstep(e0: float, e1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - e0) / max(1e-6, e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def linear_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1.0 / 2.4) - 0.055)


def tonemap_associative_firesmoke(rgba_lin: np.ndarray, fire_boost: float = 1.0) -> np.ndarray:
    """Convert Cycles linear associated (premultiplied) EXR RGBA into sRGB-encoded premultiplied RGBA8
    calibrated for Faultline's `firesmoke` (`One + Dst*(1 - SrcAlpha)`) shader."""
    rgb = np.maximum(0.0, rgba_lin[..., :3]) * fire_boost
    alpha = np.clip(rgba_lin[..., 3], 0.0, 1.0)

    # Smooth Monte Carlo alpha speckle on translucent smoke fringes (Cycles OIDN denoises RGB, not Alpha)
    a_med = median3_2d(alpha)
    a_b1 = blur5_2d(a_med)
    a_b2 = blur5_2d(a_b1)
    fringe_w = 1.0 - np.clip((a_med - 0.88) / 0.10, 0.0, 1.0)
    a_clean = a_med * (1.0 - fringe_w) + (0.65 * a_b1 + 0.35 * a_b2) * fringe_w
    ratio = np.where(alpha > 0.015, np.minimum(1.35, a_clean / np.maximum(alpha, 1e-4)), 0.0)
    hot_ratio = np.clip(a_clean / np.maximum(alpha, 0.02), 0.0, 1.2)
    is_hot = np.clip((np.max(rgb, axis=-1) - 0.25) / 0.45, 0.0, 1.0)
    rgb *= (is_hot * hot_ratio + (1.0 - is_hot) * ratio)[..., None]
    alpha = a_clean

    # Radial safety vignette near cell edges (guarantees strictly zero border pixels for mipmap/UV safety)
    h, w = alpha.shape
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx + 0.5) / w * 2.0 - 1.0
    ny = (yy + 0.5) / h * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    edge_fade = 1.0 - np.clip((r - 0.84) / 0.11, 0.0, 1.0) ** 2
    rgb *= edge_fade[..., None]
    alpha *= edge_fade

    # Chromaticity-preserving filmic highlight shoulder:
    # Keep mid-fire (1500K..3500K) intensely saturated fiery crimson-orange-amber,
    # and only roll superheated (>2.4 linear) blast cores smoothly into incandescent ivory-gold!
    rgb_vivid = np.stack([
        rgb[..., 0] * 1.14,
        np.power(np.maximum(rgb[..., 1], 0.0), 1.06) * 0.96,
        np.power(np.maximum(rgb[..., 2], 0.0), 1.18) * 0.78,
    ], axis=-1)
    peak = np.max(rgb_vivid, axis=-1, keepdims=True)
    lum = 0.24 * rgb_vivid[..., 0:1] + 0.68 * rgb_vivid[..., 1:2] + 0.08 * rgb_vivid[..., 2:3]
    shoulder = rgb_vivid / (1.0 + 0.52 * rgb_vivid + 0.12 * peak)
    white_core = lum / (1.0 + 0.45 * lum)
    hot_mix = np.clip((peak - 2.1) / 4.8, 0.0, 0.72)
    warm_white = np.concatenate([white_core * 1.04, white_core * 0.94, white_core * 0.74], axis=-1)
    mapped_lin = shoulder * (1.0 - hot_mix) + warm_white * hot_mix
    mapped_lin = np.clip(mapped_lin, 0.0, 1.0)

    # Zero sub-threshold alpha dust so transparent borders carry strictly zero additive RGB
    kill = alpha < (1.6 / 255.0)
    alpha = np.where(kill, 0.0, alpha)
    mapped_lin = np.where(kill[..., None], 0.0, mapped_lin)

    srgb = linear_to_srgb(mapped_lin)
    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.rint(srgb * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
    return out


class VolumetricExplosionRig:
    """Procedural multi-lobe Cycles volumetric explosion studio aligned to Faultline's 40° RTS camera."""

    def __init__(self, resolution: int = 256, samples: int = 12) -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.scene = bpy.context.scene
        self.scene.render.engine = "CYCLES"
        self.scene.cycles.samples = samples
        self.scene.cycles.use_adaptive_sampling = True
        self.scene.cycles.adaptive_threshold = 0.022
        self.scene.cycles.volume_step_rate = 0.34
        self.scene.cycles.volume_max_steps = 192
        self.scene.cycles.max_bounces = 1
        self.scene.cycles.volume_bounces = 1
        self.scene.cycles.transparent_max_bounces = 2
        self.scene.cycles.use_denoising = True
        if hasattr(self.scene.cycles, "denoiser"):
            self.scene.cycles.denoiser = "OPENIMAGEDENOISE"
        self.scene.render.film_transparent = True
        self.scene.render.resolution_x = resolution
        self.scene.render.resolution_y = resolution
        self.scene.render.resolution_percentage = 100
        self.scene.render.image_settings.file_format = "OPEN_EXR"
        self.scene.render.image_settings.color_mode = "RGBA"
        self.scene.render.image_settings.color_depth = "16"

        # Dark neutral world (zero background bleed, subtle sky ambient on smoke)
        world = bpy.data.worlds.new("VfxWorld")
        self.scene.world = world
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.16, 0.20, 0.26, 1.0)
            bg.inputs[1].default_value = 0.45

        # 40° RTS Orthographic Camera
        bpy.ops.object.camera_add()
        self.cam = self.scene.camera = bpy.context.object
        self.cam.data.type = "ORTHO"
        self.cam.data.ortho_scale = 3.15
        elev = math.radians(40.0)
        dist = 10.0
        self.cam.location = Vector((0.0, -dist * math.cos(elev), dist * math.sin(elev)))
        self.cam.rotation_euler = (Vector((0.0, 0.0, 0.08)) - self.cam.location).to_track_quat("-Z", "Y").to_euler()

        # Key 40° Sun + Cool Sky Rim + Dynamic Ground Fire Bounce (sculpts 3D smoke crowns on both dark & bright maps)
        self.sun_light = self._add_area_light("KeySun", (-4.4, -3.2, 6.0), 560.0, (1.0, 0.91, 0.78), 3.0)
        self.sky_light = self._add_area_light("SkyFill", (3.8, 3.4, 4.6), 175.0, (0.60, 0.77, 1.0), 4.2)
        self.bounce_light = self._add_area_light("FireBounce", (0.0, -1.2, -2.6), 180.0, (1.0, 0.40, 0.08), 2.6)

        # Bounding volume domain icosphere (unit radius=1.0; object-space shader coords stay invariant via Texture Coordinate -> Generated/World!)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.58, location=(0.0, 0.0, 0.08))
        self.domain = bpy.context.object

        self.lobe_centers: list[bpy.types.ShaderNodeCombineXYZ] = []
        self.lobe_radii: list[bpy.types.ShaderNodeValue] = []
        self.lobe_heats: list[bpy.types.ShaderNodeValue] = []
        self.u_advect_scale: bpy.types.ShaderNodeValue
        self.u_rise_z: bpy.types.ShaderNodeValue
        self.u_erosion: bpy.types.ShaderNodeValue
        self.u_density_gain: bpy.types.ShaderNodeValue
        self.u_temp_kelvin: bpy.types.ShaderNodeValue
        self.u_blackbody_gain: bpy.types.ShaderNodeValue
        self.u_crackle_depth: bpy.types.ShaderNodeValue
        self.u_smoke_val: bpy.types.ShaderNodeCombineColor
        self.u_seed_offset: bpy.types.ShaderNodeCombineXYZ

        self._build_volume_shader()

    def _add_area_light(self, name: str, loc: tuple[float, float, float], power: float, color: tuple[float, float, float], size: float) -> bpy.types.Light:
        ldata = bpy.data.lights.new(name, "AREA")
        ldata.energy = power
        ldata.color = color
        ldata.size = size
        obj = bpy.data.objects.new(name, ldata)
        self.scene.collection.objects.link(obj)
        obj.location = Vector(loc)
        obj.rotation_euler = (Vector((0.0, 0.0, 0.1)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        return ldata

    def _build_volume_shader(self) -> None:
        mat = bpy.data.materials.new("ExplosionVolume")
        nt = mat.node_tree
        nodes = nt.nodes
        links = nt.links
        nodes.clear()

        def val_node(name: str, v: float) -> bpy.types.ShaderNodeValue:
            n = nodes.new("ShaderNodeValue")
            n.label = name
            n.outputs[0].default_value = v
            return n

        def math_node(op: str, a=None, b=None, c=None, clamp: bool = False):
            n = nodes.new("ShaderNodeMath")
            n.operation = op
            n.use_clamp = clamp
            if a is not None:
                if isinstance(a, (int, float)):
                    n.inputs[0].default_value = float(a)
                else:
                    links.new(a, n.inputs[0])
            if b is not None:
                if isinstance(b, (int, float)):
                    n.inputs[1].default_value = float(b)
                else:
                    links.new(b, n.inputs[1])
            if c is not None and len(n.inputs) > 2:
                if isinstance(c, (int, float)):
                    n.inputs[2].default_value = float(c)
                else:
                    links.new(c, n.inputs[2])
            return n.outputs[0]

        def vmath(op: str, a=None, b=None, scale=None):
            n = nodes.new("ShaderNodeVectorMath")
            n.operation = op
            if a is not None:
                if isinstance(a, tuple):
                    n.inputs[0].default_value = a
                else:
                    links.new(a, n.inputs[0])
            if b is not None:
                if isinstance(b, tuple):
                    n.inputs[1].default_value = b
                else:
                    links.new(b, n.inputs[1])
            if scale is not None:
                if isinstance(scale, (int, float)):
                    n.inputs["Scale"].default_value = float(scale)
                else:
                    links.new(scale, n.inputs["Scale"])
            return n.outputs["Vector"] if op != "DISTANCE" and op != "LENGTH" else n.outputs["Value"]

        # Animated uniforms
        self.u_advect_scale = val_node("AdvectScale", 1.0)
        self.u_rise_z = val_node("RiseZ", 0.0)
        self.u_erosion = val_node("Erosion", 0.0)
        self.u_density_gain = val_node("DensityGain", 12.0)
        self.u_temp_kelvin = val_node("TempKelvin", 3400.0)
        self.u_blackbody_gain = val_node("BlackbodyGain", 2.5)
        self.u_crackle_depth = val_node("CrackleDepth", 0.55)

        self.u_smoke_val = nodes.new("ShaderNodeCombineColor")
        self.u_smoke_val.inputs["Red"].default_value = 0.14
        self.u_smoke_val.inputs["Green"].default_value = 0.13
        self.u_smoke_val.inputs["Blue"].default_value = 0.12

        self.u_seed_offset = nodes.new("ShaderNodeCombineXYZ")

        tex_coord = nodes.new("ShaderNodeTexCoord")
        pos = tex_coord.outputs["Object"]

        # Advected fluid coordinate: P_adv = (pos - (0, 0, rise_z)) / advect_scale + seed_offset
        rise_vec = nodes.new("ShaderNodeCombineXYZ")
        links.new(self.u_rise_z.outputs[0], rise_vec.inputs["Z"])
        p_shifted = vmath("SUBTRACT", pos, rise_vec.outputs["Vector"])
        inv_scale = math_node("DIVIDE", 1.0, self.u_advect_scale.outputs[0])
        p_scaled = vmath("SCALE", p_shifted, scale=inv_scale)
        p_fluid = vmath("ADD", p_scaled, self.u_seed_offset.outputs["Vector"])

        # Curl / Domain-Warp vector field so billows swirl organically
        warp_noise = nodes.new("ShaderNodeTexNoise")
        warp_noise.inputs["Scale"].default_value = 1.65
        warp_noise.inputs["Detail"].default_value = 4.0
        warp_noise.inputs["Roughness"].default_value = 0.58
        warp_noise.inputs["Distortion"].default_value = 0.65
        links.new(p_fluid, warp_noise.inputs["Vector"])
        warp_centered = vmath("SUBTRACT", warp_noise.outputs["Color"], (0.5, 0.5, 0.5))
        p_warped = vmath("ADD", p_fluid, vmath("SCALE", warp_centered, scale=0.46))

        # Primary Cauliflower Billow Domes: 1 - Voronoi F1
        voro1 = nodes.new("ShaderNodeTexVoronoi")
        voro1.feature = "F1"
        voro1.inputs["Scale"].default_value = 2.35
        voro1.inputs["Randomness"].default_value = 0.92
        links.new(p_warped, voro1.inputs["Vector"])
        billow1 = math_node("POWER", math_node("SUBTRACT", 1.0, voro1.outputs["Distance"], clamp=True), 1.35)

        # Secondary finer Cauliflower Sub-lobes
        voro2 = nodes.new("ShaderNodeTexVoronoi")
        voro2.feature = "F1"
        voro2.inputs["Scale"].default_value = 4.9
        voro2.inputs["Randomness"].default_value = 0.95
        links.new(p_warped, voro2.inputs["Vector"])
        billow2 = math_node("POWER", math_node("SUBTRACT", 1.0, voro2.outputs["Distance"], clamp=True), 1.45)

        # High-frequency crisp turbulent filaments (gives razor-sharp 256px/frame detail!)
        fbm_hi = nodes.new("ShaderNodeTexNoise")
        fbm_hi.inputs["Scale"].default_value = 7.8
        fbm_hi.inputs["Detail"].default_value = 8.0
        fbm_hi.inputs["Roughness"].default_value = 0.66
        fbm_hi.inputs["Distortion"].default_value = 0.42
        links.new(p_warped, fbm_hi.inputs["Vector"])

        # Smooth-union of 10 animated 3D lobes (asymmetric multi-headed blast cluster + Mach dust ring lobes)
        # Each lobe i computes normalized signed field contribution & weighted local heat
        smin_k = 0.24
        field_d = None
        heat_acc = None
        weight_acc = None

        for i in range(10):
            c_node = nodes.new("ShaderNodeCombineXYZ")
            c_node.label = f"LobeCenter_{i}"
            r_node = val_node(f"LobeRadius_{i}", 0.35)
            h_node = val_node(f"LobeHeat_{i}", 1.0)
            self.lobe_centers.append(c_node)
            self.lobe_radii.append(r_node)
            self.lobe_heats.append(h_node)

            dist = vmath("DISTANCE", pos, c_node.outputs["Vector"])
            # Signed distance to sphere: dist - radius
            sd = math_node("SUBTRACT", dist, r_node.outputs[0])
            if field_d is None:
                field_d = sd
            else:
                field_d = math_node("SMOOTH_MIN", field_d, sd, smin_k)

            # Gaussian lobe heat weight: exp(-2.4 * (dist / max(0.08, radius))^2)
            norm_d = math_node("DIVIDE", dist, math_node("MAXIMUM", r_node.outputs[0], 0.06))
            w = math_node("EXPONENT", math_node("MULTIPLY", math_node("MULTIPLY", norm_d, norm_d), -2.1))
            hw = math_node("MULTIPLY", w, h_node.outputs[0])
            heat_acc = hw if heat_acc is None else math_node("ADD", heat_acc, hw)
            weight_acc = w if weight_acc is None else math_node("ADD", weight_acc, w)

        local_lobe_heat = math_node("DIVIDE", heat_acc, math_node("ADD", weight_acc, 0.001))

        # Carve deep 3D cauliflower domes & fine filaments into the multi-lobe surface!
        surface_disp = math_node(
            "ADD",
            math_node("MULTIPLY", billow1, 0.34),
            math_node(
                "ADD",
                math_node("MULTIPLY", billow2, 0.16),
                math_node("MULTIPLY", math_node("SUBTRACT", fbm_hi.outputs["Fac"], 0.48), 0.24),
            ),
        )
        # Positive inside_depth means inside the billowing pyro plume
        raw_inside = math_node("SUBTRACT", surface_disp, field_d)
        eroded_inside = math_node("SUBTRACT", raw_inside, self.u_erosion.outputs[0])

        # Sharp yet organic volumetric edge density (high internal optical depth so billows look sculpted, not foggy!)
        edge_ramp = math_node("DIVIDE", eroded_inside, 0.13, clamp=True)
        shaped_density = math_node("POWER", edge_ramp, 0.78)
        micro_mod = math_node("ADD", 0.55, math_node("MULTIPLY", fbm_hi.outputs["Fac"], 0.85))
        final_density = math_node(
            "MULTIPLY",
            math_node("MULTIPLY", shaped_density, micro_mod),
            self.u_density_gain.outputs[0],
        )

        # Core-vs-Rind Decoupled Temperature (Adiabatic Soot Shell + Glowing Inter-Billow Magma Fissures!):
        # - Deep interior (`raw_inside` high) is hottest
        # - Voronoi creases (`voro1.Distance` high -> between two billow caps!) stay incandescent orange-red,
        #   while outer convex billow crowns (`billow1` high, `raw_inside` shallow) cool into dark carbon soot!
        core_depth = math_node("DIVIDE", math_node("MAXIMUM", eroded_inside, 0.0), 0.36, clamp=True)
        fissure_glow = math_node(
            "ADD",
            math_node("MULTIPLY", voro1.outputs["Distance"], 0.72),
            math_node("MULTIPLY", voro2.outputs["Distance"], 0.34),
        )
        soot_crown_cool = math_node("MULTIPLY", billow1, self.u_crackle_depth.outputs[0])
        thermal_mask = math_node(
            "SUBTRACT",
            math_node("ADD", math_node("MULTIPLY", core_depth, 0.88), math_node("MULTIPLY", fissure_glow, 0.56)),
            math_node("MULTIPLY", soot_crown_cool, 0.52),
            clamp=True,
        )
        thermal_mask = math_node("MULTIPLY", math_node("POWER", thermal_mask, 1.35), local_lobe_heat, clamp=True)

        # Map thermal_mask to physical Kelvin temperature & Blackbody Intensity
        local_kelvin = math_node("MULTIPLY", self.u_temp_kelvin.outputs[0], math_node("ADD", 0.32, math_node("MULTIPLY", thermal_mask, 0.95)))
        bb_intensity = math_node("MULTIPLY", self.u_blackbody_gain.outputs[0], math_node("POWER", thermal_mask, 1.15))

        pv = nodes.new("ShaderNodeVolumePrincipled")
        pv.inputs["Anisotropy"].default_value = 0.34  # forward-scattering silver lining on smoke rims
        pv.inputs["Absorption Color"].default_value = (0.06, 0.052, 0.048, 1.0)
        pv.inputs["Blackbody Tint"].default_value = (1.0, 0.58, 0.20, 1.0)
        links.new(self.u_smoke_val.outputs["Color"], pv.inputs["Color"])
        links.new(final_density, pv.inputs["Density"])
        links.new(bb_intensity, pv.inputs["Blackbody Intensity"])
        links.new(local_kelvin, pv.inputs["Temperature"])

        out = nodes.new("ShaderNodeOutputMaterial")
        links.new(pv.outputs["Volume"], out.inputs["Volume"])
        self.domain.data.materials.append(mat)

    def configure_frame(self, preset: str, frame_idx: int, total_frames: int = 64) -> bool:
        """Set physical lobe positions, radii, temperatures, and erosion for `frame_idx`.
        Returns False if frame is intentionally 100% empty (e.g. final dissipation tail)."""
        u = frame_idx / float(total_frames - 1)

        if preset == "explosion_orange":
            if frame_idx >= 63:
                return False
            # Deterministic asymmetric 3D blast vectors (7 main pyro lobes + 3 low Mach-stem dust/ejecta lobes)
            rng = np.random.default_rng(20261219)
            seed_vec = (0.37, -0.81, 0.53)
            # Fast supersonic blast expansion decelerating under air drag: u^0.38
            blast = (u + 0.008) ** 0.38
            rise_z = 0.46 * (u ** 1.28) - 0.14
            advect_scale = 0.30 + 0.86 * blast

            # Flash -> Rolling Fireball -> Smoldering Sculpted Charcoal Smoke -> Airy Eroding Wisps
            if frame_idx == 0:
                kelvin = 5600.0
                bb_gain = 7.5
                density = 17.0
                erosion = 0.17
                crackle = 0.14
                blast_scale = 0.20
            else:
                blast_scale = 0.25 + 0.84 * blast
                heat_decay = 1.0 - smoothstep(0.03, 0.62, u)
                kelvin = 1150.0 + 4450.0 * (heat_decay ** 1.12)
                bb_gain = 11.2 * (heat_decay ** 1.32) * (1.0 - smoothstep(0.54, 0.74, u))
                # Density peaks during fireball (f04..f22), then thins & erodes progressively into swirling smoke wisps
                smoke_thin = 1.0 - 0.76 * smoothstep(0.32, 0.92, u)
                tail_kill = 1.0 - smoothstep(0.80, 0.992, u)
                density = 16.0 * smoke_thin * tail_kill
                erosion = 0.02 + 0.42 * (smoothstep(0.28, 0.99, u) ** 1.18)
                crackle = 0.26 + 0.64 * smoothstep(0.06, 0.40, u)

            smoke_albedo = 0.22 + 0.11 * smoothstep(0.28, 0.88, u)
            fire_bounce = 340.0 * max(0.0, 1.0 - u * 2.0) ** 2

        elif preset == "fireboom_orange":
            # Fuel-rich napalm secondary hull burst: starts wider/hotter at f00, burns fiercely f00..f26, clears by f52
            if frame_idx >= 53:
                return False
            u_eff = frame_idx / 52.0
            rng = np.random.default_rng(19980331)
            seed_vec = (-1.14, 0.62, -0.39)
            blast = (0.12 + 0.88 * u_eff) ** 0.42
            blast_scale = 0.42 + 0.68 * blast
            rise_z = 0.38 * (u_eff ** 1.20) - 0.10
            advect_scale = 0.40 + 0.75 * blast

            heat_decay = 1.0 - smoothstep(0.06, 0.68, u_eff)
            kelvin = 1250.0 + 4250.0 * (heat_decay ** 1.04)
            bb_gain = 12.0 * (heat_decay ** 1.25) * (1.0 - smoothstep(0.58, 0.78, u_eff))
            smoke_thin = 1.0 - 0.78 * smoothstep(0.36, 0.94, u_eff)
            tail_kill = 1.0 - smoothstep(0.76, 0.99, u_eff)
            density = 15.0 * smoke_thin * tail_kill
            erosion = 0.02 + 0.44 * (smoothstep(0.30, 0.99, u_eff) ** 1.15)
            crackle = 0.30 + 0.58 * smoothstep(0.05, 0.44, u_eff)
            smoke_albedo = 0.21 + 0.10 * smoothstep(0.32, 0.90, u_eff)
            fire_bounce = 380.0 * max(0.0, 1.0 - u_eff * 1.85) ** 2
        else:
            raise ValueError(f"Unknown preset: {preset}")

        self.u_seed_offset.inputs["X"].default_value = seed_vec[0]
        self.u_seed_offset.inputs["Y"].default_value = seed_vec[1]
        self.u_seed_offset.inputs["Z"].default_value = seed_vec[2]
        self.u_advect_scale.outputs[0].default_value = advect_scale
        self.u_rise_z.outputs[0].default_value = rise_z
        self.u_erosion.outputs[0].default_value = erosion
        self.u_density_gain.outputs[0].default_value = max(0.0, density)
        self.u_temp_kelvin.outputs[0].default_value = kelvin
        self.u_blackbody_gain.outputs[0].default_value = max(0.0, bb_gain)
        self.u_crackle_depth.outputs[0].default_value = crackle
        self.u_smoke_val.inputs["Red"].default_value = smoke_albedo * 1.04
        self.u_smoke_val.inputs["Green"].default_value = smoke_albedo * 0.98
        self.u_smoke_val.inputs["Blue"].default_value = smoke_albedo * 0.93
        self.bounce_light.energy = fire_bounce

        # Position 10 asymmetric 3D blast lobes (core + upper buoyant mushroom crown + radial ejecta + low shock skirt)
        lobe_templates = [
            # (dir_x, dir_y, dir_z, dist_mul, rad_base, rad_grow, heat_mul, buoy_mul)
            (0.00,  0.00,  0.06, 0.08, 0.35, 0.38, 1.25, 0.85),  # central detonation heart
            (-0.66, -0.32, 0.48, 0.70, 0.25, 0.35, 1.10, 1.18),  # upper-left sunward crown lobe
            (0.72, -0.25,  0.40, 0.74, 0.23, 0.33, 1.05, 1.08),  # upper-right lobe
            (0.12,  0.60,  0.56, 0.66, 0.27, 0.37, 1.02, 1.30),  # high buoyant mushroom cap
            (-0.52, 0.48,  0.24, 0.72, 0.21, 0.31, 0.96, 0.98),  # back-left shear lobe
            (0.58,  0.44, -0.10, 0.70, 0.20, 0.30, 0.94, 0.76),  # mid-right ejecta lobe
            (-0.88, 0.06, -0.16, 0.86, 0.16, 0.24, 0.92, 0.52),  # fast left radial ejecta finger
            (0.85, -0.16, -0.22, 0.88, 0.15, 0.23, 0.94, 0.48),  # fast right radial ejecta finger
            (-0.38, -0.66, -0.36, 0.76, 0.19, 0.28, 0.80, 0.28), # front-left Mach dust skirt
            (0.36, -0.60, -0.38, 0.74, 0.18, 0.27, 0.78, 0.26),  # front-right Mach dust skirt
        ]

        for i, tpl in enumerate(lobe_templates):
            dx, dy, dz, dmul, r0, rg, hmul, bmul = tpl
            jx = float(rng.uniform(-0.14, 0.14))
            jy = float(rng.uniform(-0.14, 0.14))
            jz = float(rng.uniform(-0.10, 0.12))
            vx, vy, vz = dx + jx, dy + jy, dz + jz
            norm = math.sqrt(vx * vx + vy * vy + vz * vz) or 1.0
            vx, vy, vz = vx / norm, vy / norm, vz / norm

            travel = blast_scale * dmul * (0.85 + 0.25 * float(rng.uniform(0.0, 1.0)))
            cx = vx * travel
            cy = vy * travel
            cz = vz * travel * 0.82 + rise_z * bmul
            rad = blast_scale * (r0 + rg * smoothstep(0.0, 0.85, u))

            self.lobe_centers[i].inputs["X"].default_value = cx
            self.lobe_centers[i].inputs["Y"].default_value = cy
            self.lobe_centers[i].inputs["Z"].default_value = cz
            self.lobe_radii[i].outputs[0].default_value = min(0.68, rad)
            self.lobe_heats[i].outputs[0].default_value = hmul

        return True

    def render_frame_rgba8(self, preset: str, frame_idx: int, tmp_exr: Path) -> np.ndarray:
        res = self.scene.render.resolution_x
        active = self.configure_frame(preset, frame_idx)
        if not active:
            return np.zeros((res, res, 4), dtype=np.uint8)
        self.scene.render.filepath = str(tmp_exr)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(str(tmp_exr), check_existing=False)
        try:
            arr = np.array(img.pixels[:], dtype=np.float32).reshape((res, res, 4))
            # Blender image pixels are bottom-to-top; flip vertically to standard top-to-bottom image coords
            arr = arr[::-1, :, :]
        finally:
            bpy.data.images.remove(img)
        return tonemap_associative_firesmoke(arr, fire_boost=1.08)


def save_png_via_blender(rgba8: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    h, w, _ = rgba8.shape
    img = bpy.data.images.new("SaveBuf", width=w, height=h, alpha=True, float_buffer=False)
    try:
        # Blender expects bottom-to-top float [0..1]
        flipped = rgba8[::-1, :, :].astype(np.float32) / 255.0
        img.pixels.foreach_set(flipped.ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
    finally:
        bpy.data.images.remove(img)


def encode_webp(png_path: Path, webp_path: Path) -> None:
    """Use VP8L `-exact -near_lossless 45` so associative `firesmoke` textures never suffer
    16x16 YUV 4:2:0 DCT macroblock halos or transparent-pixel RGB predictor bleed."""
    webp_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "cwebp",
            "-quiet",
            "-exact",
            "-near_lossless", "45",
            "-z", "6",
            str(png_path),
            "-o", str(webp_path),
        ],
        check=True,
    )


def bake_preview_strip(out_png: Path) -> None:
    t0 = time.time()
    rig = VolumetricExplosionRig(resolution=256, samples=16)
    sample_frames = [1, 4, 11, 20, 32, 48]
    strip = np.zeros((256 * 2, 256 * len(sample_frames), 4), dtype=np.uint8)
    with tempfile.TemporaryDirectory() as td:
        exr_p = Path(td) / "frame.exr"
        for idx, f in enumerate(sample_frames):
            cell = rig.render_frame_rgba8("explosion_orange", f, exr_p)
            # Top row: composited over dark storm slate (0.12) to inspect fire & glowing cracks
            # Bottom row: composited over bright whitebox terrain (0.76) to inspect dark charcoal smoke contrast & zero halo!
            a = cell[..., 3:4].astype(np.float32) / 255.0
            rgb = cell[..., :3].astype(np.float32) / 255.0
            for row_i, bg in enumerate([0.11, 0.78]):
                comp = np.clip(rgb + bg * (1.0 - a), 0.0, 1.0)
                comp_u8 = np.empty((256, 256, 4), dtype=np.uint8)
                comp_u8[..., :3] = np.rint(comp * 255.0).astype(np.uint8)
                comp_u8[..., 3] = 255
                strip[row_i * 256 : (row_i + 1) * 256, idx * 256 : (idx + 1) * 256] = comp_u8
            border_a = max(cell[0, :, 3].max(), cell[-1, :, 3].max(), cell[:, 0, 3].max(), cell[:, -1, 3].max())
            print(f"[Preview f{f:02d}] maxRGB={cell[...,:3].max()} maxA={cell[...,3].max()} meanA={cell[...,3].mean():.1f} borderMaxA={border_a}")
    save_png_via_blender(strip, out_png)
    print(f"Saved preview contact strip -> {out_png} in {time.time() - t0:.2f}s")


def bake_all_sheets(only_preset: str | None = None) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rig = VolumetricExplosionRig(resolution=256, samples=12)
    jobs = [
        ("explosion_orange", OUT_DIR / "explosion-orange-8x8.webp"),
        ("fireboom_orange", OUT_DIR / "fireboom-orange-8x8.webp"),
    ]
    if only_preset:
        jobs = [j for j in jobs if j[0] == only_preset]
        if not jobs:
            raise ValueError(f"Unknown --preset {only_preset}")
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        exr_p = tmp / "frame.exr"
        for preset, out_webp in jobs:
            t0 = time.time()
            atlas = np.zeros((2048, 2048, 4), dtype=np.uint8)
            max_border = 0
            for f in range(64):
                r, c = divmod(f, 8)
                cell = rig.render_frame_rgba8(preset, f, exr_p)
                b_max = int(max(cell[0, :, 3].max(), cell[-1, :, 3].max(), cell[:, 0, 3].max(), cell[:, -1, 3].max()))
                if b_max > max_border:
                    max_border = b_max
                atlas[r * 256 : (r + 1) * 256, c * 256 : (c + 1) * 256] = cell
            tmp_png = tmp / f"{preset}.png"
            save_png_via_blender(atlas, tmp_png)
            encode_webp(tmp_png, out_webp)
            sz_kb = out_webp.stat().st_size / 1024.0
            print(f"[Baked {preset}] -> {out_webp.relative_to(REPO_ROOT)} ({sz_kb:.1f} KB, 2048x2048, maxCellBorderAlpha={max_border}, {time.time()-t0:.1f}s)")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "--preview" in argv:
        out_p = Path(argv[argv.index("--preview") + 1]) if len(argv) > argv.index("--preview") + 1 else (REPO_ROOT / "out/vfx-preview-strip.png")
        bake_preview_strip(out_p)
    elif "--preset" in argv:
        bake_all_sheets(argv[argv.index("--preset") + 1])
    else:
        bake_all_sheets()


if __name__ == "__main__":
    main()
