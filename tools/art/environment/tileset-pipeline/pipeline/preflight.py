"""Read-only environment inventory. Exit 0 means report written, never a cloud acceptance."""
import argparse
from importlib import metadata
import json
import os
from pathlib import Path
import platform
import shutil
import struct
import subprocess

HERE = Path(__file__).resolve().parent
LIB = '参考/地貌/SC2-3.1.4'
HOST = platform.system()
ARCH = {'aarch64': 'arm64', 'AMD64': 'x86_64'}.get(platform.machine(), platform.machine())


def readable(path):
    try:
        if path.is_dir():
            return next(path.iterdir(), None) is not None
        if path.is_file():
            with path.open('rb') as stream:
                return bool(stream.read(1))
    except OSError:
        pass
    return False


def native(path):
    """Identify supplied tools by header. Do not run them or assume shared libraries resolve."""
    result = dict(executable=os.access(path, os.X_OK), format='unknown', arch='unknown')
    try:
        with path.open('rb') as stream:
            data = stream.read(64)
    except OSError:
        return dict(result, host_candidate=False, linux_candidate=False)
    if len(data) >= 20 and data[:4] == b'\xcf\xfa\xed\xfe':
        result.update(format='Mach-O', arch={0x100000c: 'arm64', 0x1000007: 'x86_64'}.get(
            struct.unpack_from('<I', data, 4)[0], 'other'))
    elif len(data) >= 20 and data[:6] == b'\x7fELF\x02\x01':
        result.update(format='ELF', arch={183: 'arm64', 62: 'x86_64'}.get(
            struct.unpack_from('<H', data, 18)[0], 'other'))
    system = {'Mach-O': 'Darwin', 'ELF': 'Linux'}.get(result['format'])
    loadable = path.suffix == '.node' or result['executable']
    result['host_candidate'] = loadable and system == HOST and result['arch'] == ARCH
    result['linux_candidate'] = loadable and system == 'Linux'
    return result


def read(path):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def runtime(root):
    python = {}
    for pkg in ('numpy', 'scipy', 'Pillow'):
        try:
            python[pkg] = metadata.version(pkg)
        except metadata.PackageNotFoundError:
            python[pkg] = None
    try:
        node = subprocess.check_output(['node', '--version'], timeout=4, text=True,
                                       stderr=subprocess.DEVNULL, cwd='/',
                                       env={'PATH': os.environ.get('PATH', '')}).strip()
        node24 = int(node.lstrip('v').split('.')[0]) >= 24
    except (OSError, subprocess.SubprocessError, ValueError):
        node, node24 = None, False
    modules = root/'node_modules'
    lock = read(root/'package-lock.json').get('packages', {})
    npm = {}
    for name in ('three', '@pmndrs/upscaler', 'typescript', 'playwright', 'esbuild', '@napi-rs/canvas'):
        npm[name] = dict(installed=read(modules/name/'package.json').get('version'),
                         locked=lock.get('node_modules/'+name, {}).get('version'))
    binaries = {str(p.relative_to(modules)): native(p)
                for pattern in ('@esbuild/*/bin/esbuild', '@napi-rs/canvas-*/*.node')
                for p in sorted(modules.glob(pattern))}
    return dict(python=platform.python_version(), distributions=python, node=node, node24=node24,
                npm=npm, platform_packages=binaries, native_dependencies='not_loaded')


