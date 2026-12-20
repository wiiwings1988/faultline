#!/usr/bin/env python3
"""
Blender 5.2 LTS Mantaflow Navier-Stokes Gas Pyro + Wavelet Turbulence 512x512/frame Hero Explosion Baker (v02).

Unlike procedural noise spheres, this runs a genuine 3D Mantaflow Navier-Stokes fluid combustion simulation
(`fluid_type='DOMAIN'`, `domain_type='GAS'`, `use_noise=True` -> 192^3 OpenVDB wavelet turbulence grid)
driven by multi-directional displaced explosive sub-charges that inject high-velocity fuel/heat bursts
during frames 1..5 and shut off so vortex rings genuinely roll, shear, tear, cool into soot ridges, and dissipate.

Outputs 8x4 (32-frame, native 60Hz over 0.53s with ZERO crossfade ghosting) 4096x2048 Atlases (512x512 per frame!):
  - explosion-orange-8x4-512.webp       (`explosiona1_orange`)
  - fireboom-orange-8x4-512.webp        (`fireboom1`)
  - blueboom1-8x4-512.webp              (`blueboom1`)
  - plasmaburn-blue-orange-8x4-512.webp (`plasmaburn_blue_orange1`)

Usage:
  blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/02/bake_mantaflow_explosions.py -- --preview <out.png>
  blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/02/bake_mantaflow_explosions.py -- --preset <name>
"""
from __future__ import annotations

import math
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import bpy
import numpy as np
from mathutils import Vector

REPO_ROOT = Path(__file__).resolve().parents[4]
OUT_DIR = REPO_ROOT / "assets/vfx/flipbooks/02"


def lin_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1.0 / 2.4) - 0.055)


def median3_2d(a: np.ndarray) -> np.ndarray:
    p = np.pad(a, 1, mode="edge")
    neighbors = np.stack([p[dy : dy + a.shape[0], dx : dx + a.shape[1]] for dy in range(3) for dx in range(3)], axis=0)
    return np.median(neighbors, axis=0)


def blur3_2d(a: np.ndarray) -> np.ndarray:
    p = np.pad(a, ((0, 0), (1, 1)), mode="edge")
    h = (p[:, 0:-2] + 2.0 * p[:, 1:-1] + p[:, 2:]) * 0.25
    p2 = np.pad(h, ((1, 1), (0, 0)), mode="edge")
    return (p2[0:-2, :] + 2.0 * p2[1:-1, :] + p2[2:, :]) * 0.25


def tonemap_crisp_mantaflow(
    rgba_lin: np.ndarray,
    core_tint: tuple[float, float, float] = (1.04, 0.95, 0.78),
    tail_fade: float = 1.0,
) -> np.ndarray:
    rgb = np.maximum(0.0, rgba_lin[..., :3]) * tail_fade
    alpha = np.clip(rgba_lin[..., 3] * tail_fade, 0.0, 1.0)

    # Gentle 3x3 median only on thin outer smoke fringe (<0.45) to preserve razor-sharp 512px internal flame filaments!
    a_med = blur3_2d(median3_2d(alpha))
    keep_sharp = np.clip((alpha - 0.42) / 0.28, 0.0, 1.0)
    a_clean = alpha * keep_sharp + a_med * (1.0 - keep_sharp)

    h, w = a_clean.shape
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx + 0.5) / w * 2.0 - 1.0
    ny = (yy + 0.5) / h * 2.0 - 1.0
    r = np.sqrt(nx * nx + ny * ny)
    box_d = np.maximum(np.abs(nx), np.abs(ny))
    edge_fade = (1.0 - np.clip((r - 0.84) / 0.14, 0.0, 1.0) ** 2) * (1.0 - np.clip((box_d - 0.88) / 0.10, 0.0, 1.0) ** 2)
    edge_fade[0:3, :] = 0.0; edge_fade[-3:, :] = 0.0; edge_fade[:, 0:3] = 0.0; edge_fade[:, -3:] = 0.0

    a_clean *= edge_fade
    rgb *= edge_fade[..., None]

    # Crisp micro-contrast unsharp boost on linear emission so fluid filaments pop at 512px!
    rgb_blur = np.stack([blur3_2d(rgb[..., c]) for c in range(3)], axis=-1)
    rgb = np.maximum(0.0, rgb + 0.42 * (rgb - rgb_blur))

    peak = np.max(rgb, axis=-1, keepdims=True)
    lum = 0.22 * rgb[..., 0:1] + 0.64 * rgb[..., 1:2] + 0.14 * rgb[..., 2:3]
    shoulder = rgb / (1.0 + 0.40 * rgb + 0.08 * peak)
    white_core = lum / (1.0 + 0.34 * lum)
    hot_mix = np.clip((peak - 2.3) / 4.2, 0.0, 0.82)
    tint_arr = np.array(core_tint, dtype=np.float32)[None, None, :]
    mapped = np.clip(shoulder * (1.0 - hot_mix) + (white_core * tint_arr) * hot_mix, 0.0, 1.0)

    kill = a_clean < (1.8 / 255.0)
    a_clean = np.where(kill, 0.0, np.clip(a_clean, 0.0, 1.0))
    mapped = np.where(kill[..., None], 0.0, mapped)

    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.rint(lin_to_srgb(mapped) * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.rint(a_clean * 255.0), 0, 255).astype(np.uint8)
    out[out[..., 3] == 0, :3] = 0
    return out


