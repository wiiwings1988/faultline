"""PLACEHOLDER_WC3. Collect local projectile-only CORN dependencies.
The original weapon slot or AbilitySkin entry chooses the MDX. Never execute
a compiled PKB. The sizes and emission colours are presentation parameters.
"""
from pathlib import Path
import json
import re
import runpy
from tempfile import TemporaryDirectory

base=Path(__file__).parent
fx=runpy.run_path(str(base/'wc3-hero-particles.py'))
catalog=runpy.run_path(str(base/'wc3-catalog.py'))
out=fx['OUT']
# Colour image, glow and impact textures are resolved *within* each
# individual effect. Missing dependencies must not select a different spell.
profiles={
 'arrowmissile':(0xffe6bf,22,'shaft','moonpriestweapon_color'),
 'moonpriestessmissile':(0xd6eaff,25,'shaft','moonpriestweapon_color'),
 'nagacoldarrowmissile':(0x86ceff,24,'frost','moonpriestweapon_color'),
 'blackarrowmissile':(0xb16cea,17,'shadow','flaresimple01_bw'),
 'annihilationmissile':(0xa77cff,22,'void','flaresimple01_bw'),
 'lordofflamemissile':(0xff8229,19,'ember','flareamber_bw_4x2'),
 'shadowstrikemissile':(0x8ede51,15,'bolt','flaresimple01_bw'),
 'freezingbreathmissile':(0x79d1ff,30,'breath','flaresimple01_bw'),
 'chimaeraacidmissile':(0x95db38,18,'acid','liquid_bw_2x2'),
 'zigguratfrostmissile':(0x87d4ff,18,'ice','flare_bw'),
 'webmissile':(0xc0d3e2,22,'web','webmissile'),
 'phoenix_missile_mini':(0xffc54b,13,'ember','flaresimple02_bw'),
 'absorbmanabirthmissile':(0x88bcff,14,'bolt','flare_bw'),
 'devourmagicbirthmissile':(0xc58cee,14,'spirit','flaresimple_bw'),
 'spellstealmissile':(0xffd993,13,'bolt','flaresimple01_bw'),
 'orbofdeathmissile':(0xffb1f2,16,'bolt','flaresimple01_bw'),
 'avengermissile':(0xc89afa,17,'bolt','flaresimple01_bw'),
 'bansheemissile':(0xa3eadc,16,'spirit','flare_bw'),
 'bloodelfmissile':(0xff9c35,18,'ember','meteorrock_color'),
 'bloodelfspellthiefmissile':(0xffde9b,27,'blade','spellbreakerweapon_color'),
 'demonhuntermissile':(0x9efc5d,21,'ember','meteorrock_color'),
 'dragonhawkmissile':(0xffce89,14,'bolt','flare_bw'),
 'druidofthetalonmissile':(0x8ed8ff,16,'bolt','flaresimple02_bw'),
 'faeriedragonmissile':(0xe290ff,14,'bolt','flare_bw'),
 'farseermissile':(0xa6ccff,16,'lightning','elecsparks_bw_2x2'),
 'fireballmissile':(0xff942e,18,'ember','flareamber_bw_4x2'),
 'frostwyrmmissile':(0x98dbff,25,'breath','flare_bw'),
 'gargoylemissile':(0x97c4e7,13,'bolt','curve_bw'),
 'lavaspawnmissile':(0xff7523,16,'ember','flareamber_bw_4x2'),
 'lichmissile':(0x92cfff,17,'ice','flare_bw'),
 'locustmissile':(0xb0d354,10,'acid','liquid_bw_2x2'),
 'necromancermissile':(0xc994e9,16,'spirit','flaresimple01_bw'),
 'phoenix_missile':(0xffad3c,22,'ember','flaresimple02_bw'),
 'priestmissile':(0xffe49a,14,'bolt','flare_bw'),
 'serpentwardmissile':(0xff8f33,16,'bolt','flaresimple02_bw'),
 'skeletalmagemissile':(0x73c89a,13,'spirit','flaresimple_bw'),
 'sorceressmissile':(0xf6b5fa,15,'bolt','flare_bw'),
 'spiritofvengeancemissile':(0xb4b7ff,17,'bolt','flare_bw'),
 'vengeancemissile':(0x9fc6ff,14,'lightning','elecsparks_bw_2x2'),
 'waterelementalmissile':(0x88d5ff,24,'water','fb_liquid_bw_8x8'),
 'witchdoctormissile':(0xe9b85b,16,'spirit','streakbeam_bw'),
 'zigguratmissile':(0xe5b9ff,16,'bolt','flare_bw'),
}
skills='ANba ANfa ANia Afak AEsh Afrz Acor Afra Afr2 Aweb Apxf Aabs Advm Asps'.split()

