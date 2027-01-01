"""Inventory user-supplied terrain evidence only. No maps or mission scripts run.

Read native palettes, real mask use, material metadata and authoring object IDs.
A category means a source signal occurs, never that runtime playback passed.
"""
from collections import Counter,defaultdict
import csv
from functools import lru_cache
import json
import re
import struct
from xml.etree import ElementTree as ET

import numpy as np

import source_io as io
from extended_layers import CACHE,MAPS,locate,read_layers,stage_maps
from finishes import resolve_tiles

OUT=io.ROOT/'outputs/terrain-benchmarks/coverage'
OBJECT_FAMILIES={
    '植物与树冠':r'grass|bramble|weed|vine|plant(?!ation|er|building|room|tower)|tree(?!t)|flower|mushroom|fern|foliage',
    '裂缝、喷涂与贴花':r'decal|splat|tarmac|snowdrifts|sanddrift|crack',
    '桥体与栈道':r'bridge|walkway|causeway',
    '神庙与大型地标':r'temple|relic|statue|spire|obelisk|tower|pylon|shrine|monument|altar|archway',
    '工业构件与管道':r'conduit|generator|pipe|factory|cooling|ventilator|refinery|exhaust|warehouse',
    '菌毯与生物附着':r'creep(?!blocker)|tentacl|fungus|spore',
    '瀑布与出水口':r'waterfall|templespout',
    '熔岩瀑与喷流':r'lavafall|lavageyser|lavaspray|lavajet',
    '雾团与远景':r'^fog|mist|nebulastorm|nebula_storm',
    '雨幕与闪电':r'^rainemitter|rainsprinkle|thunderlightning|^lightningbolt',
    '飘雪与极光':r'^snow(blizzard|light|wind)?$|northernlights',
    '沙尘、风与飞灰':r'^duststorm|charashweather|wind(yash|vertical|rough|emitter|_storm|energydust)|ash_wind',
    '火焰与烟气':r'^fire(medium|small|large)|smoke|embers|torch|brazier',
    '显式灯光与霓虹':r'^lightomni|streetlight|floodlight|neon|spotlight|lightbeam',
    '坍塌与破坏标记':r'collaps|destructible|crackingice',
}
REGEX={key:re.compile(pat,re.I)for key,pat in OBJECT_FAMILIES.items()}
PROPS=defaultdict(dict)
for k,rec in io.catalog['props'].items():
    for alias in [rec['id'],k.split('/')[-1],*rec['actors']]:
        PROPS[alias.lower()][k]=rec

@lru_cache(None)
def emissive(type_name):
    variants=list(PROPS[type_name.lower()].values())
    if len(variants)!=1:return False
    return any(m.get('e') or m.get('e2') for v in variants[0]['variants']
               for m in io.mesh.meta.get(v[0],{}).get('mats',[]))

@lru_cache(None)
def cliff_meta(key):
    info=io.catalog['cliffs'][key]
    model=io.mesh.m3.loadModel(str(locate(info['src'])),False)
    if not model.standardMaterials:
        return dict(id=key,model=info['src'],family=info['group'],mode='未解析')
    m=model.standardMaterials[0]
    layers={}
    for channel in ('diffuse','alphaMask','normal','specular','emissive'):
        layer=io.mesh.conv.layer_first(m,channel+'Layer')
        if layer is not None and layer.imagePath:
            layers[channel]=dict(uv=int(layer.uvSource),channel=int(layer.colorChannelSetting),
                                 name=layer.imagePath)
    return dict(id=key,model=info['src'],family=info['group'],blend=int(m.blendMode),
                specType=int(m.specType),layers=layers)

def key_water():
    data={}
    for mod in ('core','liberty','swarm','void'):
        path=io.ROOT/'参考/sc2-placeholder/raw/mods'/(mod+'.sc2mod')/'base.sc2data/gamedata/waterdata.xml'
        for el in ET.parse(path).iter('CWater'):
            if el.get('id'):
                data.setdefault(el.get('id'),[]).append(el)
    return data

MOD_WATER=key_water()

