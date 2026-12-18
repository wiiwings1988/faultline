"""Rebuild the paired, isolated 07 boot views with the full-pose studio.

blender --factory-startup --background --python-exit-code 1 --python tools/art/firebat/08/toe-plate.py
"""
from pathlib import Path
import json
import runpy
import subprocess
import tempfile

import bpy


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
NODE = ['node', str(HERE/'toe-plate.mjs')]


def main():
    # Reuse the exact materials, lighting, viewing axes and orthographic
    # projection of the full-pose plate. Only the subject and framing differ.
    driver = runpy.run_path(str(HERE/'plate.py'))
    with tempfile.TemporaryDirectory(prefix='firebat-toes-') as folder:
        spec = json.loads(subprocess.check_output(NODE+[folder], cwd=ROOT))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        camera = driver['studio'](scene, spec)
        driver['expose'](scene, camera, Path(folder), spec)
        subprocess.run(NODE+['--publish', folder], cwd=ROOT,
                       input=json.dumps(spec).encode('utf8'), check=True)


if __name__ == '__main__':
    main()
