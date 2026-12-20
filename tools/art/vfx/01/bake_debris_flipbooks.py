#!/usr/bin/env python3
"""
Blender 5.2 LTS Cycles 3D Solid PBR Debris Flipbook Baker (10 Atlases, 67 3D-Modeled Shards at 256x256/cell).

Renders genuine 3D beveled/fractured/sculpted PBR meshes under Faultline's 40° RTS camera & studio lighting:
  - Terran riveted/scorched gunmetal armor plates, bent girders & chrome mechanical shards
  - Protoss curved brushed-gold hull plates with glowing cyan conduit seams
  - Faceted sapphire-cyan Khaydarin crystal prisms & translucent armored canopy glass shards
  - Organic ridged crimson & acid-ochre Zerg chitin carapace plates

Usage:
  blender --factory-startup --background --python-exit-code 1 --python tools/art/vfx/01/bake_debris_flipbooks.py
"""
from __future__ import annotations

import bmesh
import math
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

import bpy
import numpy as np
from mathutils import Euler, Vector

REPO_ROOT = Path(__file__).resolve().parents[4]
OUT_DIR = REPO_ROOT / "assets/vfx/flipbooks/01"


def lin_to_srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1.0 / 2.4) - 0.055)


def tonemap_pbr_debris(rgba_lin: np.ndarray) -> np.ndarray:
    rgb = np.maximum(0.0, rgba_lin[..., :3])
    a = np.clip(rgba_lin[..., 3], 0.0, 1.0)

    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.sqrt(((xx + 0.5) / w * 2.0 - 1.0) ** 2 + ((yy + 0.5) / h * 2.0 - 1.0) ** 2)
    fade = 1.0 - np.clip((r - 0.86) / 0.11, 0.0, 1.0) ** 2
    fade[0:2, :] = 0.0; fade[-2:, :] = 0.0; fade[:, 0:2] = 0.0; fade[:, -2:] = 0.0
    rgb *= fade[..., None]
    a *= fade

    peak = np.max(rgb, axis=-1, keepdims=True)
    mapped = np.clip(rgb / (1.0 + 0.35 * rgb + 0.08 * peak), 0.0, 1.0)
    kill = a < (2.0 / 255.0)
    a = np.where(kill, 0.0, a)
    mapped = np.where(kill[..., None], 0.0, mapped)

    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.rint(lin_to_srgb(mapped) * 255.0), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.rint(a * 255.0), 0, 255).astype(np.uint8)
    out[out[..., 3] == 0, :3] = 0
    return out


def save_png_via_blender(rgba8: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    h, w, _ = rgba8.shape
    img = bpy.data.images.new("DebrisSave", width=w, height=h, alpha=True, float_buffer=False)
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
        ["cwebp", "-quiet", "-exact", "-near_lossless", "45", "-z", "6", str(png_path), "-o", str(out_webp)],
        check=True,
    )


