"""PLACEHOLDER_SC1 / PLACEHOLDER_SC2. Rebuild local hero speech without an installation or network."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import re
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[3]
REFERENCE = ROOT / '参考'
PACKS = ROOT / 'src/presentation/sc2/packs'
SPECS = ROOT / 'src/units/sc-hero-voices'
HEROES = {
    'marshal': ('雷诺', 'raynor'), 'bastion': ('泰凯斯', 'tychus'), 'shade': ('诺娃', 'nova'),
    'cinder': ('蒙斯克', 'mengsk'), 'ram': ('德哈卡', 'dehaka'), 'thorn': ('凯瑞甘', 'kerriganvoid'),
    'matron': ('扎加拉', 'zagarahero'), 'mind': ('阿巴瑟', 'abathur'), 'vow': ('阿塔尼斯', 'artanisvoid'),
    'flicker': ('泽拉图', 'zeratul'), 'oracle': ('塔萨达尔', 'hightemplar'), 'weaver': ('菲尼克斯', 'fenix'),
    'bastion_odin': ('泰凯斯（奥丁）', 'tychusodin'), 'weaver_dragoon': ('菲尼克斯（龙骑士）', 'fenix'),
}
# The campaign uses numbered takes instead of _What and _Yes for Dehaka.
DEHAKA = dict(ready=[1], select=[16, 4, 5, 6, 37, 32, 11, 33], move=[31, 10, 17, 25, 24, 34],
              attack=[35, 7, 8, 14, 22, 36, 39], repeat=[13, 26, 27, 12, 18, 29, 28],
              death=[38, 2, 3, 15], hurt=[9])
CUES = dict(ready='ready', select='what', move='yes', attack='attack', repeat='pissed', hurt='help', death='death')
EXTRA = {
    'harvest': '英雄不采集。', 'build': '英雄不接收工人施工命令。',
    'enterBunker': '没有地堡驻防语音轮换。', 'exitBunker': '没有地堡驻防语音轮换。',
    'skillExhausted': '没有过热强制冷却阶段。', 'skillReady': '普通冷却结束不触发自动播报。',
    'skillCancel': '技能取消不播报。', 'skillPeak': '此角色不在技能完成后追加播报。',
}
INDEX = defaultdict(list)
for row in (REFERENCE / 'sc2-placeholder/data/casc_all_files.txt').read_text().splitlines():
    tokens = row.split(maxsplit=1)
    if len(tokens) == 2 and tokens[1].endswith(('.wav', '.ogg')):
        INDEX[tokens[1].rsplit('/', 1)[-1]].append(tokens[1])


def take(name, language='base'):
    return next(p for p in INDEX[name] if '/' + language + '.sc2assets/' in p)


def takes(actor, language):
    def line(key):
        return take(key + '.ogg', language)
    if actor == 'mengsk':
        # Separate personal orders from vehicle Foley. The SC1 hero record reuses Duke's lines.
        return dict(ready=[line('traynor01arcturus00025')], select=[line('zmission_space02_mengsk_040')],
                    move=[take('trucksmall_what0.wav')], attack=[line('zmission_space02_mengsk_040')],
                    repeat=[line('traynor01arcturus00013')], skillStart=[line('traynor01arcturus00025')])
    if actor == 'abathur':
        return dict(ready=[line('zevochoice_evolutionmaster_002')],
                    select=[line('zevochoice_evolutionmaster_003'), line('zmission_expedition02_evolutionmaster_038')],
                    move=[take(f'abathur_move_gesture_short_0{i}.ogg') for i in (2, 3, 5)],
                    attack=[take('abathur_stab.wav'), take('abathur_bugstab.wav')],
                    repeat=[line('zsmambient_evolutionmaster_evolutionmaster_048')],
                    skillStart=[line('zsm_evolutionmaster_evolutionmaster_022')],
                    skillPeak=[line('zsmambient_evolutionmaster_evolutionmaster_070'),
                               line('zsmambient_evolutionmaster_evolutionmaster_069')])
    if actor == 'dehaka':
        return {cue: [line(f'zunit_herodehaka_primalzergadvisor_{n:03}') for n in numbers]
                for cue, numbers in DEHAKA.items()}
    table = {}
    for cue, token in CUES.items():
        names = sorted(name for name in INDEX if re.fullmatch(actor + '_' + token + r'\d+\.(?:wav|ogg)', name))
        hits = [p for name in names for p in INDEX[name] if '/' + language + '.sc2assets/' in p
                and '/campaignvo/' not in p and '/medic/' not in p]
        if actor == 'artanisvoid' and cue == 'death':
            hits = [take(f'artanis_death0{i}.wav') for i in (1, 2, 3)]
        if actor == 'zeratul':
            classic = [p for p in hits if '/campaignunits/zeratul/' in p]
            if classic:
                hits = classic
        if not hits:
            raise ValueError(f'Missing {language} {actor} {cue}')
        table[cue] = hits
    return table


def choose(hero, actor, lang):
    table = takes(actor, 'enus' if lang == 'en' else 'zhtw')
    if lang == 'en' and hero in ('oracle', 'weaver', 'weaver_dragoon'):
        folder, prefix = {'oracle': ('tassadar', 'uta'), 'weaver': ('fenixz', 'ufe'),
                          'weaver_dragoon': ('fenixd', 'ufd')}[hero]
        for cue, event in [('select', 'wht'), ('move', 'yes'), ('repeat', 'pss')]:
            table[cue] = [f'sc1-placeholder/raw/sound/protoss/{folder}/{prefix}{event}{i:02}.wav' for i in range(4)]
        table['attack'] = table['move']
        if hero != 'weaver_dragoon':
            table['death'] = [f'sc1-placeholder/raw/sound/protoss/{folder}/{prefix}dth00.wav']
        if hero == 'oracle':
            # Never use an unrelated High Templar's introduction over the SC1 Tassadar voice.
            table['ready'] = table['select'][:1]
            del table['hurt']
    if lang == 'zh' and hero == 'oracle':
        # The actual SC2 Tassadar actor uses HighTemplar_{What,Yes,Attack}.
        table['repeat'] = [take('mission_epilogue01_tassadar_108.ogg', 'zhtw')]
    cap = dict(select=4, move=4, attack=4, repeat=4, hurt=1, ready=2, death=2)
    table = {cue: sources[:cap.get(cue, 2)] for cue, sources in table.items()}
    table.update(stop=table['select'][:2], hold=table['select'][:2])
    if 'skillStart' not in table:
        table['skillStart'] = table['attack'][:2]
    return table


def declaration(hero, sets):
    def record(cue, groups):
        if cue in groups:
            if cue in ('hold', 'stop'):
                return {'reuse': 'select'}
            if cue == 'skillStart' and all(f in groups['attack'] for f in groups[cue]):
                return {'reuse': 'attack'}
            if cue == 'attack' and groups['attack'] == groups['move']:
                return {'reuse': 'move'}
            return len(set(groups[cue]))
        if cue in ('burnt', 'exploded') and 'death' in groups:
            return {'fallback': 'death'}
        if cue in EXTRA:
            return {'notApplicable': EXTRA[cue]}
        if cue == 'hurt':
            return {'missing': '相应英雄语种没有可独立使用的受击呼救。'}
        return {'missing': '剧情对白缺少可用阵亡人声，退场保留战场音效。'}
    events = {}
    for cue in [*CUES, *EXTRA, 'hold', 'stop', 'skillStart', 'burnt', 'exploded']:
        pair = {lang: record(cue, groups) for lang, groups in sets.items()}
        events[cue] = pair['zh'] if pair['zh'] == pair['en'] else pair
    return dict(kinds=['scx_hero_' + hero.split('_')[0]], key='scx_hero_' + hero,
                source='PLACEHOLDER_SC2', locales=dict(zh='zhTW', en='enUS'), events=events)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_bytes() != data:
        path.write_bytes(data)


def main():
    tables = {h: {lang: choose(h, actor, lang) for lang in ('zh', 'en')}
              for h, (_, actor) in HEROES.items()}
    selected = {p for sets in tables.values() for groups in sets.values() for sources in groups.values() for p in sources}
    with TemporaryDirectory(prefix='sc-hero-voices-') as td:
        temp = Path(td)
        paths = temp / 'paths'
        paths.write_text('\n'.join(sorted(p for p in selected if not p.startswith('sc1-'))) + '\n')
        subprocess.run([REFERENCE / 'tools/casc_tool', 'batch', REFERENCE / 'sc2-casc', paths, temp], check=True)

        def transcode(rel):
            source = (REFERENCE if rel.startswith('sc1-') else temp) / rel
            args = ['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', source, '-map_metadata', '-1',
                    '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k']
            if source.name == 'trucksmall_what0.wav':
                args += ['-t', '1.15', '-af', 'afade=t=out:st=0.83:d=0.32']
            return subprocess.check_output([*args, '-f', 'mp3', 'pipe:1'])

        with ThreadPoolExecutor(max_workers=4) as executor:
            files = dict(zip(sorted(selected), executor.map(transcode, sorted(selected))))
        for hero, sets in tables.items():
            key = 'scx_hero_' + hero
            voice = declaration(hero, sets)
            for lang, groups in sets.items():
                body = ['// PLACEHOLDER_SC2 / PLACEHOLDER_SC1. Built by tools/art/sc-heroes/voices.py']
                inputs = {}
                for sources in groups.values():
                    for source in sources:
                        if source in inputs:
                            continue
                        symbol = 'v_' + str(len(inputs))
                        inputs[source] = symbol
                        filename = Path(source).stem + '.mp3'
                        rel = Path('assets/placeholder-sc2/crosscraft/voices') / lang / key / filename
                        write(ROOT / rel, files[source])
                        body.append(f"import {symbol} from '../../../../{rel}'")
                body.append('export default {')
                for cue, sources in groups.items():
                    body.append(f"  {cue}: [" + ', '.join(inputs[p] for p in sources) + '],')
                body.append('}\n')
                write(PACKS / f'voice-{lang}-{key}.ts', '\n'.join(body).encode())
            card = dict(id=key, name=HEROES[hero][0], runtime=dict(kind=voice["kinds"][0]), voice=voice, recordings=sets)
            write(SPECS / f'{key}.spec.json', (json.dumps(card, ensure_ascii=False, indent=2) + '\n').encode())
            print(key, flush=True)


if __name__ == '__main__':
    main()
