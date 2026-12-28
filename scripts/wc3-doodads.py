"""PLACEHOLDER_WC3. Static, instancing-ready HD props from the supplied local CASC.

Run with python3 scripts/wc3-doodads.py. The JSON contains a single uncompressed
GLB in base64 and a code_variant index. Scene nodes use the DOO anchor, the
XZ battlefield and world units. Apply yaw unchanged and scale=(sx,sz,sy).
Only the opening Stand pose is baked. No animal, emitter or blocker meshes.
"""
from __future__ import annotations

import base64
import configparser
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("wc3_models", Path(__file__).with_name("wc3-models.py"))
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)
mdx = models.mdx
DEST = models.CACHE / "doodads.json"
# PrivateResolver honors models.CACHE and never writes back to the source archive.
WORK = models.ROOT / ".work/round6/props"
models.CACHE = WORK
NATURE = "ZPsh LRrk ZWsw ZPfw LPrs APct ARrk LPlp LPfp AWfl APbs LPwb".split()
PROPS = ("YOec NWfb NWfp LOss LOsh LOic LOsw LTbs LOt1 LOsp LOgr YSco NWrd "
         "LOlp LOcg LTcr NWsd NWrw DOjp LOce LOsc LOhp AObo YOob YOst YOks LOhb LOch LOsk NWpa").split()
# Additional static pieces in Bandit Ridge. Keep the original DOO variant:
# LSeb and LOrb use 1, not 0. Emitters and lights attached to props are not
# part of this batch. LOfl has no surfaces, AObd needs live animation.
EXTRA = "LObr LOo2 LPcr LOpg LOar YOts VOfl NOfg LPwh LOh1 LOwp LOth LSeb VOas LOam NOft DOtp VOal LOtr LOrb LObz".split()
EXTRA_VARIANTS = {"LOpg": (0,2), "LSeb": (1,), "LOrb": (1,)}
# Exact static rawcode/variation pairs used by Glacial Thaw, Desert Strife,
# Paradise Islands and Indigo Keeper. Ice gates and stairways have real meshes.
# Wildlife, particle/animated water sheets and invisible pathing helpers stay out.
NEW_VARIANTS = {
    "BPca": range(10), "BRrs": range(8), "BRsp": range(8), "CPms": range(4),
    "DOtp": (1,), "GOlc": (1,2,3), "GOob": (0,), "GRfc": (0,),
    "GRrk": (0,1,2,3,5,6,7,9), "GRst": range(4), "IOpr": (0,2),
    "IRcy": range(9), "IRgc": range(10), "IRic": (1,), "IRrk": range(8), "IRrs": range(10),
    "ITf2": (0,), "ITf4": (0,), "ITw0": range(4),
    "ITx1": (0,), "ITx2": (0,), "ITx3": (0,), "ITx4": (0,), "IWie": (1,2),
    "LOtz": (0,), "LOwf": (0,), "NOfl": (0,), "NOok": (0,), "NSct": (0,),
    "NSrb": (0,1), "NWi2": (0,), "YSa1": (0,), "YSc5": (0,),
    "ZOba": (0,), "ZObz": (1,), "ZOfo": (0,), "ZOfp": (0,), "ZOob": (1,),
    "ZOrp": (0,), "ZOsh": (0,1,2,3,4,5,6,8,9), "ZOst": (0,),
    "ZPms": range(6), "ZPru": (0,1), "ZPvp": range(4),
    "ZRrk": range(10), "ZRrs": range(8), "ZRsp": range(8), "ZSs1": (1,2),
    "ZTr0": (0,), "ZTr1": (0,), "ZTr2": (0,), "ZTr3": (0,),
    "ZWca": (0,1), "ZWcl": range(10),
}
# Reforged spire pairs share files and have indistinguishable DOO scale ranges.
# Only the small variant has a separate intrinsic multiplier in doodadskins.
SMALL_SPIRES = {"BRsp", "ZRsp"}
FLOATING_ICE = {"ITf2", "ITf4"}  # destructables have no floats field
PREFIX = "war3.w3mod:_hd.w3mod:"
# Dense flower beds and reeds have authored, much cheaper mid-distance LODs.
# Other common meshes keep the original silhouette, rare ornaments use LOD2.
LOD = {"ZPfw": 1, "ZWsw": 1, "LPrs": 2, "LRrk": 2, "ARrk": 2, "LPwb": 2,
       "ZRsp": 3, "ZWca": 3, "ZWcl": 3, "YSa1": 3}