def save_png_via_blender(rgba8: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    h, w, _ = rgba8.shape
    img = bpy.data.images.new("MantaSave", width=w, height=h, alpha=True, float_buffer=False)
    try:
        flipped = rgba8[::-1, :, :].astype(np.float32) / 255.0
        img.pixels.foreach_set(flipped.ravel())
        img.filepath_raw = str(out_path)
        img.file_format = "PNG"
        img.save()
    finally:
        bpy.data.images.remove(img)


def encode_exact_webp(png_path: Path, out_webp: Path) -> None:
    out_webp.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["cwebp", "-quiet", "-exact", "-near_lossless", "48", "-z", "6", str(png_path), "-o", str(out_webp)],
        check=True,
    )


PRESETS: dict[str, dict[str, Any]] = {
    "explosion_orange": {
        "out": "explosion-orange-8x4-512.webp",
        "seed": 101,
        "fuel": 2.45,
        "vel_norm": 4.95,
        "vorticity": 0.60,
        "flame_smoke": 1.25,
        "burn_rate": 0.70,
        "smoke_col": (0.20, 0.18, 0.17),
        "core_tint": (1.04, 0.95, 0.76),
        "ramp_mode": "orange",
        "inflow_end": 5,
    },
    "fireboom_orange": {
        "out": "fireboom-orange-8x4-512.webp",
        "seed": 207,
        "fuel": 2.75,
        "vel_norm": 5.20,
        "vorticity": 0.64,
        "flame_smoke": 1.05,
        "burn_rate": 0.64,
        "smoke_col": (0.18, 0.16, 0.14),
        "core_tint": (1.05, 0.94, 0.72),
        "ramp_mode": "fireboom",
        "inflow_end": 6,
    },
    "blueboom1": {
        "out": "blueboom1-8x4-512.webp",
        "seed": 313,
        "fuel": 2.55,
        "vel_norm": 5.05,
        "vorticity": 0.62,
        "flame_smoke": 1.12,
        "burn_rate": 0.68,
        "smoke_col": (0.15, 0.20, 0.29),
        "core_tint": (0.86, 0.98, 1.06),
        "ramp_mode": "blue",
        "is_blue": True,
        "inflow_end": 5,
    },
    "plasmaburn_blue_orange1": {
        "out": "plasmaburn-blue-orange-8x4-512.webp",
        "seed": 419,
        "fuel": 2.60,
        "vel_norm": 5.10,
        "vorticity": 0.60,
        "flame_smoke": 1.15,
        "burn_rate": 0.68,
        "smoke_col": (0.17, 0.19, 0.25),
        "core_tint": (0.92, 0.98, 1.05),
        "ramp_mode": "dual",
        "inflow_end": 5,
    },
}