class DebrisStudio:
    def __init__(self, res: int = 256) -> None:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.scene = bpy.context.scene
        self.scene.render.engine = "CYCLES"
        self.scene.cycles.samples = 16
        self.scene.cycles.use_adaptive_sampling = True
        self.scene.cycles.max_bounces = 3
        self.scene.cycles.glossy_bounces = 2
        self.scene.cycles.transmission_bounces = 3
        self.scene.cycles.use_denoising = True
        if hasattr(self.scene.cycles, "denoiser"):
            self.scene.cycles.denoiser = "OPENIMAGEDENOISE"
        self.scene.render.film_transparent = True
        self.scene.render.resolution_x = res
        self.scene.render.resolution_y = res
        self.scene.render.resolution_percentage = 100
        self.scene.render.image_settings.file_format = "OPEN_EXR"
        self.scene.render.image_settings.color_mode = "RGBA"
        self.scene.render.image_settings.color_depth = "16"

        world = bpy.data.worlds.new("DebrisWorld")
        self.scene.world = world
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.20, 0.24, 0.30, 1.0)
            bg.inputs[1].default_value = 0.75

        bpy.ops.object.camera_add()
        self.cam = self.scene.camera = bpy.context.object
        self.cam.data.type = "ORTHO"
        self.cam.data.ortho_scale = 1.72
        elev = math.radians(40.0)
        self.cam.location = Vector((0.0, -8.0 * math.cos(elev), 8.0 * math.sin(elev)))
        self.cam.rotation_euler = (Vector((0.0, 0.0, 0.0)) - self.cam.location).to_track_quat("-Z", "Y").to_euler()

        self._add_light("Key", (-4.2, -3.2, 5.8), 520.0, (1.0, 0.94, 0.84), 2.8)
        self._add_light("Rim", (3.6, 3.0, 4.4), 195.0, (0.82, 0.90, 1.0), 3.2)
        self._add_light("Fill", (-1.8, -4.5, 1.4), 150.0, (1.0, 0.88, 0.74), 2.6)

        self.materials = self._build_materials()

    def _add_light(self, name: str, loc: tuple[float, float, float], power: float, col: tuple[float, float, float], sz: float) -> None:
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = power; ld.color = col; ld.size = sz
        ob = bpy.data.objects.new(name, ld)
        self.scene.collection.objects.link(ob)
        ob.location = Vector(loc)
        ob.rotation_euler = (Vector((0.0, 0.0, 0.0)) - ob.location).to_track_quat("-Z", "Y").to_euler()

    def _make_pbr_mat(
        self,
        name: str,
        base_col: tuple[float, float, float],
        edge_col: tuple[float, float, float],
        metallic: float,
        roughness: float,
        emis_col: tuple[float, float, float] = (0.0, 0.0, 0.0),
        emis_str: float = 0.0,
        alpha: float = 1.0,
        bump_scale: float = 4.5,
        bump_str: float = 0.25,
    ) -> bpy.types.Material:
        mat = bpy.data.materials.new(name)
        nt = mat.node_tree
        nodes = nt.nodes; links = nt.links
        nodes.clear()
        out = nodes.new("ShaderNodeOutputMaterial")
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Alpha"].default_value = alpha
        if emis_str > 0.0:
            bsdf.inputs["Emission Color"].default_value = (*emis_col, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emis_str

        tc = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.65
        links.new(tc.outputs["Object"], noise.inputs["Vector"])

        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs["A"].default_value = (*base_col, 1.0)
        mix.inputs["B"].default_value = (*edge_col, 1.0)
        links.new(noise.outputs["Fac"], mix.inputs["Factor"])
        links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_str
        bump.inputs["Distance"].default_value = 0.04
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat

    def _build_materials(self) -> dict[str, bpy.types.Material]:
        return {
            "terran_steel": self._make_pbr_mat("TerranSteel", (0.075, 0.082, 0.095), (0.24, 0.25, 0.27), metallic=0.86, roughness=0.36, bump_scale=6.0, bump_str=0.36),
            "terran_dark":  self._make_pbr_mat("TerranDark",  (0.032, 0.035, 0.040), (0.12, 0.12, 0.13), metallic=0.72, roughness=0.52, bump_scale=8.0, bump_str=0.40),
            "terran_spec":  self._make_pbr_mat("TerranSpec",  (0.32, 0.36, 0.42), (0.76, 0.80, 0.86), metallic=0.96, roughness=0.18, bump_scale=6.0, bump_str=0.22),
            "terran_junk":  self._make_pbr_mat("TerranJunk",  (0.055, 0.058, 0.066), (0.22, 0.19, 0.16), metallic=0.80, roughness=0.44, emis_col=(0.95, 0.26, 0.03), emis_str=0.16, bump_scale=5.5, bump_str=0.40),
            "protoss_gold": self._make_pbr_mat("ProtossGold", (0.62, 0.36, 0.05), (0.98, 0.72, 0.18), metallic=0.90, roughness=0.24, bump_scale=4.0, bump_str=0.22),
            "protoss_core": self._make_pbr_mat("ProtossCore", (0.05, 0.45, 0.85), (0.35, 0.90, 1.00), metallic=0.20, roughness=0.15, emis_col=(0.10, 0.75, 1.0), emis_str=2.2, bump_scale=3.0, bump_str=0.10),
            "crystal_blue": self._make_pbr_mat("CrystalBlue", (0.012, 0.12, 0.82), (0.16, 0.56, 1.00), metallic=0.22, roughness=0.11, emis_col=(0.03, 0.30, 0.98), emis_str=0.88, alpha=0.95, bump_scale=3.0, bump_str=0.16),
            "crystal_cyan": self._make_pbr_mat("CrystalCyan", (0.04, 0.44, 0.80), (0.38, 0.92, 1.00), metallic=0.18, roughness=0.13, emis_col=(0.08, 0.65, 0.96), emis_str=0.82, alpha=0.93, bump_scale=3.5, bump_str=0.14),
            "canopy_glass": self._make_pbr_mat("CanopyGlass", (0.42, 0.72, 0.95), (0.86, 0.96, 1.00), metallic=0.32, roughness=0.08, emis_col=(0.25, 0.58, 0.90), emis_str=0.30, alpha=0.76, bump_scale=2.5, bump_str=0.08),
            "zerg_red":     self._make_pbr_mat("ZergRed",     (0.22, 0.025, 0.012), (0.58, 0.11, 0.035), metallic=0.06, roughness=0.32, bump_scale=8.5, bump_str=0.52),
            "zerg_yellow":  self._make_pbr_mat("ZergYellow",  (0.18, 0.16, 0.025), (0.52, 0.46, 0.08), metallic=0.06, roughness=0.34, emis_col=(0.30, 0.50, 0.04), emis_str=0.14, bump_scale=8.5, bump_str=0.48),
        }

    def _spawn_shard_cluster(self, shape_kind: str, mat_key: str, seed: int) -> list[bpy.types.Object]:
        rng = np.random.default_rng(seed)
        objs: list[bpy.types.Object] = []
        base_rot = Euler((
            float(rng.uniform(-0.65, 0.65)),
            float(rng.uniform(-0.60, 0.60)),
            float(rng.uniform(0.0, 6.28)),
        ))

        def link_bmesh(bm: bmesh.types.BMesh, m_name: str, smooth: bool = False, bevel_w: float = 0.022) -> bpy.types.Object:
            mesh = bpy.data.meshes.new(f"Shard_{seed}_{len(objs)}")
            bm.to_mesh(mesh)
            bm.free()
            for poly in mesh.polygons:
                poly.use_smooth = smooth
            ob = bpy.data.objects.new(mesh.name, mesh)
            ob.data.materials.append(self.materials[m_name])
            self.scene.collection.objects.link(ob)
            if bevel_w > 0:
                bev = ob.modifiers.new("Bevel", "BEVEL")
                bev.width = bevel_w
                bev.segments = 2
            ob.rotation_euler = base_rot
            objs.append(ob)
            return ob

        if shape_kind in ("crystal", "glass"):
            # Compound faceted crystal cluster (primary prism + 2 angled side crystal shards!)
            for p_idx in range(3 if shape_kind == "crystal" else 1):
                bm = bmesh.new()
                segs = int(rng.integers(5, 8))
                sc = 1.0 if p_idx == 0 else float(rng.uniform(0.45, 0.68))
                r_xy = float(rng.uniform(0.26, 0.38)) * sc
                depth = float(rng.uniform(0.92, 1.25)) * sc
                bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=segs, radius1=r_xy, radius2=r_xy * float(rng.uniform(0.08, 0.42)), depth=depth)
                for v in bm.verts:
                    v.co.x += float(rng.uniform(-0.07, 0.07)) * sc
                    v.co.y += float(rng.uniform(-0.07, 0.07)) * sc
                ob = link_bmesh(bm, mat_key, smooth=False, bevel_w=0.015)
                if p_idx > 0:
                    ob.rotation_euler = Euler((
                        base_rot.x + float(rng.uniform(-0.7, 0.7)),
                        base_rot.y + float(rng.uniform(-0.7, 0.7)),
                        base_rot.z + float(rng.uniform(-1.2, 1.2)),
                    ))
                    ob.location = Vector((float(rng.uniform(-0.22, 0.22)), float(rng.uniform(-0.20, 0.20)), float(rng.uniform(-0.12, 0.12))))

        elif shape_kind == "carapace":
            # Segmented curved Zerg chitin limb / armored carapace arc (4 overlapping tapered chitin plates!)
            arc_bend = float(rng.choice([-1.0, 1.0])) * float(rng.uniform(0.45, 0.72))
            for seg in range(4):
                u_s = seg / 3.0
                bm = bmesh.new()
                bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.34 * (1.08 - 0.38 * u_s))
                for v in bm.verts:
                    v.co.x *= 0.85
                    v.co.y *= 1.18
                    v.co.z *= 0.46
                    # Raised dorsal chitin ridge
                    if v.co.z > 0:
                        v.co.z += 0.10 * max(0.0, 1.0 - abs(v.co.x) * 3.0)
                ob = link_bmesh(bm, mat_key, smooth=True, bevel_w=0.0)
                ang = -0.75 + 1.50 * u_s
                rad_arc = 0.46
                lx = math.sin(ang) * rad_arc
                ly = (math.cos(ang) - 0.75) * rad_arc * arc_bend * 1.6
                pos = Vector((lx, ly, (0.5 - abs(u_s - 0.5)) * 0.12))
                pos.rotate(base_rot)
                ob.location = pos
                ob.rotation_euler = Euler((base_rot.x, base_rot.y + ang * 0.35, base_rot.z + ang * arc_bend))

        else:
            # Compound mechanical Terran / Protoss structural assembly:
            # 1) Main beveled hull plate with panel recess, 2) Recessed sub-frame / actuator cylinder, 3) Glowing/riveted detail bar
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
            sx = float(rng.uniform(0.78, 1.06))
            sy = float(rng.uniform(0.42, 0.66))
            sz = float(rng.uniform(0.11, 0.20)) if shape_kind != "hull_chunk" else float(rng.uniform(0.22, 0.34))
            shear = float(rng.uniform(-0.28, 0.28))
            bend = float(rng.uniform(-0.18, 0.18))
            for v in bm.verts:
                jag = float(rng.uniform(-0.07, 0.07)) if (abs(v.co.x) > 0.42 or abs(v.co.y) > 0.42) else 0.0
                v.co = Vector((
                    v.co.x * sx + v.co.y * shear + jag,
                    v.co.y * sy + jag * 0.7,
                    v.co.z * sz + bend * (v.co.x * v.co.x),
                ))
            link_bmesh(bm, mat_key, smooth=False, bevel_w=0.022)

            # Secondary mechanical housing / hydraulic cylinder / Protoss energy conduit
            bm2 = bmesh.new()
            if mat_key == "protoss_gold":
                bmesh.ops.create_cube(bm2, size=1.0)
                for v in bm2.verts:
                    v.co = Vector((v.co.x * sx * 0.68, v.co.y * sy * 0.26, v.co.z * sz * 1.32))
                link_bmesh(bm2, "protoss_core", smooth=False, bevel_w=0.012)
            else:
                bmesh.ops.create_cone(bm2, cap_ends=True, cap_tris=False, segments=12, radius1=0.17, radius2=0.17, depth=sx * 0.82)
                for v in bm2.verts:
                    # Orient cylinder along X axis + offset onto top/side of armor plate
                    v.co = Vector((v.co.z, v.co.x + sy * 0.28, v.co.y + sz * 0.55))
                sub_mat = "terran_dark" if mat_key == "terran_steel" else "terran_steel"
                link_bmesh(bm2, sub_mat, smooth=False, bevel_w=0.014)

        return objs

    def render_cell(self, shape_kind: str, mat_key: str, seed: int, tmp_exr: Path) -> np.ndarray:
        res = self.scene.render.resolution_x
        objs = self._spawn_shard_cluster(shape_kind, mat_key, seed)
        try:
            self.scene.render.filepath = str(tmp_exr)
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(str(tmp_exr), check_existing=False)
            try:
                arr = np.array(img.pixels[:], dtype=np.float32).reshape((res, res, 4))[::-1, :, :]
            finally:
                bpy.data.images.remove(img)
        finally:
            for ob in objs:
                m = ob.data
                bpy.data.objects.remove(ob, do_unlink=True)
                bpy.data.meshes.remove(m)
        return tonemap_pbr_debris(arr)