def skins():
    records = {}
    for file in ("doodads/doodadskins.txt", "units/destructableskin.txt"):
        table = configparser.ConfigParser(strict=False, delimiters=("=",), interpolation=None)
        with (mdx.CACHE_DIR / ("war3.w3mod:" + file)).open(encoding="utf-8-sig") as f:
            table.read_file(f)
        for code in table.sections():
            records[code] = dict(table[code])
    return records


def sources(records, index):
    catalog = {code: None for code in NATURE + PROPS + EXTRA}
    for code, additional in NEW_VARIANTS.items():
        catalog[code] = tuple(EXTRA_VARIANTS.get(code, (0,))) + tuple(additional) if code in EXTRA else additional
    for code, selected in catalog.items():
        item = records[code]
        stem = item.get("file:hd", item["file"]).lower().replace("\\", "/")
        # TorchHuman has one classic but three suffixed Reforged meshes.
        count = int(item.get("numvar:hd", item.get("numvar", 1)))
        variants = selected or EXTRA_VARIANTS.get(code, (0,) if code in EXTRA else range(count))
        for v in variants:
            key = PREFIX + stem + (str(v) if count > 1 else "") + ".mdx"
            if key not in index:
                raise FileNotFoundError(key)
            yield (code, v), index[key]


def bind_pose(parsed, time):
    """Evaluate parent-relative MDX pivots at the first Stand frame, before axis conversion."""
    nodes = parsed["nodesByOid"]
    identity = np.eye(4)
    transforms = {-1: identity}

    def matrix(oid):
        if oid in transforms:
            return transforms[oid]
        node = nodes[oid]
        def sample(key, fallback):
            track = node["tracks"].get(key)
            if not track or not track[2]:
                return fallback
            keys = track[2]
            return next((v for t, v in reversed(keys) if t <= time), keys[0][1])

        pivot = parsed["pivots"][oid] if oid < len(parsed["pivots"]) else np.zeros(3)
        x, y, z, w = sample("KGRT", (0, 0, 0, 1))
        rotation = np.array([
            [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
            [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
            [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)],
        ])
        local = np.eye(4)
        local[:3,:3] = rotation * sample("KGSC", (1, 1, 1))
        local[:3,3] = pivot + sample("KGTR", (0, 0, 0)) - local[:3,:3] @ pivot
        parent = node["parentId"]
        transforms[oid] = (matrix(parent) if parent in nodes else identity) @ local
        return transforms[oid]

    return {i:matrix(i) for i in nodes}


def static_mesh(geo, pose):
    coords = geo["vertices"]
    normals = geo["normals"]
    if pose and geo["skinWeights"] is not None:
        # Weight bytes are object references, not a separate joint palette.
        weights = geo["skinWeights"]
        indices = geo["skinJoints"]
        matrices = np.stack([pose.get(i, np.eye(4)) for i in range(int(indices.max())+1)])
        blend = np.einsum("vi,vijk->vjk", weights, matrices[indices])
        total = weights.sum(1)
        blend[total == 0] = np.eye(4)
        blend /= np.maximum(total, 1)[:,None,None]
        coords = np.einsum("vij,vj->vi", blend[:,:3,:3], coords) + blend[:,:3,3]
        normals = np.einsum("vij,vj->vi", blend[:,:3,:3], normals)
    # Same right-handed transform as mdx_to_glb, followed by +90 degrees
    # about Y. DOO zero yaw points east. Raw +Y points up the map (-Z).
    p = np.asarray(coords[:,[0,2,1]] * (.375,.375,-.375), dtype="<f4")
    n = np.asarray(normals[:,[0,2,1]] * (1.,1.,-1.), dtype="<f4")
    n /= np.maximum(1e-6,np.linalg.norm(n,axis=1,keepdims=True))
    uv = geo["uvs"].astype("<f4")
    tri = geo["indices"].reshape(-1,3)
    if tri.size == 0 or tri.max() >= len(p) or len(uv) != len(p):
        raise ValueError("Invalid prop mesh")
    tri = tri[(tri[:,0] != tri[:,1]) & (tri[:,1] != tri[:,2]) & (tri[:,2] != tri[:,0])]
    if not all(np.isfinite(arr).all() for arr in (p,n,uv)):
        raise ValueError("Non-finite prop coordinates")
    return p, n, uv, tri


def select_meshes(code, parsed):
    lods = {g["lod"] for g in parsed["geosets"]}
    desired = LOD.get(code, 0 if code in NATURE else 2)
    lod = min(lods, key=lambda x: (abs(x-desired), x))
    time = next((seq["startMs"] for seq in parsed["sequences"]
                 if seq["name"].lower().startswith("stand")), 0)
    pose = bind_pose(parsed,time)
    groups = {}
    for i, geo in enumerate(parsed["geosets"]):
        if geo["lod"] != lod or not geo["indices"].size:
            continue
        alpha, keys = parsed["geosetAlpha"].get(i,(1.,None))
        if mdx.eval_step_alpha_at(alpha, keys, time) <= .01:
            continue
        mid = geo["materialId"]
        mat = parsed["materials"][mid]["layers"][0]
        if mat["filterMode"] not in (0,1):
            continue  # animated water / glow on a separate sheet
        if code == "ZPsh" and mid in groups:
            continue  # co-located reversed backfaces; exported as a single double-sided cutout
        groups.setdefault(mid,[]).append(static_mesh(geo,pose))
    if not groups:
        raise ValueError("No visible Stand surfaces for " + code)
    return lod, groups


def maps_for(parsed, mid, resolver, include_glow=False):
    layer = parsed["materials"][mid]["layers"][0]
    keys = []
    for slot in range(3):
        tex = layer["texSlots"].get(slot)
        name = parsed["textures"][tex]["path"] if tex is not None else ""
        key = resolver.resolve_texture_casc(name,True) if name else None
        if not key or not key.lower().startswith(PREFIX):
            raise FileNotFoundError("Missing HD texture: " + name)
        keys.append(key)
    if include_glow:
        slot = layer["texSlots"].get(3)
        name = parsed["textures"][slot]["path"] if slot is not None else ""
        if name and "black32" not in name.lower():
            key = resolver.resolve_texture_casc(name,True)
            if not key or not key.lower().startswith(PREFIX):
                raise FileNotFoundError("Missing HD emissive texture: " + name)
            keys.append(key)
    return tuple(keys), layer["filterMode"]


def texture_bytes(path, slot, mode, limit):
    # Resize alpha cutouts in premultiplied space and preserve the alpha
    # channel losslessly. ORM alpha is a team mask and not used for terrain.
    with Image.open(path) as original:
        image = original.convert("RGBA" if not slot and mode else "RGB")
        image.thumbnail((limit,limit),Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    if slot == 1:
        # Reconstruct Z and flip tangent Y using the existing Reforged reader.
        image.save(buf,format="PNG")
        image = Image.open(io.BytesIO(mdx.build_normal_png(buf)))
        buf = io.BytesIO()
    image.save(buf,format="WEBP",quality=(91,91,88,92)[slot],method=4)
    return buf.getvalue()


def export(records, paths, selected, sizes, textures):
    builder = mdx.GlbBuilder()
    images = {}
    materials = {}
    surfaces = []
    meshes = []
    nodes = []
    metadata = {}
    geometries = {}

    def texture(key,slot,mode):
        # Equal DDS payloads under different paths are common across tilesets.
        path = textures[key]
        digest = hashlib.sha256(path.read_bytes()).digest()
        cache_key = digest,slot,mode if not slot else None,sizes[key]
        if cache_key not in images:
            raw = texture_bytes(path,slot,mode,sizes[key])
            idx = len(builder.images)
            builder.images.append(dict(name=path.stem,mimeType="image/webp",bufferView=builder.add_bytes(raw)))
            builder.textures.append(dict(sampler=0,extensions={"EXT_texture_webp":{"source":idx}}))
            images[cache_key] = idx
        return images[cache_key]

    def material(keys,mode):
        base,normal,orm = [texture(key,i,mode) for i,key in enumerate(keys[:3])]
        glow = texture(keys[3],3,mode) if len(keys)>3 else None
        signature = base,normal,orm,glow,mode
        if signature not in materials:
            info = dict(name=Path(keys[0]).stem,pbrMetallicRoughness={
                "baseColorTexture":{"index":base},"metallicRoughnessTexture":{"index":orm}},
                normalTexture={"index":normal},occlusionTexture={"index":orm})
            if glow is not None:
                info.update(emissiveTexture={"index":glow},emissiveFactor=[1,1,1])
            if mode == 1:
                info.update(alphaMode="MASK",alphaCutoff=.5,doubleSided=True)
            materials[signature] = len(surfaces)
            surfaces.append(info)
        return materials[signature]

    def primitive(mid,pieces):
        # A cage, crate or plant may consist of separate parts using the
        # same material. One instance batch suffices once the pose is baked.
        p,n,uv = [np.concatenate([geo[k] for geo in pieces]) for k in range(3)]
        if len(p) >= 65535:
            raise ValueError("Unexpectedly large prop mesh")
        faces = []
        offset = 0
        for xyz,_,_,idx in pieces:
            faces.append(idx + offset)
            offset += len(xyz)
        idx = np.concatenate(faces).astype("<u2").ravel()
        attrs = dict(POSITION=builder.add_accessor(p,"VEC3",5126,34962,True),
                     NORMAL=builder.add_accessor(n,"VEC3",5126,34962),
                     TEXCOORD_0=builder.add_accessor(uv,"VEC2",5126,34962))
        return dict(attributes=attrs,indices=builder.add_accessor(idx,"SCALAR",5123,34963),material=mid)

    for (code,v),(path,lod,bindings) in selected.items():
        label = f"{code}_{v}"
        vertices = np.concatenate([piece[0] for _,_,pieces in bindings for piece in pieces])
        plant = "/plants/" in path.lower() or code in ("ZWsw","AWfl")
        floating = records[code].get("floats")=="1" or code in FLOATING_ICE
        info = dict(code=code,variant=v,lod=lod,floats=floating,plant=plant,
                    min=vertices.min(0).tolist(),max=vertices.max(0).tolist(),
                    triangles=sum(len(piece[3]) for _,_,pieces in bindings for piece in pieces),
                    source=path)
        if path != paths[code,v]:
            info["fallback"] = "ARrk_1"
        geometry_key = (path, lod, code in SMALL_SPIRES)
        if geometry_key not in geometries:
            batches = {}
            for keys,mode,pieces in bindings:
                batches.setdefault(material(keys,mode),[]).extend(pieces)
            primitives = [primitive(mid,parts) for mid,parts in batches.items()]
            geometries[geometry_key] = len(meshes)
            meshes.append(dict(primitives=primitives))
        nodes.append(dict(name=label,mesh=geometries[geometry_key],extras=info))
        metadata[label] = info
    data = builder.pack_glb(dict(
        asset={"version":"2.0","generator":"PLACEHOLDER_WC3 static Reforged props"},
        extensionsUsed=["EXT_texture_webp"],extensionsRequired=["EXT_texture_webp"],
        scene=0,scenes=[dict(nodes=list(range(len(nodes))))],
        nodes=nodes,meshes=meshes,materials=surfaces))
    payload = dict(version=2,glb=base64.b64encode(data).decode("ascii"),models=metadata)
    DEST.parent.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(dir=WORK) as tmp:
        out = Path(tmp)/"doodads.json"
        out.write_text(json.dumps(payload,separators=(",",":"),allow_nan=False))
        out.replace(DEST)
    print(f"PLACEHOLDER_WC3 {len(nodes)} variants, {len(meshes)} geometries, "
          f"{len(surfaces)} materials, {len(images)} textures, {len(data)} GLB bytes")


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    resolver = models.PrivateResolver()
    records = skins()
    paths = dict(sources(records,resolver.by_lower))
    files = resolver.ensure_extracted(paths.values())
    selected = {}
    sizes = {}
    for (code,v), path in paths.items():
        data = mdx.parse_mdx(files[path].read_bytes())
        if code == "ARrk" and v == 0 and not data["geosets"]:
            # The distribution's 536-byte AshenRock0 contains only SEQS.
            # Record the same-family fallback explicitly, keep variant 1 unchanged.
            path = paths[code,1]
            data = mdx.parse_mdx(files[path].read_bytes())
        lod, groups = select_meshes(code,data)
        bindings = []
        for mid,pieces in groups.items():
            if code in SMALL_SPIRES:
                for positions,_,_,_ in pieces:
                    positions *= float(records[code]["defscale"])
            keys,mode = maps_for(data,mid,resolver,code in NEW_VARIANTS)
            bindings.append((keys,mode,pieces))
            for slot,key in enumerate(keys):
                detailed = code in NATURE or code in NEW_VARIANTS and "/structures/" not in path
                limit = (384,192,128,192)[slot] if detailed else (192,96,96,128)[slot]
                sizes[key] = max(sizes.get(key,0),limit)
        selected[code,v] = path,lod,bindings
    print(len(selected),"meshes,",len(sizes),"source textures",flush=True)
    textures = resolver.ensure_extracted(sizes)
    export(records,paths,selected,sizes,textures)


if __name__ == "__main__":
    main()