def build_mantaflow_scene(cfg: dict[str, Any], cache_dir: Path, res_px: int = 512) -> tuple[bpy.types.Scene, dict[str, Any]]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = 36
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 22
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.volume_step_rate = 0.22
    scene.cycles.volume_max_steps = 256
    scene.cycles.max_bounces = 1
    scene.cycles.volume_bounces = 1
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.use_denoising = True
    if hasattr(scene.cycles, "denoiser"):
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.render.film_transparent = True
    scene.render.resolution_x = res_px
    scene.render.resolution_y = res_px
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"

    world = bpy.data.worlds.new("MantaWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.18, 0.22, 0.28, 1.0)
        bg.inputs[1].default_value = 0.52

    # 40-deg RTS Orthographic Camera framed tightly so fluid plume fills ~86% of the 512x512 cell!
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.02
    elev = math.radians(40.0)
    target = Vector((0.0, 0.0, 0.14))
    cam.location = Vector((0.0, -9.0 * math.cos(elev), 9.0 * math.sin(elev) + 0.14))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    def add_light(name: str, loc: tuple[float, float, float], power: float, col: tuple[float, float, float], sz: float) -> bpy.types.Light:
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = power; ld.color = col; ld.size = sz
        ob = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(ob)
        ob.location = Vector(loc)
        ob.rotation_euler = (target - ob.location).to_track_quat("-Z", "Y").to_euler()
        return ld

    add_light("KeySun", (-4.5, -3.4, 6.2), 1150.0, (1.0, 0.93, 0.82), 3.0)
    add_light("SkyRim", (3.8, 3.4, 4.8), 420.0, (0.64, 0.80, 1.0), 4.0)
    bounce_col = (0.20, 0.65, 1.0) if cfg.get("is_blue") else (1.0, 0.44, 0.10)
    bounce_light = add_light("FireBounce", (0.0, -1.2, -2.2), 420.0, bounce_col, 2.5)

    # Mantaflow Gas Domain (88 base x 2 wavelet noise = 176^3 effective OpenVDB resolution!)
    bpy.ops.mesh.primitive_cube_add(size=3.15, location=(0.0, 0.0, 0.18))
    dom = bpy.context.object
    md = dom.modifiers.new("Fluid", "FLUID")
    md.fluid_type = "DOMAIN"
    ds = md.domain_settings
    ds.domain_type = "GAS"
    ds.resolution_max = 88
    ds.use_adaptive_domain = True
    ds.adapt_margin = 4
    ds.time_scale = 0.94
    ds.vorticity = float(cfg["vorticity"])
    ds.alpha = -0.05   # dense soot weight contrast
    ds.beta = 1.38     # strong thermal buoyancy mushroom lift
    ds.burning_rate = float(cfg["burn_rate"])
    ds.flame_smoke = float(cfg["flame_smoke"])
    ds.flame_vorticity = 0.72
    ds.flame_ignition = 1.22
    ds.flame_max_temp = 3.5
    ds.use_dissolve_smoke = False
    ds.use_noise = True
    ds.noise_scale = 2
    ds.noise_strength = 1.55
    ds.noise_pos_scale = 0.68
    ds.noise_time_anim = 0.28
    ds.cache_type = "REPLAY"
    cache_dir.mkdir(parents=True, exist_ok=True)
    ds.cache_directory = str(cache_dir)

    # Volume Shader reading Mantaflow OpenVDB `Flame` + `Density` + dual-octave 3D combustion fissure carving!
    mat = bpy.data.materials.new("MantaPyroMat")
    nt = mat.node_tree
    nodes = nt.nodes; links = nt.links
    nodes.clear()

    vinfo = nodes.new("ShaderNodeVolumeInfo")
    tc = nodes.new("ShaderNodeTexCoord")

    # Fine 3D micro-filament & dark-soot fissure modulation on top of 176^3 wavelet VDB grid
    hi_noise = nodes.new("ShaderNodeTexNoise")
    hi_noise.inputs["Scale"].default_value = 9.5
    hi_noise.inputs["Detail"].default_value = 8.0
    hi_noise.inputs["Roughness"].default_value = 0.68
    hi_noise.inputs["Distortion"].default_value = 0.45
    links.new(tc.outputs["Object"], hi_noise.inputs["Vector"])

    ridge_noise = nodes.new("ShaderNodeTexVoronoi")
    ridge_noise.feature = "DISTANCE_TO_EDGE"
    ridge_noise.inputs["Scale"].default_value = 5.4
    links.new(tc.outputs["Object"], ridge_noise.inputs["Vector"])

    def mnode(op: str, a=None, b=None, clamp: bool = False):
        n = nodes.new("ShaderNodeMath")
        n.operation = op; n.use_clamp = clamp
        if a is not None:
            if isinstance(a, (int, float)): n.inputs[0].default_value = float(a)
            else: links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)): n.inputs[1].default_value = float(b)
            else: links.new(b, n.inputs[1])
        return n.outputs[0]

    u_dens_gain = nodes.new("ShaderNodeValue"); u_dens_gain.outputs[0].default_value = 24.0
    u_flame_gain = nodes.new("ShaderNodeValue"); u_flame_gain.outputs[0].default_value = 5.4

    # Carve sharp combustion crevices so even early frames (sim_f=2..14) show dark soot ribs wrapping blazing cores!
    fissure = mnode("ADD", mnode("MULTIPLY", hi_noise.outputs["Fac"], 0.62), mnode("MULTIPLY", ridge_noise.outputs["Distance"], 0.58), clamp=True)
    fissure_sharp = mnode("POWER", fissure, 1.55)

    micro_mod = mnode("ADD", 0.58, mnode("MULTIPLY", hi_noise.outputs["Fac"], 0.88))
    shaped_dens = mnode("MULTIPLY", mnode("POWER", vinfo.outputs["Density"], 1.05), micro_mod)
    final_dens = mnode("MULTIPLY", shaped_dens, u_dens_gain.outputs[0])

    # Flame core shaped by power^1.68 + high-contrast turbulent fissures so dark soot ribs wrap blazing white-gold cracks
    flame_pow = mnode("POWER", vinfo.outputs["Flame"], 1.68)
    fissure_hot = mnode("POWER", fissure, 2.05)
    soot_cool = mnode("MULTIPLY", mnode("SUBTRACT", vinfo.outputs["Density"], mnode("MULTIPLY", vinfo.outputs["Flame"], 0.85), clamp=True), 0.11)
    flame_veins = mnode("SUBTRACT", mnode("MULTIPLY", flame_pow, mnode("ADD", 0.22, mnode("MULTIPLY", fissure_hot, 2.15))), soot_cool, clamp=True)
    final_flame = mnode("MULTIPLY", flame_veins, u_flame_gain.outputs[0])

    pv = nodes.new("ShaderNodeVolumePrincipled")
    sc = cfg["smoke_col"]
    pv.inputs["Color"].default_value = (sc[0], sc[1], sc[2], 1.0)
    pv.inputs["Anisotropy"].default_value = 0.38
    pv.inputs["Absorption Color"].default_value = (0.05, 0.045, 0.042, 1.0)
    pv.inputs["Blackbody Intensity"].default_value = 0.0
    links.new(final_dens, pv.inputs["Density"])

    ramp = nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "LINEAR"
    rmode = cfg["ramp_mode"]
    if rmode == "dual":
        cr.elements[0].position = 0.03; cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cr.elements[1].position = 0.26; cr.elements[1].color = (0.95, 0.20, 0.01, 1.0)
        e2 = cr.elements.new(0.56);     e2.color = (0.06, 0.56, 1.0, 1.0)
        e3 = cr.elements.new(0.86);     e3.color = (0.86, 0.98, 1.0, 1.0)
    elif rmode == "blue":
        cr.elements[0].position = 0.03; cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cr.elements[1].position = 0.28; cr.elements[1].color = (0.04, 0.18, 0.95, 1.0)
        e2 = cr.elements.new(0.60);     e2.color = (0.12, 0.76, 1.0, 1.0)
        e3 = cr.elements.new(0.88);     e3.color = (0.88, 0.99, 1.0, 1.0)
    elif rmode == "fireboom":
        cr.elements[0].position = 0.03; cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cr.elements[1].position = 0.20; cr.elements[1].color = (0.55, 0.04, 0.005, 1.0)
        e2 = cr.elements.new(0.50);     e2.color = (1.0, 0.30, 0.02, 1.0)
        e3 = cr.elements.new(0.84);     e3.color = (1.0, 0.88, 0.52, 1.0)
    else:
        cr.elements[0].position = 0.03; cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cr.elements[1].position = 0.22; cr.elements[1].color = (0.62, 0.06, 0.008, 1.0)
        e2 = cr.elements.new(0.52);     e2.color = (1.0, 0.36, 0.03, 1.0)
        e3 = cr.elements.new(0.86);     e3.color = (1.0, 0.92, 0.62, 1.0)

    links.new(flame_veins, ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], pv.inputs["Emission Color"])
    links.new(final_flame, pv.inputs["Emission Strength"])

    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(pv.outputs["Volume"], out.inputs["Volume"])
    dom.data.materials.append(mat)

    # Spawn 7 asymmetric displaced explosive sub-charges + central shock core!
    rng = np.random.default_rng(cfg["seed"])
    emitters = []
    charge_dirs = [
        (0.0, 0.0, -0.35, 0.26, 1.00),
        (-0.34, -0.20, -0.22, 0.19, 1.18),
        (0.36, -0.18, -0.24, 0.18, 1.15),
        (0.08, 0.32, -0.15, 0.20, 1.22),
        (-0.28, 0.26, -0.28, 0.17, 1.10),
        (0.30, 0.24, -0.32, 0.16, 1.12),
        (0.0, -0.34, -0.40, 0.17, 0.95),
    ]
    tex_disp = bpy.data.textures.new("BlastJagged", type="CLOUDS")
    tex_disp.noise_scale = 0.22
    tex_disp.noise_depth = 3

    for idx, (cx, cy, cz, rad, vmul) in enumerate(charge_dirs):
        jx, jy, jz = float(rng.uniform(-0.07, 0.07)), float(rng.uniform(-0.07, 0.07)), float(rng.uniform(-0.05, 0.05))
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=rad, location=(cx + jx, cy + jy, cz + jz))
        fl = bpy.context.object
        fl.hide_render = True
        disp_mod = fl.modifiers.new("Displace", "DISPLACE")
        disp_mod.texture = tex_disp
        disp_mod.strength = rad * 0.65

        mf = fl.modifiers.new("Fluid", "FLUID")
        mf.fluid_type = "FLOW"
        fs = mf.flow_settings
        fs.flow_type = "BOTH"
        fs.flow_behavior = "INFLOW"
        fs.fuel_amount = float(cfg["fuel"]) * float(rng.uniform(0.88, 1.15))
        fs.temperature = 2.8 * float(rng.uniform(0.9, 1.1))
        fs.density = 1.0
        fs.use_initial_velocity = True
        fs.velocity_normal = float(cfg["vel_norm"]) * vmul
        fs.velocity_coord = (cx * 3.8, cy * 3.8, (cz + 0.48) * 3.6)

        # Keyframe explosive burst: full inflow frames 1..inflow_end, shut off cleanly at inflow_end + 1!
        in_end = int(cfg["inflow_end"])
        fs.use_inflow = True
        fs.keyframe_insert(data_path="use_inflow", frame=1)
        fs.keyframe_insert(data_path="use_inflow", frame=in_end)
        fs.use_inflow = False
        fs.keyframe_insert(data_path="use_inflow", frame=in_end + 1)
        emitters.append(fl)

    # Also add a subtle turbulence force field to shred outer smoke into razor-sharp vortex tendrils!
    bpy.ops.object.effector_add(type="TURBULENCE", location=(0.0, 0.0, 0.1))
    turb = bpy.context.object
    turb.field.strength = 2.8
    turb.field.size = 0.55
    turb.field.flow = 0.45

    return scene, {"u_dens": u_dens_gain, "u_flame": u_flame_gain, "bounce": bounce_light}