def water_info(a):
    result=[]
    overrides=locate(a.folder+'/base.sc2data/gamedata/waterdata.xml') if a.folder+'/base.sc2data/gamedata/waterdata.xml'in io.index else None
    local={w.get('id'):w for w in ET.parse(overrides).iter('CWater')}if overrides else {}
    for key,rects in sorted(a.water.items()):
        child=local.get(key)
        family=child.get('parent',key)if child is not None else key
        values={}
        for el in [*MOD_WATER.get(family,[]),child]:
            if el is None:continue
            for prop in ('IsLava','CliffShoreline','BeachShoreline'):
                if el.find(prop)is not None:values[prop]=el.find(prop).get('value')
            for prop in ('Height','Color','UvRate','Specularity'):
                node=el.find(f'State[@index="0"]/{prop}')
                if node is not None:values[prop]=node.get('value')
        result.append(dict(id=key,family=family,rectangles=len(rects),
                           lava=values.get('IsLava')=='1',state0=values))
    return result

def survey(name):
    a=read_layers(name,require_sync=False)
    paint=resolve_tiles([n for n in a.slots if n],io.catalog,{})
    rows={r['name']:r for r in paint}
    n_blocks=np.bincount(a.blocks.ravel()).tolist()
    planes=a.mask.reshape(8,a.h//8,64,a.w//8,64).transpose(1,3,0,2,4)
    use=[]
    for block in range(a.sets):
        active=planes[a.blocks==block]
        hits=(active>0).sum(axis=(0,2,3))
        totals=active.sum(axis=(0,2,3))
        for idx in range(8):
            key=a.slots[block*8+idx]
            tile=io.catalog['tiles'].get(key,{})
            use.append(dict(slot=idx,palette=block,id=key,pixels=int(hits[idx]),mass=int(totals[idx]),
                            terrain=rows.get(key),color=tile.get('Texture',{}).get('path'),
                            normal=tile.get('Normalmap',{}).get('path')))
    changed=[i for i in range(8)if a.sets>1 and
             (use[i]['color'],use[i]['normal'])!=(use[i+8]['color'],use[i+8]['normal'])]
    blend_hist=np.bincount(np.count_nonzero(a.mask,axis=0).ravel(),minlength=9).tolist()
    cliffs=np.bincount(a.cid[a.cid>=0],minlength=len(a.styles)).tolist()
    ramps=Counter(int(r.get('cid'))for r in a.ramps)
    directions=Counter(int(r.get('dir'))for r in a.ramps)
    shapes=Counter(o.get('name')for o in a.z.findall('cliffDoodadList/*'))
    materials=[dict(**cliff_meta(key),cells=cliffs[i],ramps=ramps[i])for i,key in enumerate(a.styles)]
    uv=Counter(str(m.get('layers',{}).get('diffuse',{}).get('uv','?'))for m in materials if m['cells']or m['ramps'])
    objects=ET.parse(locate(a.folder+'/objects'))
    counts=Counter(o.get('Type','')for o in objects.iter('ObjectDoodad'))
    cues={k:{key:n for key,n in counts.items()if pattern.search(key)}
          for k,pattern in REGEX.items()}
    cues['关联模型有自发光纹理']={key:n for key,n in counts.items()if emissive(key)}
    cues={k:v for k,v in cues.items()if v}
    fluid=water_info(a)
    scatter=(len(a.read('t3fluffdoodad'))-28)//9
    families=sorted({f['model']for tile in a.slots if tile for f in io.catalog['tiles'][tile]['foliage']})
    has_lava=any(p['lava']for p in fluid)
    has_water=any(not p['lava']for p in fluid)
    flags={
        '八层单组':a.sets==1 and ''not in a.slots, '双组八层':a.sets==2, '空槽且零权重':''in a.slots,
        '同步层与编辑分区冲突':bool(a.sync_differences),'四层及以上同时混合':sum(blend_hist[4:])>0,
        '三套实际崖皮':sum(bool(c)for c in cliffs)==3,
        '正交坡肩':any(d<4 for d in directions),'斜向坡肩':any(d>=4 for d in directions),
        '地形嵌件':bool(shapes),'三向投影崖面':'18'in uv,'常规 UV 崖面':'0'in uv,
        '不透明崖皮':any(m.get('blend')==0 for m in materials if m['cells']),
        '自发光崖皮':any('emissive'in m.get('layers',{})for m in materials if m['cells']),
        '非熔岩液面':has_water,'熔岩液面':has_lava,'多液体 ID':len(fluid)>1,
        '散布锚点':scatter>0,'候选地被族不唯一':len(families)>1 and scatter>0,
        '多光照预设':False,'缺少留雪标签':any(r['source']=='unassigned'for r in paint),
        '边长超过 248':max(a.w,a.h)>248,
    }
    lightpath=a.folder+'/base.sc2data/gamedata/lightdata.xml'
    lights=[el.get('id')for el in ET.parse(locate(lightpath)).iter('CLight')if el.get('id')] if lightpath in io.index else []
    flags['多光照预设']=len(lights)>1
    features=[k for k,v in flags.items()if v]+list(cues)
    return dict(scene=name,source=a.folder,tileset=a.z.get('tileSet'),size=[a.w,a.h],paletteBlocks=n_blocks,
                activeSlots=use,changedSlots=changed,maskTexelsByBlendCount=blend_hist,
                syncVersion=a.sync,syncDifferences=a.sync_differences,cliffSources=materials,
                rampsByDirection=directions,terrainObjects=shapes,liquids=fluid,scatterAnchors=scatter,
                candidateScatterFamilies=families,mapLightIDs=lights,objectSignals=cues,features=features)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    stage_maps(MAPS,('t3terrain.xml',))
    names=[key for key,path in MAPS.items() if any(t.get('name')for t in ET.parse(locate(path+'/t3terrain.xml')).findall('heightMap/textureList/*'))]
    stage_maps(names)
    maps=[survey(k)for k in names]
    effects=defaultdict(list)
    for m in maps:
        for tag in m['features']:effects[tag].append(m['scene'])
    rows=sorted(effects,key=lambda t:(t in REGEX or t=='关联模型有自发光纹理',t))
    (OUT/'scenes.json').write_text(json.dumps(maps,ensure_ascii=False,indent=2)+'\n')
    (OUT/'features.json').write_text(json.dumps({t:effects[t]for t in rows},ensure_ascii=False,indent=2)+'\n')
    with (OUT/'coverage.csv').open('w',encoding='utf-8-sig',newline='')as f:
        writer=csv.writer(f)
        writer.writerow(['地图','地貌','尺寸','有效块','权重非零层数','同时混合峰值','按 cid 崖块','坡道','熔岩/水体','地形物件','散布锚点',*rows,'归档路径'])
        for m in maps:
            writer.writerow([m['scene'],m['tileset'],'×'.join(map(str,m['size'])),' / '.join(map(str,m['paletteBlocks'])),
                sum(int(t['pixels']>0)for t in m['activeSlots']),max(i for i,c in enumerate(m['maskTexelsByBlendCount'])if c),
                ' / '.join(str(t['cells'])for t in m['cliffSources']),sum(m['rampsByDirection'].values()),
                ' / '.join(('熔岩 'if w['lava']else '液面 ')+w['id']for w in m['liquids']),
                sum(m['terrainObjects'].values()),m['scatterAnchors'],*[int(k in m['features'])for k in rows],m['source']])
    # Presence in a benchmark's source files is not renderer acceptance.
    sites=['ttosh02','zexpedition01','thanson02','tzeratul01','ptaldarim02','zchar03']
    followups=['zchar02','tarcade','ppurifier02','paiur04','zzerus03','zexpedition02']
    with (OUT/'benchmarks.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['输入信号','有此信号的地图数','证据类别','首组六图命中','补充样本命中','实机验收'])
        for key in rows:
            basis='对象类型词项'if key in REGEX else '家族纹理元数据'if key=='关联模型有自发光纹理' else '地图或配置数据'
            writer.writerow([key,len(effects[key]),basis,' / '.join(k for k in sites if k in effects[key]),
                            ' / '.join(k for k in followups if k in effects[key]),'需查对应实机记录'])
    print(len(maps),'scenes',len(rows),'signals')
    print({t:len(effects[t])for t in rows})

if __name__=='__main__':main()

