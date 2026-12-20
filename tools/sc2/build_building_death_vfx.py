#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Extract authentic per-building timed `.m3` `PAR_` particle timelines
(with forward-kinematics 3D bone positions at burst timestamps) and `ModelData.xml`
timed pre-explosion / main-explosion sound events for all 3-Race building deaths.
"""
from __future__ import annotations

import json
from pathlib import Path
import re
import sys
import tempfile
from typing import Any

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
REF_DIR = REPO_ROOT / "参考"

sys.path.insert(0, str(SCRIPT_DIR))
sys.path.insert(0, str(REF_DIR / "tools"))
sys.path.insert(0, str(REF_DIR / "tools/m3lib"))

import build_actor_vfx_packs as bvp  # type: ignore  # noqa: E402
import compile_sc2_gamedata as cg  # type: ignore  # noqa: E402
import m3  # type: ignore  # noqa: E402
import m3_to_glb  # type: ignore  # noqa: E402
import upgrade_pbr_materials as upg  # type: ignore  # noqa: E402


def _quat_to_mat3(q: list[float]) -> np.ndarray:
    x, y, z, w = q
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return np.array([
        [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz), 2.0 * (xz + wy)],
        [2.0 * (xy + wz), 1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
        [2.0 * (xz - wy), 2.0 * (yz + wx), 1.0 - 2.0 * (xx + yy)],
    ], dtype=np.float64)


def _eval_vec3_track(pairs: list[tuple[float, list[float]]], t_ms: float) -> np.ndarray:
    if len(pairs) == 1 or t_ms <= pairs[0][0]:
        return np.array(pairs[0][1], dtype=np.float64)
    if t_ms >= pairs[-1][0]:
        return np.array(pairs[-1][1], dtype=np.float64)
    for i in range(1, len(pairs)):
        t0, v0 = pairs[i - 1]
        t1, v1 = pairs[i]
        if t_ms <= t1 + 1e-3:
            u = 0.0 if t1 <= t0 + 1e-3 else (t_ms - t0) / (t1 - t0)
            return (1.0 - u) * np.array(v0) + u * np.array(v1)
    return np.array(pairs[-1][1], dtype=np.float64)


def _eval_quat_track(pairs: list[tuple[float, list[float]]], t_ms: float) -> list[float]:
    if len(pairs) == 1 or t_ms <= pairs[0][0]:
        return pairs[0][1]
    if t_ms >= pairs[-1][0]:
        return pairs[-1][1]
    for i in range(1, len(pairs)):
        t0, q0_l = pairs[i - 1]
        t1, q1_l = pairs[i]
        if t_ms <= t1 + 1e-3:
            u = 0.0 if t1 <= t0 + 1e-3 else (t_ms - t0) / (t1 - t0)
            q0 = np.array(q0_l, dtype=np.float64)
            q1 = np.array(q1_l, dtype=np.float64)
            if float(np.dot(q0, q1)) < 0.0:
                q1 = -q1
            q = (1.0 - u) * q0 + u * q1
            n = float(np.linalg.norm(q))
            return (q / n).tolist() if n > 1e-9 else [0.0, 0.0, 0.0, 1.0]
    return pairs[-1][1]


def parse_timed_building_death_m3(
    m3_file: Path,
    discovered_dds: dict[str, tuple[str, bool, int]],
    mask_registry: dict[str, list[tuple[str, int]]] | None = None,
) -> list[dict[str, Any]]:
    model = m3.loadModel(str(m3_file))
    mats = getattr(model, "standardMaterials", []) or []
    mrefs = getattr(model, "materialReferences", []) or []
    bones = getattr(model, "bones", []) or []
    seqs = getattr(model, "sequences", []) or []
    stgs = getattr(model, "sequenceTransformationGroups", []) or []
    stcs = getattr(model, "sequenceTransformationCollections", []) or []

    start_ms = float(seqs[0].animStartInMS) if seqs else 0.0
    end_ms = float(seqs[0].animEndInMS) if seqs else 4000.0
    amap: dict[int, tuple[int, list[int], list[Any]]] = {}
    if seqs and len(seqs) == len(stgs):
        for stc_idx in stgs[0].stcIndices:
            if 0 <= stc_idx < len(stcs):
                stc = stcs[stc_idx]
                kf_lists = [
                    stc.sdev, stc.sd2v, stc.sd3v, stc.sd4q, stc.sdcc, stc.sdr3,
                    stc.unknownRef8, stc.sds6, stc.sdu6, stc.unknownRef11,
                    stc.sdu3, stc.sdfg, stc.sdmb,
                ]
                for ai in range(len(stc.animIds)):
                    aid = int(stc.animIds[ai])
                    aref = int(stc.animRefs[ai])
                    atype, aindx = aref >> 16, aref & 0xFFFF
                    if atype < len(kf_lists) and aindx < len(kf_lists[atype]):
                        tr = kf_lists[atype][aindx]
                        if len(tr.frames) > 0 and len(tr.frames) == len(tr.keys):
                            amap[aid] = (atype, list(tr.frames), list(tr.keys))

    # Pre-decode bone TRS tracks in glTF Y-up space for animated emitter socket evaluation
    bone_loc_tracks: list[list[tuple[float, list[float]]]] = []
    bone_rot_tracks: list[list[tuple[float, list[float]]]] = []
    bone_scl_tracks: list[list[tuple[float, list[float]]]] = []
    for b in bones:
        lid = int(b.location.header.animId)
        rid = int(b.rotation.header.animId)
        sid = int(b.scale.header.animId)
        if lid in amap and amap[lid][0] == 2:
            bone_loc_tracks.append(sorted([(float(f), m3_to_glb.convert_vec3_m3_to_gltf(k)) for f, k in zip(amap[lid][1], amap[lid][2])]))
        else:
            bone_loc_tracks.append([(0.0, m3_to_glb.convert_vec3_m3_to_gltf(b.location.initValue))])
        if rid in amap and amap[rid][0] == 3:
            bone_rot_tracks.append(sorted([(float(f), m3_to_glb.convert_quat_m3_to_gltf(k)) for f, k in zip(amap[rid][1], amap[rid][2])]))
        else:
            bone_rot_tracks.append([(0.0, m3_to_glb.convert_quat_m3_to_gltf(b.rotation.initValue))])
        if sid in amap and amap[sid][0] == 2:
            bone_scl_tracks.append(sorted([(float(f), m3_to_glb.convert_scale_m3_to_gltf(k)) for f, k in zip(amap[sid][1], amap[sid][2])]))
        else:
            bone_scl_tracks.append([(0.0, m3_to_glb.convert_scale_m3_to_gltf(b.scale.initValue))])

    def bone_world_pos(bidx: int, t_ms: float) -> list[float]:
        if not (0 <= bidx < len(bones)):
            return [0.0, 0.5, 0.0]
        chain = []
        cur = bidx
        seen = set()
        while 0 <= cur < len(bones) and cur not in seen:
            seen.add(cur)
            chain.append(cur)
            cur = int(bones[cur].parent)
        chain.reverse()
        mat4 = np.eye(4, dtype=np.float64)
        for bi in chain:
            loc = _eval_vec3_track(bone_loc_tracks[bi], t_ms)
            rot = _quat_to_mat3(_eval_quat_track(bone_rot_tracks[bi], t_ms))
            scl = _eval_vec3_track(bone_scl_tracks[bi], t_ms)
            loc_m = np.eye(4, dtype=np.float64)
            loc_m[:3, :3] = rot * scl[None, :]
            loc_m[:3, 3] = loc
            mat4 = mat4 @ loc_m
        pos = mat4[:3, 3]
        return [round(float(pos[0]), 3), round(max(0.05, float(pos[1])), 3), round(float(pos[2]), 3)]

    def peak_scalar(ref: Any, default: float) -> float:
        iv = bvp.m3_scalar(ref, default)
        aid = int(getattr(getattr(ref, "header", None), "animId", -1))
        if aid in amap and amap[aid][0] == 5:
            vals = [float(k) for k in amap[aid][2]]
            return max([iv] + vals)
        return iv

    out_emitters: list[dict[str, Any]] = []
    for ps in getattr(model, "particles", []) or []:
        mref_idx = int(bvp.m3_scalar(getattr(ps, "materialReferenceIndex", 0), 0))
        if mref_idx >= len(mrefs) or mrefs[mref_idx].materialType != 1:
            continue
        mat_idx = int(mrefs[mref_idx].materialIndex)
        smat = mats[mat_idx] if mat_idx < len(mats) else None
        if smat is None:
            continue
        blend_mode = int(bvp.m3_scalar(getattr(smat, "blendMode", 0), 0))
        diff_list = getattr(smat, "diffuseLayer", None)
        emis_list = getattr(smat, "emissiveLayer", None)
        am1_list = getattr(smat, "alphaMaskLayer", None)
        am2_list = getattr(smat, "alphaMask2Layer", None)
        diff_l = diff_list[0] if (diff_list and getattr(diff_list[0], "imagePath", "")) else None
        emis_l = emis_list[0] if (emis_list and getattr(emis_list[0], "imagePath", "")) else None
        am1_l = am1_list[0] if (am1_list and getattr(am1_list[0], "imagePath", "")) else None
        am2_l = am2_list[0] if (am2_list and getattr(am2_list[0], "imagePath", "")) else None
        primary_l = diff_l or emis_l
        if primary_l is None:
            continue
        tex_path = str(primary_l.imagePath)
        tex_stem = Path(tex_path.replace("\\", "/")).stem.lower()
        uses_flipbook_uv = (
            int(getattr(primary_l, "uvSource", 0) or 0) == 6
            or (emis_l is not None and int(getattr(emis_l, "uvSource", 0) or 0) == 6)
            or (am1_l is not None and int(getattr(am1_l, "uvSource", 0) or 0) == 6)
        )
        cols = max(1, int(bvp.m3_scalar(getattr(ps, "numberOfColumns", 1), 1))) if uses_flipbook_uv else 1
        rows = max(1, int(bvp.m3_scalar(getattr(ps, "numberOfRows", 1), 1))) if uses_flipbook_uv else 1
        is_add = blend_mode in (2, 3)
        fire_smoke = (blend_mode in (0, 1)) and (diff_l is not None) and (emis_l is not None)
        max_side = 256 if (cols >= 4 or rows >= 4) else 128
        prev = discovered_dds.get(tex_stem)
        if prev is None or max_side > prev[2]:
            discovered_dds[tex_stem] = (tex_path, is_add, max_side)
        if mask_registry is not None and tex_stem not in mask_registry:
            mspecs: list[tuple[str, int]] = []
            for ml in (am1_l, am2_l):
                if ml is None:
                    continue
                mp = str(ml.imagePath)
                mstem = Path(mp.replace("\\", "/")).stem.lower()
                muv = int(getattr(ml, "uvSource", 0) or 0)
                mchan = int(getattr(ml, "colorChannelSetting", 2) or 2)
                if muv in (0, 6) and (mstem != tex_stem or mchan in (3, 4, 5)):
                    mspecs.append((mp, mchan))
            if mspecs:
                mask_registry[tex_stem] = mspecs

        b_idx = int(getattr(ps, "bone", getattr(ps, "boneIndex", 0)))
        max_p = int(max(1, min(60, bvp.m3_scalar(getattr(ps, "maxParticles", 12), 12))))
        is_flipbook = (cols * rows) >= 8

        # Decode burst schedule from `partEmit` [sds6=7] + `emissionRate` [sdr3=5]
        bursts: list[tuple[float, int, list[float]]] = []
        pe_ref = getattr(ps, "partEmit", None)
        pe_aid = int(getattr(getattr(pe_ref, "header", None), "animId", -1))
        pe_init = int(bvp.m3_scalar(pe_ref, 0))
        if pe_aid in amap and amap[pe_aid][0] == 7:
            prev_pe = 0
            for f_ms, k_val in sorted(zip(amap[pe_aid][1], amap[pe_aid][2])):
                kv = int(k_val)
                t_s = max(0.0, (float(f_ms) - start_ms) / 1000.0)
                if kv > 0 and (prev_pe == 0 or t_s == 0.0) and t_s <= 4.0:
                    cnt = 1 if is_flipbook else max(1, min(10, int(round(min(kv, max_p) * 0.22))))
                    bursts.append((round(t_s, 3), cnt, bone_world_pos(b_idx, float(f_ms))))
                prev_pe = kv
        elif pe_init > 0:
            cnt = 1 if is_flipbook else max(1, min(8, int(round(min(pe_init, max_p) * 0.22))))
            bursts.append((0.0, cnt, bone_world_pos(b_idx, start_ms)))

        er_ref = getattr(ps, "emissionRate", None)
        er_aid = int(getattr(getattr(er_ref, "header", None), "animId", -1))
        er_init = float(bvp.m3_scalar(er_ref, 0.0))
        if er_aid in amap and amap[er_aid][0] == 5:
            er_pairs = sorted([(max(0.0, (float(f) - start_ms) / 1000.0), float(k)) for f, k in zip(amap[er_aid][1], amap[er_aid][2])])
            # Sample active rate windows up to 3.6s in 0.28s steps
            t_cur = 0.04
            emitted_rate_total = 0
            while t_cur <= min(3.6, (end_ms - start_ms) / 1000.0) and emitted_rate_total < 14:
                rate_v = er_pairs[0][1]
                for idx_r in range(1, len(er_pairs)):
                    t0, r0 = er_pairs[idx_r - 1]
                    t1, r1 = er_pairs[idx_r]
                    if t_cur <= t1 + 1e-4:
                        u = 0.0 if t1 <= t0 + 1e-4 else max(0.0, (t_cur - t0) / (t1 - t0))
                        rate_v = (1.0 - u) * r0 + u * r1
                        break
                else:
                    rate_v = er_pairs[-1][1]
                if rate_v >= 2.0:
                    # Skip if a partEmit burst already exists within 0.10s
                    if not any(abs(bt - t_cur) < 0.10 for bt, _, _ in bursts):
                        cnt = 1 if is_flipbook else max(1, min(4, int(round(rate_v * 0.28 * 0.25))))
                        bursts.append((round(t_cur, 3), cnt, bone_world_pos(b_idx, start_ms + t_cur * 1000.0)))
                        emitted_rate_total += cnt
                t_cur += 0.28
        elif er_init >= 2.0 and not bursts:
            cnt = 1 if is_flipbook else max(1, min(5, int(round(min(er_init, max_p) * 0.22))))
            bursts.append((0.0, cnt, bone_world_pos(b_idx, start_ms)))

        if not bursts:
            continue

        bursts.sort(key=lambda x: x[0])
        sizes = bvp._m3_vec3(getattr(ps, "particleSizes1", None))
        life_min = round(max(0.12, min(3.2, peak_scalar(getattr(ps, "lifespan1", None), 0.35))), 3)
        life_max = round(max(life_min + 0.05, min(3.6, peak_scalar(getattr(ps, "lifespan2", None), 0.65))), 3)
        spd_min = round(peak_scalar(getattr(ps, "emissionSpeed1", None), 0.8), 3)
        spd_max = round(max(0.2, peak_scalar(getattr(ps, "emissionSpeed2", None), 1.8)), 3)
        c_start = bvp._m3_rgba(getattr(ps, "initialColor1", None), 240)
        c_mid = bvp._m3_rgba(getattr(ps, "middleColor1", None), 220)
        c_end = bvp._m3_rgba(getattr(ps, "finalColor1", None), 0)
        z_acc = bvp.m3_scalar(getattr(ps, "zAcceleration", 0.0), 0.0)

        em_rec: dict[str, Any] = {
            "tex": tex_stem,
            "add": is_add,
            "cols": cols,
            "rows": rows,
            "spd": [spd_min, spd_max],
            "life": [life_min, life_max],
            "sz": sizes,
            "c0": c_start,
            "c1": c_mid,
            "c2": c_end,
            "grav": round(-z_acc, 3),
            "bursts": [[t_b, c_b, pos_b] for t_b, c_b, pos_b in bursts[:14]],
        }
        if fire_smoke:
            em_rec["fs"] = True
        out_emitters.append(em_rec)

    return out_emitters


def extract_model_sound_events(cmodel_rec: dict[str, Any] | None) -> list[list[Any]]:
    if not cmodel_rec:
        return []
    ev_list = cmodel_rec.get("fields", {}).get("Events")
    if not isinstance(ev_list, list):
        return []
    cues: list[tuple[float, str]] = []
    for ev in ev_list:
        if not isinstance(ev, dict):
            continue
        ch_map: dict[str, str] = {}
        for ch in ev.get("_children", []):
            if isinstance(ch, dict):
                for ck, cv in ch.items():
                    if isinstance(cv, dict) and "value" in cv:
                        ch_map[ck] = str(cv["value"])
        if ch_map.get("Type") != "Sound":
            continue
        anim = ch_map.get("Anim", "")
        if anim and not anim.startswith("Death,00") and anim != "Death":
            continue
        t_val = float(ch_map.get("Time", "0") or 0.0)
        snd_name = ch_map.get("Name", "")
        low = snd_name.lower()
        if "preexplosion" in low or "explosionsmall" in low:
            role = "pre"
        elif "explosionmedium" in low and any("explosionlarge" in str(x).lower() for x in ev_list):
            role = "pre"
        else:
            role = "main"
        cues.append((round(t_val, 3), role))
    cues.sort(key=lambda x: x[0])
    # Ensure at least one 'main' cue if events exist
    if cues and not any(r == "main" for _, r in cues):
        cues[-1] = (cues[-1][0], "main")
    return [[t, r] for t, r in cues]


def main() -> None:
    gd = bvp.load_compiled_gamedata()
    m3_jobs = upg.collect_all_m3_jobs()
    by_rel, _ = bvp.build_casc_lookup()
    cmodels = cg.load_merged_catalog("ModelData.xml", "CModel")

    # Collect all structure death keys -> (casc_m3, modelLink)
    death_targets: dict[str, tuple[str, str]] = {}
    for uid, u in gd["units"].items():
        if "Structure" not in u.get("attributes", []):
            continue
        act = gd["actors"].get(uid, {})
        for dv in act.get("deaths", {}).values():
            dk = dv.get("modelKey")
            dm3 = dv.get("modelM3")
            dlink = dv.get("modelLink") or ""
            if not dk or not dm3:
                continue
            cp = m3_jobs.get(dk)
            if not cp:
                norm = dm3.replace("\\", "/").lower()
                hit = by_rel.get(("base.sc2assets", norm)) or by_rel.get(("base.sc2assets", f"{norm[:-3]}_00.m3"))
                cp = hit[1] if hit else None
            if cp:
                death_targets[dk] = (cp, dlink)
                for vk in dv.get("variationModelKeys") or []:
                    vcp = m3_jobs.get(vk, cp)
                    death_targets.setdefault(vk, (vcp, dlink))

    discovered_dds: dict[str, tuple[str, bool, int]] = {}
    mask_registry: dict[str, list[tuple[str, int]]] = {}
    timelines: dict[str, dict[str, Any]] = {}

    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        for dkey, (casc_cp, model_link) in sorted(death_targets.items()):
            local_m3 = bvp.extract_casc_file(casc_cp, tmp)
            emitters = parse_timed_building_death_m3(local_m3, discovered_dds, mask_registry)
            sounds = extract_model_sound_events(cmodels.get(model_link))
            timelines[dkey] = {
                "sounds": sounds,
                "emitters": emitters,
            }

        # Convert any newly discovered or mask-baked DDS textures into VFX_OUT and update vfx-terran.ts imports!
        new_pngs = 0
        for tstem, (raw_tpath, is_add, max_s) in sorted(discovered_dds.items()):
            out_png = bvp.VFX_OUT / f"{tstem}.png"
            needs_mask_bake = tstem in mask_registry
            if out_png.exists() and not needs_mask_bake:
                continue
            rel_dds = raw_tpath.replace("\\", "/").lower()
            if "/base.sc2assets/" in rel_dds:
                rel_dds = rel_dds.split("/base.sc2assets/", 1)[1]
            hit_d = by_rel.get(("base.sc2assets", rel_dds))
            if not hit_d:
                continue
            dds_file = bvp.extract_casc_file(hit_d[1], tmp)
            resolved_masks: list[tuple[Path, int]] = []
            for raw_mp, m_ch in mask_registry.get(tstem, []):
                low_m = raw_mp.replace("\\", "/").lower()
                if "/base.sc2assets/" in low_m:
                    low_m = low_m.split("/base.sc2assets/", 1)[1]
                hit_m = by_rel.get(("base.sc2assets", low_m))
                if hit_m:
                    resolved_masks.append((bvp.extract_casc_file(hit_m[1], tmp), m_ch))
            bvp.convert_vfx_dds_to_png(dds_file, out_png, is_add, max_s, resolved_masks or None)
            new_pngs += 1

    if new_pngs > 0:
        vfx_ts_path = bvp.PACK_SRC_OUT / "vfx-terran.ts"
        vfx_txt = vfx_ts_path.read_text(encoding="utf-8")
        m = re.search(r"emitters:\s*(\{.*\}),\s*\}\s*$", vfx_txt, re.S)
        assert m, "Could not parse emitters in vfx-terran.ts"
        existing_emitters = json.loads(m.group(1))
        all_vkeys = sorted(p.stem for p in bvp.VFX_OUT.glob("*.png"))
        vfx_imports = [f"import tex_{i} from '../../../../assets/placeholder-sc2/terran/vfx/{vk}.png'" for i, vk in enumerate(all_vkeys)]
        vfx_map_lines = [f"    {json.dumps(vk)}: tex_{i}," for i, vk in enumerate(all_vkeys)]
        vfx_ts_path.write_text(
            "// PLACEHOLDER_SC2: Authentic SC2 CASC VFX sprite atlases & parsed M3 PAR_ emitter definitions\n"
            + "\n".join(vfx_imports)
            + "\n\nexport default {\n  textures: {\n"
            + "\n".join(vfx_map_lines)
            + "\n  },\n  emitters: "
            + json.dumps(existing_emitters, indent=2)
            + ",\n}\n",
            encoding="utf-8",
        )

    out_pack = bvp.PACK_SRC_OUT / "building-death-vfx.ts"
    out_pack.write_text(
        "// PLACEHOLDER_SC2: Authentic CASC per-building timed M3 PAR_ explosion schedules & ModelData sound events\n"
        "export const SC2_BUILDING_DEATH_TIMELINES = "
        + json.dumps(timelines, separators=(",", ":"))
        + "\nexport default SC2_BUILDING_DEATH_TIMELINES\n",
        encoding="utf-8",
    )
    b_info = timelines.get("barracks_death", {})
    print(
        f"[Done] Emitted {out_pack.name}: models={len(timelines)}, new_vfx_pngs={new_pngs} | "
        f"barracks_death emitters={len(b_info.get('emitters', []))}, sounds={b_info.get('sounds')}"
    )


if __name__ == "__main__":
    main()