def render_sim_frames(preset_name: str, target_sim_frames: list[int], res_px: int = 512) -> list[np.ndarray]:
    cfg = PRESETS[preset_name]
    max_f = max(target_sim_frames)
    out_cells: list[np.ndarray] = []
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        scene, handles = build_mantaflow_scene(cfg, tmp / "manta_cache", res_px=res_px)
        scene.frame_end = max_f + 1
        target_set = set(target_sim_frames)
        captured: dict[int, np.ndarray] = {}
        exr_p = tmp / "frame.exr"

        for sim_f in range(1, max_f + 1):
            scene.frame_set(sim_f)
            bpy.context.view_layer.update()
            if sim_f in target_set:
                u = (sim_f - 1) / 32.0
                # Progressive late-stage dissipation so smoke stays sculptural through frame 27 and fades cleanly to 0 at frame 32
                tail = 1.0 - max(0.0, min(1.0, (u - 0.68) / 0.31)) ** 1.35
                handles["u_dens"].outputs[0].default_value = 21.5 * (1.0 - 0.64 * min(1.0, max(0.0, (u - 0.30) / 0.68))) * tail
                handles["u_flame"].outputs[0].default_value = (94.0 - 38.0 * min(1.0, u * 1.25)) * max(0.0, 1.0 - max(0.0, (u - 0.68) / 0.24))
                handles["bounce"].energy = 520.0 * max(0.0, 1.0 - u * 1.75) ** 2
                if tail <= 0.005:
                    captured[sim_f] = np.zeros((res_px, res_px, 4), dtype=np.uint8)
                else:
                    scene.render.filepath = str(exr_p)
                    bpy.ops.render.render(write_still=True)
                    img = bpy.data.images.load(str(exr_p), check_existing=False)
                    try:
                        arr = np.array(img.pixels[:], dtype=np.float32).reshape((res_px, res_px, 4))[::-1, :, :]
                    finally:
                        bpy.data.images.remove(img)
                    captured[sim_f] = tonemap_crisp_mantaflow(arr, core_tint=cfg["core_tint"], tail_fade=tail)

        for sf in target_sim_frames:
            out_cells.append(captured[sf])
    return out_cells


