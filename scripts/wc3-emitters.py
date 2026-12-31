"""PLACEHOLDER_WC3. Local projection of fixed PRE2 layers and Reforged FX pages.
The HD CORN nodes point to compiled PopcornFX graphs. Do not interpret them
as mesh geometry or run their code. Retain only the selected numeric tracks.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import base64
import io
import json
import math
import runpy
import struct
import subprocess
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.work/wc3-vfx'
REF = ROOT / '参考'
# layer index, sheet, nominal maximum live count. The rest of each ability
# (main shape, impact and decals) remains in the existing WC effect layer.
LAYERS = {
    'AHbz': ('human/blizzard/blizzardtarget', [(0,'cold',6)]),
    'AHfs': ('human/flamestrike/flamestrikeembers', [(0,'amber',7)]),
    'AHtb': ('human/stormbolt/stormboltmissile', [(0,'volts',6)]),
    'AOeq': ('orc/earthquake/earthquaketarget', [(0,'wispy',6),(1,'grit',7)]),
    'AEer': ('nightelf/entanglingroots/entanglingrootstarget', [(0,'leaves',6)]),
    'AEsf': ('nightelf/starfall/starfalltarget', [(2,'flash',7)]),
    'AUdc': ('undead/deathcoil/deathcoilmissile', [(0,'dust',6)]),
    'AUfn': ('undead/frostnova/frostnovatarget', [(3,'cold',7)]),
    'Arai': ('undead/raiseskeletonwarrior/raiseskeleton', [(0,'flash',6)]),
    'plague': ('units/undead/plaguecloud/plaguecloud', [(0,'dust',18)]),
}
EXTRA = {
    'amber': ('flare/flareamber_bw_4x2','plague'),
    'wispy': ('smoke/smoke_wispy_soft_2x2','AOeq'),
    'grit': ('misc/rockdebris_3x3','AOeq'),
    'volts': ('electricity/elecsparks_bw_2x2','AHtb'),
    'healSimple': ('flare/flaresimple_bw','healTarget'),
    'healFlare': ('flare/flare_bw','healTarget'),
}

def particle_layers(blob):
    if blob[:4] != b'MDLX':
        raise ValueError('Expected MDLX')
    pos = 4
    while pos < len(blob):
        tag, length = struct.unpack_from('<4sI',blob,pos)
        pos += 8
        end = pos+length
        if end>len(blob):
            raise ValueError('Truncated MDX chunk')
        if tag == b'PRE2':
            while pos<end:
                size,node = struct.unpack_from('<II',blob,pos)
                offset = pos+4+node
                if node<96 or offset+171>pos+size or pos+size>end:
                    raise ValueError('Invalid particle emitter')
                velocity,variance,angle,gravity,life,rate,width,length = struct.unpack_from('<8f',blob,offset)
                split, = struct.unpack_from('<f',blob,offset+52)
                colors=struct.unpack_from('<9f',blob,offset+56)
                alpha=struct.unpack_from('3B',blob,offset+92)
                scale=struct.unpack_from('<3f',blob,offset+95)
                if not all(map(math.isfinite,[velocity,variance,angle,gravity,life,rate,width,length,split,*scale,*colors])):
                    raise ValueError('Non-finite emitter')
                yield dict(life=life, rate=rate, speed=velocity*.375, variance=variance,
                           spread=math.radians(angle), gravity=gravity*.375,
                           width=width*.375, length=length*.375, split=split,
                           alpha=[v/255 for v in alpha], size=[v*.375 for v in scale],
                           brightness=[max(colors[i:i+3]) for i in (0,3,6)])
                pos+=size
        pos=end


def moon_well_heal(blob):
    # Ambt.Specialart = HealTarget. Sample the native emitter windows and
    # rate tracks offline. They use both constant and cubic interpolation.
    def keys(tag, offset=0):
        pos=blob.index(tag,offset)+4
        count,mode,_=struct.unpack_from('<IIi',blob,pos)
        fmt='<Ifff' if mode>1 else '<If'
        return [struct.unpack_from(fmt,blob,pos+12+i*struct.calcsize(fmt)) for i in range(count)]
    layers=list(particle_layers(blob))
    start=blob.index(b'PRE2')+8
    for layer in layers:
        visibility=keys(b'KP2V',start)
        on=next(ms for ms,active in visibility if active)
        off=next(ms for ms,active in visibility if ms>on and not active)
        a,b=keys(b'KP2E',start)
        # Integrate to fixed birth times, rather than emitting per render frame.
        born=[]
        credit=1
        for ms in range(on,off):
            if credit>=1:
                born.append(ms/1000)
                credit-=1
            rate=a[1]
            if len(a)==4:
                t=max(0,min(1,(ms-a[0])/(b[0]-a[0])))
                u=1-t
                rate=u**3*a[1]+3*t*u*u*a[3]+3*t*t*u*b[2]+t**3*b[1]
            credit+=rate/1000
        layer['born']=born
        start+=struct.unpack_from('<I',blob,start)[0]
    return dict(layers=layers,glow=[[ms/1000,value] for ms,value in keys(b'KMTA')])

# One restrained accent layer per compatible projectile. These are fixed
# numeric tracks of the supplied SD MDX. Sheet selection and caps are local
# art direction; the Reforged CORN graph is never executed or impersonated.
WEAPON_LAYERS = {
    "orbofdeath":(0,"whisp"), "ancientprotector":(0,"grit"),
    "banshee":(0,"whisp"), "battroll":(0,"amber"), "bloodelf":(0,"amber"),
    "cannontower":(0,"wispy"), "chimaeralightning":(0,"volts"),
    "demolisher":(1,"grit"), "demonhunter":(2,"whisp"), "dragonhawk":(0,"flash"),
    "faeriedragon":(1,"whisp"), "farseer":(0,"volts"), "fireball":(0,"flame"),
    "frostwyrm":(0,"cold"), "gargoyle":(1,"whisp"), "glaive":(1,"flash"),
    "gryphonrider":(0,"volts"), "keepergrove":(0,"leaves"), "lich":(0,"cold"),
    "locust":(0,"dust"), "meatwagon":(0,"dust"), "moonpriestess":(0,"flash"),
    "mortar":(1,"wispy"), "necromancer":(0,"whisp"), "phoenix_":(1,"amber"),
    "priest":(0,"flash"), "rocket":(0,"wispy"), "serpentward":(0,"amber"),
    "skeletalmage":(0,"whisp"), "sorceress":(0,"flash"),
    "spiritofvengeance":(0,"whisp"), "vengeance":(0,"whisp"),
    "waterelemental":(0,"cold"), "witchdoctor":(0,"whisp"), "zigguratfrost":(0,"cold"),
}

def weapon_sources():
    catalog=runpy.run_path(str(ROOT/'scripts/wc3-catalog.py'))
    bindings={}
    for code,unit in catalog['melee_units']().items():
        if unit['race'] not in catalog['BASES'] or code=='ndfl':
            continue
        for weapon in unit['weapons']:
            mdx=weapon.get('missileSdMdxCasc')
            if not mdx or weapon['weaponType'] in ('instant','normal') or weapon['missileSpeed']<=0:
                continue
            name=Path(mdx).stem.removesuffix('missile')
            if name in WEAPON_LAYERS:
                bindings[code+':'+str(weapon['slot'])]=(mdx,name)
    return bindings

def main():
    keys=json.loads((CACHE/'sheets.json').read_text())
    prefix='war3.w3mod:'
    hd=prefix+'_hd.w3mod:'
    sources={k:('' if path.startswith('units/') else 'abilities/spells/')+path for k,(path,_) in LAYERS.items()}
    sources['healTarget']='abilities/spells/human/heal/healtarget'
    textures={k:hd+'textures/fx/'+path+'.dds' for k,(path,_) in EXTRA.items()}
    files=[prefix+p+'.mdx' for p in sources.values()]+list(textures.values())
    files+=list({hd+sources[effect]+'.pkb' for _,effect in EXTRA.values()})
    weapons=weapon_sources()
    files.extend(sorted({mdx for mdx,_ in weapons.values()}))
    with TemporaryDirectory(dir=CACHE) as tmp:
        path=Path(tmp)
        manifest=path/'files.txt'
        manifest.write_text('\n'.join(sorted(files))+'\n')
        subprocess.run([REF/'tools/casc_tool','batch',REF/'wc3-casc',manifest,path],check=True,stdout=subprocess.DEVNULL)
        specs={}
        for name,(_,chosen) in LAYERS.items():
            layers=list(particle_layers((path/(prefix+sources[name]+'.mdx')).read_bytes()))
            specs[name]=[]
            for index,sheet,count in chosen:
                layer=layers[index]
                if layer['rate']<=0 or layer['life']<=0:
                    raise ValueError('Expected a constant-rate layer for '+name)
                specs[name].append(dict(**layer,sheet=sheet,limit=count))
        accents={}
        for binding,(mdx,name) in weapons.items():
            index,sheet=WEAPON_LAYERS[name]
            layer=list(particle_layers((path/mdx).read_bytes()))[index]
            if layer['life']<=0 or layer['rate']<=0 or max(layer['size'])<=0:
                raise ValueError('Missing weapon emitter: '+binding)
            accents[binding]=[dict(**layer,sheet=sheet,limit=5)]
        # Append pages to the existing atlas. Brush computes the row count
        # from the keys. Existing cells keep their order and resolution.
        size=384
        atlas=Image.new('RGBA',(size*4,size*math.ceil((len(keys)+len(EXTRA))/4)))
        with Image.open(CACHE/'effects.webp') as old:
            atlas.paste(old,(0,0))
        for key,(texture,effect) in EXTRA.items():
            graph=(path/(hd+sources[effect]+'.pkb')).read_bytes().lower()
            if (texture+'.tif').encode() not in graph:
                raise ValueError('Missing HD texture binding for '+key)
            with Image.open(path/textures[key]) as image:
                atlas.paste(image.convert('RGBA').resize((size,size),Image.Resampling.LANCZOS),
                            (len(keys)%4*size,len(keys)//4*size))
            keys.append(key)
        data=io.BytesIO()
        atlas.save(data,'WEBP',quality=97)
        payload=dict(keys=keys,emitters=specs,weapons=accents,url='data:image/webp;base64,'+base64.b64encode(data.getvalue()).decode())
        payload['moonWellHeal']=moon_well_heal((path/(prefix+sources['healTarget']+'.mdx')).read_bytes())
        pending=path/'particles.json'
        pending.write_text(json.dumps(payload,separators=(',',':'),allow_nan=False))
        pending.replace(CACHE/'particles-v1.json')
        print('PLACEHOLDER_WC3 ·',sum(map(len,specs.values())),'PRE2 layers ·',len(EXTRA),'HD pages ·',len(accents),'weapon accents')

if __name__=='__main__':
    main()