def inventory(root, atlas):
    def inspect(directory, items):
        return {name: readable(directory/name) for name in items}

    def archive(game, folder):
        path = root/'参考'/(game+'-casc')
        files = inspect(path, ['.build.info', folder+'/config', folder+'/indices'])
        files['data_files'] = sum(readable(p) for p in (path/folder/'data').glob('data.[0-9]*'))
        files['local_indices'] = sum(readable(p) for p in (path/folder/'data').glob('*.idx'))
        return files

    def outside(path):
        return not path.resolve().is_relative_to(root)

    atlas_rows = inspect(atlas, ['sc-maps.json', 'sc-library.json', 'wc-maps.json', 'wc-library.json'])
    atlas_rows['outside_root'] = outside(atlas)
    atlas_rows['selected_detail_files'] = {}
    jobs = read(HERE/'jobs.json')
    if jobs and atlas_rows['sc-maps.json']:
        records = {j['record'] for j in jobs if j['game'] == 'SC2'}
        rows = {r['id']: r for r in read(atlas/'sc-maps.json').get('maps', [])}
        for key in sorted(records):
            detail = rows.get(key, {}).get('detail')
            atlas_rows['selected_detail_files'][key] = bool(detail and
                (atlas.parent/detail).resolve().is_relative_to(atlas.parent.resolve()) and
                readable(atlas.parent/detail))
    atlas_rows['selected_wc3_files'] = {}
    if jobs and atlas_rows['wc-maps.json']:
        records = {j['record'] for j in jobs if j['game'] == 'WC3'}
        rows = {r['id']: r for r in read(atlas/'wc-maps.json').get('maps', [])}
        directory = (root/'map/wc3').resolve()
        for key in sorted(records):
            source = rows.get(key, {}).get('source')
            atlas_rows['selected_wc3_files'][key] = bool(source and
                (directory/source).resolve().is_relative_to(directory) and readable(directory/source))
    binaries = {tool: native(root/'参考/tools'/tool) for tool in ('casc_tool', 'mpq_tool')}
    cached = inspect(root, [LIB+'/raw', LIB+'/inventory/static.jsonl', '.work/sc2-maps/input',
                           '.work/terrain-coverage', '.work/terrain-wet', '.work/terrain-benchmarks',
                           '.work/wc3/raw', '参考/wc3-placeholder/raw'])
    packs = {kind: sum(readable(p) for p in (root/'assets/environment').glob(pattern))
             for kind, pattern in [('SC2', 'sc2-maps/*/*/scene.bin'), ('WC3', 'wc3-maps/*/*/terrain.bin')]}
    sources = {
        'SC2': inspect(root, [LIB+'/'+f for f in ('catalog.js', 'sources.js', 'inventory/model-meta.jsonl',
                        'inventory/campaign-meta.json', 'scripts/mesh.py', 'scripts/inspect_models.py',
                        'scripts/extract.py')] + ['参考/tools/m3_to_glb.py', '参考/tools/m3lib/m3.py',
                        '参考/tools/m3lib/structures.xml', '参考/sc2-placeholder/data/casc_all_files.txt'] +
                        [f'参考/sc2-placeholder/raw/mods/{m}.sc2mod/base.sc2data/gamedata'
                         for m in ('core', 'liberty', 'libertymulti', 'swarm', 'swarmmulti', 'void', 'voidmulti')]),
        'WC3': inspect(root, ['map/wc3', '.work/wc3/scenery/audit.json',
                        '参考/wc3-placeholder/data/casc_all_files.txt', '参考/tools/w3x_inspect.py',
                        '参考/tools/extract_wc3_casc.py', '参考/tools/mdx_to_glb.py'] +
                        ['参考/wc3-placeholder/raw/war3.w3mod:terrainart/'+s+'.slk'
                         for s in ('terrain', 'clifftypes', 'water')]),
        'build': inspect(root, ['build.mjs', 'package-lock.json', 'src', 'assets', 'scripts',
                        'src/presentation/maps/catalog.generated.ts', 'tools/art/environment/sc2maps',
                        'tools/art/environment/wc3maps'])
    }
    candidates = [shutil.which('google-chrome'), '/opt/google/chrome/chrome',
                  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    external = [p for p in ('map', '参考', 'node_modules', '.work', 'assets', 'src', 'out')
                if outside(root/p)]
    blocked = [k for k, b in binaries.items() if not b['linux_candidate']
               or (HOST == 'Linux' and not b['host_candidate'])]
    return dict(schema=1, host=dict(system=HOST, arch=ARCH), runtime=runtime(root),
                inventory_only=True, existing_materials=dict(readable_pack_counts=packs,
                cache_presence=cached, completeness='unchecked'), atlas=atlas_rows,
                raw_rebuild=dict(status='not_run', source_presence=sources, tools=binaries,
                archives={'SC2': archive('sc2', 'SC2Data'), 'WC3': archive('wc3', 'Data')},
                mpq_required_even_on_cache_hit=True, archive_integrity='unchecked'),
                recording=dict(chrome_installed=any(p and os.access(p, os.X_OK) for p in candidates),
                ffmpeg=bool(shutil.which('ffmpeg')), ffprobe=bool(shutil.which('ffprobe')),
                webgpu='unverified', media_recorder_vp9='unverified', browser_launch='not_run'),
                isolation=dict(outside_root=external, free_GiB=round(shutil.disk_usage(root).free/2**30, 2),
                tmpdir_under_root_and_writable=bool(os.getenv('TMPDIR') and
                    Path(os.environ['TMPDIR']).resolve().is_relative_to(root) and
                    os.access(os.environ['TMPDIR'], os.W_OK | os.X_OK)),
                shared_root_parallel_safe=False, private_paths=['.work', 'out', 'src/presentation/maps',
                    'tools/art/environment', 'assets/environment', 'TMPDIR']),
                linux_cold_run=dict(status='blocked' if blocked else 'unverified',
                    incompatible_or_missing_tools=blocked, fresh_platform_dependencies_required=True,
                    missing_input_checks=[name for files in sources.values() for name, ok in files.items() if not ok],
                    cold_cache_test='not_run', cloud_ready=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--json', type=Path, required=True)
    parser.add_argument('--atlas', type=Path, default=HERE.parent.parent.parent/'outputs/terrain-tilesets-01/data')
    args = parser.parse_args()
    if not args.root.is_dir():
        parser.error('root must be a directory')
    result = inventory(args.root.resolve(), args.atlas.resolve())
    args.json.parent.mkdir(parents=True, exist_ok=True)
    args.json.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print('Inventory only. Linux cold run:', result['linux_cold_run']['status'])


if __name__ == '__main__':
    main()