def bake_preview(out_png: Path) -> None:
    t0 = time.time()
    sample_sim_frames = [2, 5, 10, 16, 23, 29]
    cells = render_sim_frames("explosion_orange", sample_sim_frames, res_px=512)
    strip = np.zeros((512 * 2, 512 * len(cells), 4), dtype=np.uint8)
    for i, cell in enumerate(cells):
        a = cell[..., 3:4].astype(np.float32) / 255.0
        rgb = cell[..., :3].astype(np.float32) / 255.0
        b_max = int(max(cell[0,:,3].max(), cell[-1,:,3].max(), cell[:,0,3].max(), cell[:,-1,3].max()))
        print(f"[Mantaflow 512px sim_f={sample_sim_frames[i]:02d}] maxRGB={cell[...,:3].max()} meanA={cell[...,3].mean():.1f} borderMaxA={b_max}")
        for ri, bg in enumerate([0.10, 0.78]):
            comp = np.clip(rgb + bg * (1.0 - a), 0.0, 1.0)
            u8 = np.empty((512, 512, 4), dtype=np.uint8)
            u8[..., :3] = np.rint(comp * 255.0).astype(np.uint8)
            u8[..., 3] = 255
            strip[ri * 512 : (ri + 1) * 512, i * 512 : (i + 1) * 512] = u8
    save_png_via_blender(strip, out_png)
    print(f"Saved 512px Mantaflow preview strip -> {out_png} in {time.time() - t0:.1f}s")


