"""PLACEHOLDER_WC3. Resolve the live altars and Tavern through AbilityData,
including per-level buff and effect records. No executable map content."""
from pathlib import Path
import json
import runpy
import re

models=runpy.run_path(str(Path(__file__).with_name('wc3-models.py')))
catalog=models['catalog']
OUT=models['CACHE']/'hero-art'
HD='war3.w3mod:_hd.w3mod:'
SD='war3.w3mod:'
ART=('casterart','targetart','effectart','specialart','missileart','areaeffectart')


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    raw=catalog.RAW
    skins=catalog.parse_wc3_ini_files([raw/'abilityskin.txt'])
    rows=catalog.parse_slk(raw/'abilitydata.slk')
    resolver=models['PrivateResolver']()
    units=catalog.melee_units()
    heroes={k:u['abilities']['hero'] for k,u in units.items()
            if u['isAltarHero'] or k in units['ntav']['techtree']['sellUnits']}
    sources={}
    def source(path,ability):
        name=path.strip().lower().replace(chr(92),'/')
        name=re.sub(r'\.mdl$', '.mdx', name)
        if not name.endswith('.mdx'):
            raise ValueError('Invalid model '+ability+': '+path)
        key=Path(name).stem
        if key in sources and sources[key]['path']!=name:
            key=Path(name).parent.name+'_'+key
        entry=sources.setdefault(key,dict(path=name,hd=resolver.by_lower.get(HD+name),
                                           sd=resolver.by_lower.get(SD+name),ids=[]))
        # The three Storm, Earth and Fire models moved to dedicated HD
        # directories. Only accept a unique, exact filename in this case.
        if not entry['hd'] and not entry['sd'] and ability=='ANef':
            found=[p for p in resolver.by_stem.get(Path(name).stem,[])
                   if p.startswith(HD+'units/creeps/') and p.endswith('/'+Path(name).name)]
            if len(found)==1:
                entry['hd']=found[0]
        if ability not in entry['ids']:
            entry['ids'].append(ability)
        return key

    def binding(ability):
        row=rows[ability]
        refs=[ability]
        for rank in range(1,int(row['levels'])+1):
            for field in ['BuffID','EfctID']:
                for alias in str(row.get(field+str(rank),'')).split(','):
                    if len(alias)==4 and alias not in refs:
                        refs.append(alias)
        record=dict(levels=row['levels'],art={})
        for alias in refs:
            skin=skins.get(alias,{})
            for field in ART:
                value=skin.get(field+':hd',skin.get(field))
                if not value or value in ('_','-'): continue
                keys=[source(p,ability) for p in value.split(',') if p.strip()]
                record['art'][alias+'.'+field]=keys
            if skin.get('lightningeffect'):
                record['lightning']=skin['lightningeffect'].split(',')
        return record

    spells={}
    for hero,skills in heroes.items():
        for ability in skills:
            spells[ability]=dict(hero=hero,**binding(ability))
    # Include normal, granted, neutral and alternate-form skills from the
    # same raw unit data. Never infer a skill from an actor's translated name.
    owners={}
    for k,u in units.items():
        for ability in u['abilities']['normal']:
            owners.setdefault(ability,[]).append(k)
    ordinary={}
    for ability,hosts in sorted(owners.items()):
        # Keep the exact worker and well paths owned by their dedicated packs.
        if ability in ('Ambt','Abgm','Awha'):
            ordinary[ability]=dict(owners=hosts,levels=rows[ability]['levels'],art={},dedicated=True)
            continue
        ordinary[ability]=dict(owners=hosts,**binding(ability))
    for key,ref in sources.items():
        if any(id in spells for id in ref['ids']):
            continue
        groups=[units[k]['race'].lower() for id in ref['ids'] for k in owners[id]]
        ref['group']='units-'+(groups[0] if len(set(groups))==1 else 'common')
    # Locust Swarm names its moving actor in UnitID, not in Missileart.
    locust=rows['AUls']['UnitID1']
    path=next(u for u in catalog.read_table('catalog')['units'] if u['id']==locust)['assets']['modelHdMdxCasc']
    spells['AUls']['art']['AUls.unit']=[source(path.removeprefix(HD),'AUls')]
    if len(heroes)!=24 or len(spells)!=96:
        raise ValueError('Review the altar and Tavern roster')
    payload=dict(version=2,sources=sources,spells=spells,heroes=heroes,ordinary=ordinary)
    tmp=OUT/'sources.tmp'
    tmp.write_text(json.dumps(payload,indent=1,ensure_ascii=False))
    tmp.replace(OUT/'sources.json')
    print('PLACEHOLDER_WC3 ·',len(heroes),'heroes,',len(spells),'spells,',
          sum(s['levels'] for s in spells.values()),'levels,',len(ordinary),'unit abilities,',len(sources),'effect references')


if __name__=='__main__':
    main()