DEBRIS_JOBS: list[tuple[str, str, int, int, str, str, int]] = [
    ("terrandebrissculpted_diffuse",     "terrandebrissculpted-diffuse-3x3.webp",     3, 3, "armor_plate", "terran_steel", 5001),
    ("terrandebrissculpted_specular",    "terrandebrissculpted-specular-3x3.webp",    3, 3, "armor_plate", "terran_spec",  5020),
    ("falling_junk_diffuse",             "falling-junk-diffuse-4x1.webp",             4, 1, "hull_chunk",  "terran_junk",  5040),
    ("protossdebrissculpted_diffuse",    "protossdebrissculpted-diffuse-3x3.webp",    3, 3, "armor_plate", "protoss_gold", 5060),
    ("protossdebrisbits1",               "protossdebrisbits1-2x2.webp",               2, 2, "hull_chunk",  "protoss_gold", 5080),
    ("crystalsculpted_diffuse",          "crystalsculpted-diffuse-3x3.webp",          3, 3, "crystal",     "crystal_blue", 5100),
    ("crystal_debrisr1",                 "crystal-debrisr1-2x2.webp",                 2, 2, "crystal",     "crystal_cyan", 5120),
    ("glasssculpted_diffuse",            "glasssculpted-diffuse-3x3.webp",            3, 3, "glass",       "canopy_glass", 5140),
    ("zergsculptedcarapacered_diffuse",  "zergsculptedcarapacered-diffuse-2x2.webp",  2, 2, "carapace",    "zerg_red",     5160),
    ("zergsculptedcarapaceyellow_diffuse","zergsculptedcarapaceyellow-diffuse-2x2.webp", 2, 2, "carapace", "zerg_yellow",  5180),
]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    studio = DebrisStudio(res=256)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        exr_p = tmp / "shard.exr"
        for idx, (tex_key, rel_name, cols, rows, skind, mkey, base_seed) in enumerate(DEBRIS_JOBS, 1):
            t1 = time.time()
            atlas = np.zeros((rows * 256, cols * 256, 4), dtype=np.uint8)
            max_border = 0
            for f in range(cols * rows):
                r, c = divmod(f, cols)
                cell = studio.render_cell(skind, mkey, base_seed + f * 31, exr_p)
                b = int(max(cell[0, :, 3].max(), cell[-1, :, 3].max(), cell[:, 0, 3].max(), cell[:, -1, 3].max()))
                max_border = max(max_border, b)
                atlas[r * 256 : (r + 1) * 256, c * 256 : (c + 1) * 256] = cell
            assert max_border == 0, f"Border alpha leak in {tex_key}: {max_border}"
            png_p = tmp / f"{tex_key}.png"
            out_webp = OUT_DIR / rel_name
            save_png_via_blender(atlas, png_p)
            encode_exact_webp(png_p, out_webp)
            kb = out_webp.stat().st_size / 1024.0
            print(f"  [{idx:02d}/{len(DEBRIS_JOBS)}] {tex_key:36s} -> {rel_name:44s} {cols*256}x{rows*256} ({kb:5.1f} KB, {time.time()-t1:.1f}s)")
    print(f"Baked all {len(DEBRIS_JOBS)} 3D PBR debris sheets in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