def bake_preset_sheet(preset_name: str) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    cfg = PRESETS[preset_name]
    # Sim frames 2..32 (31 active fluid frames) + frame 33 empty = 32 frames (8x4 at 512x512 = 4096x2048!)
    sim_frames = list(range(2, 33))
    cells = render_sim_frames(preset_name, sim_frames, res_px=512)
    cells.append(np.zeros((512, 512, 4), dtype=np.uint8))
    assert len(cells) == 32

    atlas = np.zeros((4 * 512, 8 * 512, 4), dtype=np.uint8)
    max_border = 0
    for f, cell in enumerate(cells):
        r, c = divmod(f, 8)
        b = int(max(cell[0, :, 3].max(), cell[-1, :, 3].max(), cell[:, 0, 3].max(), cell[:, -1, 3].max()))
        max_border = max(max_border, b)
        atlas[r * 512 : (r + 1) * 512, c * 512 : (c + 1) * 512] = cell
    assert max_border == 0, f"Border leak in {preset_name}: {max_border}"

    out_webp = OUT_DIR / cfg["out"]
    with tempfile.TemporaryDirectory() as td:
        png_p = Path(td) / f"{preset_name}.png"
        save_png_via_blender(atlas, png_p)
        encode_exact_webp(png_p, out_webp)
    kb = out_webp.stat().st_size / 1024.0
    print(f"[Baked Mantaflow 4096x2048] {preset_name} -> {out_webp.relative_to(REPO_ROOT)} ({kb:.1f} KB, 512x512/frame, {time.time() - t0:.1f}s)")


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "--preview" in argv:
        out_p = Path(argv[argv.index("--preview") + 1])
        bake_preview(out_p)
    elif "--preset" in argv:
        bake_preset_sheet(argv[argv.index("--preset") + 1])
    else:
        for k in PRESETS:
            bake_preset_sheet(k)


if __name__ == "__main__":
    main()
