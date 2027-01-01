"""CWater inheritance for the extended static lava path. No mission scripts."""
import math
from xml.etree import ElementTree as ET

import source_io as io
from wet_scene import _mod_stack


def _number(value):
    try:
        numbers = [float(v) for v in value.split(',')]
    except ValueError:
        return value
    if not all(map(math.isfinite, numbers)):
        raise ValueError('Non-finite CWater property')
    return numbers[0] if len(numbers) == 1 else numbers


def resolve_pools(layers, art, shift):
    path = 'base.sc2data/gamedata/waterdata.xml'
    raw = io.ROOT / '参考/sc2-placeholder/raw/mods'
    core = ET.parse(raw / 'core.sc2mod' / path).find('CWater[@default="1"]')
    docs = [(name, ET.parse(raw / (name + '.sc2mod') / path)) for name in _mod_stack(art)]
    if layers.folder + '/' + path in io.index:
        docs.append(('map', ET.fromstring(layers.read(path))))

    def lineage(key, seen):
        if key in seen:
            raise ValueError('Circular CWater ancestry ' + key)
        entries = [(source, node) for source, doc in docs
                   for node in doc.findall('CWater') if node.get('id') == key]
        if not entries:
            raise ValueError('Missing CWater definition ' + key)
        parent = next((n.get('parent') for _, n in reversed(entries) if n.get('parent')), None)
        return (lineage(parent, seen + [key]) if parent else []) + entries

    pools = []
    for name, rects in layers.water.items():
        rows = [('core', core)] + lineage(name, [])
        item = {'id': name, 'rects': rects,
                'ancestry': [[source, n.get('id')] for source, n in rows]}
        alternates = {}
        for _, node in rows:
            for tag in node:
                if tag.tag == 'State':
                    index = tag.get('index', '0')
                    dest = item if index == '0' else alternates.setdefault(index, {})
                    for key, val in tag.items():
                        if key != 'index':
                            dest[key] = _number(val)
                    for child in tag:
                        if child.get('value') is not None:
                            dest[child.tag] = _number(child.get('value'))
                elif tag.get('value') is not None:
                    item[tag.tag] = _number(tag.get('value'))
        if item.get('IsLava') != 1:
            raise ValueError('Not a lava material ' + name)
        for field in ('TextureKey', 'LavaModel'):
            if item.get(field) != core.find(field).get('value'):
                raise ValueError('Unsupported lava material override ' + field + ' on ' + name)
        if not all(key in item for key in ('Height','Color','SpecularScaler','Specularity','UvRate','TilingFreq')):
            raise ValueError('Incomplete lava surface ' + name)
        item.update(sourceHeight=item['Height'], Height=item['Height'] + shift, alternateStates=alternates)
        pools.append(item)
    return pools