def spell_anchors(art):
    """Read both the ability and the buff/effect that owns each attachment."""
    skins=catalog['parse_wc3_ini_files']([catalog['RAW']/'abilityskin.txt'])
    anchors={}
    for table in ('spells','ordinary'):
        for code,ability in art[table].items():
            for role,keys in ability['art'].items():
                source,field=role.split('.')
                if field not in ('casterart','targetart','specialart'):continue
                row=skins.get(source,{})
                label=field[:-3]+'attach'
                for i,key in enumerate(keys):
                    name=label+(str(i) if i else '')
                    slot=row.get(name+':hd',row.get(name,'')).strip().lower()
                    if slot and slot not in ('origin','-','_'):
                        anchors.setdefault(code,{})[key]=slot
    return anchors

def main():
    resolver=fx['mdx'].Wc3CascResolver()
    paths,bindings={},{}
    art=json.loads(fx['SOURCES'].read_text())
    def bind(slot,path):
        key=Path(path).stem.lower()
        if key not in profiles:return
        if paths.setdefault(key,path)!=path:raise ValueError('Conflicting projectile '+key)
        bindings[slot]='flight-'+key
    for code,unit in catalog['melee_units']().items():
        for weapon in unit['weapons']:
            path=weapon.get('missileHdMdxCasc')
            if path and weapon['weaponType'] not in ('normal','instant'):
                bind(code+':'+str(weapon['slot']),path)
    for name in skills:
        row=art['ordinary'].get(name) or art['spells'][name]
        (key,)=row['art'][name+'.missileart']
        bind(name,art['sources'][key]['hd'])
    fx['files'](paths.values())
    graphs={}
    for key,path in paths.items():
        raw=fx['birth']['chunks']((out/'source'/path).read_bytes())
        graphs[key]=[fx['graph_path'](e) for e in fx['records'](raw[b'CORN'])]
    fx['files'](set(path for names in graphs.values() for path in names))
    models={}
    for key,items in graphs.items():
        tint,size,style,main=profiles[key]
        textures={k:v for path in items for k,v in fx['resources'](path).items()}
        layers=models['flight-'+key]=[]
        def layer(role,stem):
            name=textures[stem]
            match=re.search(r'(\d)x(\d)',stem)
            cols,rows=map(int,match.groups()) if match else (1,1)
            if stem=='webmissile':cols=rows=2
            physical=role=='body' and (stem.endswith('_color') or style=='web')
            layers.append(dict(source='MISSILE',role=role,style=style,diameter=size,tint=tint,rows=rows,cols=cols,
                         imageColor=physical,mode=0 if physical or role=='smoke' else 1,tex=resolver.resolve_texture_casc(name,True)))
        def first(role,*choices):
            match=next((k for k in choices if k in textures and k!=main),None)
            if match:layer(role,match)
        layer('body',main)
        first('light','flareshot01_bw','flaresimple_bw','flaresimple01_bw','flaresimple02_bw','flare_bw','flat_glow')
        if style in ('shadow','void','ice','frost'):
            first('smoke','fb_smokeblur_bw_8x8','fb_smoke_bw_8x8')
        if style not in ('shaft','web','blade'):
            first('wake','fb_whisp_bw_8x8','fb_liquid_bw_8x8','fb_smokeblur_bw_8x8','fb_smoke_bw_8x8','flareline_bw')
        first('impact','shockwavesoft01_bw','shockwavesoft_bw','waveringsoft_bw','shockwave01_bw','cleanwavesoft_bw','cleanwavesoft01_bw')
    payload=dict(bindings=bindings,anchors=spell_anchors(art),atlas=fx['atlas'](models),models=models)
    with TemporaryDirectory(dir=out) as tmp:
        file=Path(tmp)/'projectiles.json'
        file.write_text(json.dumps(payload,separators=(',',':')))
        file.replace(out/file.name)
    print('PLACEHOLDER_WC3',len(models),'emitter missiles',len(bindings),'bindings',len(payload['atlas']['rects']),'textures')

if __name__=='__main__':main()
