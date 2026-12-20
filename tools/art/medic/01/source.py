"""Read only the relevant local PLACEHOLDER_SC2 reference into the offline fitter."""
import sys, tempfile, subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[4]
sys.path.insert(0,str(root/'参考/tools'))
import m3_to_glb as reader
r=reader.CascAssetResolver()
with tempfile.TemporaryDirectory() as folder:
    reader.CACHE_DIR=Path(folder)
    path='campaigns/liberty.sc2campaign/base.sc2assets/assets/units/terran/medic/medic.m3'
    data=r.ensure_extracted([path])
    r.resolve_texture_casc=lambda *_:None
    target=Path(folder)/'measurement.glb'
    reader.convert_m3_file_to_glb(data[path],'Medic',target,r,None)
    subprocess.run(['node','tools/art/medic/01/export.mjs',str(target)],cwd=root,check=True)
