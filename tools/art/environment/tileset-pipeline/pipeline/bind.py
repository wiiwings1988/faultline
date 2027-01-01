"""Bind an immutable atlas entry to a shared, data-only tileset. No game registration."""
from pathlib import Path
import sys,json,re,hashlib,csv,os,subprocess,argparse
from collections import Counter
from xml.etree import ElementTree as ET
HERE=Path(__file__).resolve().parent
def read(path):return json.loads(path.read_text())
def save(path,data):
    path.parent.mkdir(exist_ok=True,parents=True)
    new=path.with_suffix(path.suffix+'.tmp')
    new.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    new.replace(path)
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest() if f.is_file() else None

class Library:
    def __init__(self,client,atlas,plan=HERE/'jobs.json'):
        self.client=client.resolve()
        if (self.client/'.git').exists() or (self.client/'.tileset-build').read_text().strip()!='isolated-tileset-v1':
            raise ValueError('Use a marked isolated build root')
        for sub in ['assets','tools','src','.work','out']:
            if not (self.client/sub).resolve().is_relative_to(self.client):raise ValueError('External write tree '+sub)
        self.atlas=atlas.resolve();self.tools=self.client/'tools/art/environment'
        self.defaults=read(HERE/'defaults.json')
        sets=[(p,read(p))for p in sorted((HERE/'sets').glob('*.json'))]
        self.sets={(x['game'],x['tileset']):(p,x)for p,x in sets}
        if len(self.sets)!=len(sets):raise ValueError('Duplicate tileset definition')
        self.jobs=read(plan);ids=set();refs=set()
        for job in self.jobs:
            if set(job)!={'id','record','game','title'}:raise ValueError('Job can only specify identity and display title')
            if not re.fullmatch(r'[a-z][a-z0-9-]{1,39}',job['id']) or job['id'] in ids or job['game'] not in ('SC2','WC3'):raise ValueError('Invalid or duplicate id')
            ids.add(job['id'])
            if (job['game'],job['record']) in refs:raise ValueError('Duplicate source')
            refs.add((job['game'],job['record']))
        self.rows={};self.catalog={}
        for game,short in [('SC2','sc'),('WC3','wc')]:
            if not any(j['game']==game for j in self.jobs):continue
            self.rows[game]={m['id']:m for m in read(self.atlas/(short+'-maps.json'))['maps']}
            self.catalog[game]=read(self.atlas/(short+'-library.json'))
    def profile(self,game,ident):
        return self.tools/('sc2maps' if game=='SC2' else 'wc3maps')/'profiles'/(ident+'.json')
    def resolve(self,job):
        g=job['game'];m=self.rows[g][job['record']];k=m['tileset'];source=m['source']
        profile,cfg=self.sets[g,k]
        native=next(t for t in self.catalog[g]['sets'] if t['id']==k)
        w,h=m['w'],m['h']
        spec=dict(id=job['id'],title=job['title'],tileset=k,views=[['center','中央',w/2,h/2],['west','西部',w*.25,h/2],['east','东部',w*.75,h/2],['north','北部',w/2,h*.75],['south','南部',w/2,h*.25]])
        receipt=dict(id=job['id'],record=job['record'],game=g,tileset=k,source=source,config=profile.name,configSHA256=sha(profile),
                     defaultsSHA256=sha(HERE/'defaults.json'),nativeOrder=native['tiles'],sourceOrder=m['ground'],size=[w,h])
        if g=='WC3':
            if sha(self.client/'map/wc3'/source)!=m['sha256']:raise ValueError('W3X source digest mismatch')
            lib=self.catalog[g];roles={};extra=[]
            for tag in m['ground']:
                if tag in cfg['roles']:roles[tag]=cfg['roles'][tag]
                elif cfg['allowCatalogMaterials']:
                    name=lib['tiles'][tag]['comment']
                    roles[tag]=self.defaults['groundByName'][name]
                    extra.append(dict(id=tag,source='Terrain.slk',semantic=name,role=roles[tag],vertices=m['groundUsage'].get(tag,0)))
                else:raise ValueError('Unknown terrain role '+tag)
            refs=[lib['cliffs'].get(t)for t in m['cliffs']]
            # Preserve empty palette indices, even if they are in the middle.
            spec.update(map=source,revision='01',ground=roles,
                        cliffCaps=[r['cap'] if r else None for r in refs],
                        cliffSkins=[int(r['texFile'].removeprefix('Cliff')) if r else None for r in refs])
            spec['views'].insert(0,['base','初始基地'])
            receipt.update(mapSHA256=m['sha256'],extra=extra,cliffIDs=m['cliffs'],sourceStarts=m['startCount'])
        else:
            sys.path.insert(0,str(self.tools/'sc2maps'))
            from source_io import stage,locate
            from finishes import resolve_tiles
            from source_io import catalog
            if len(m['ground'])!=8:raise ValueError('This job requires a multi-bank or nonstandard adapter')
            detail=read(self.atlas.parent/m['detail'])
            file=source+'/objects';stage([source+'/'+part for part in detail['files']],spec['id']+'-identity')
            for attr in detail['files']:
                if sha(locate(source+'/'+attr))!=detail['files'][attr]['sha256']:raise ValueError('Map source digest mismatch '+attr)
            objects=ET.parse(locate(file))
            def number(el):
                found=re.findall(r'\d+',el.get('Name',''))
                return int(found[-1]) if found else 999999
            seats=sorted(objects.findall("ObjectPoint[@Type='StartLoc']"),key=number)
            if len(seats)<2 or number(seats[0])==number(seats[1]):raise ValueError('Unresolved source seats')
            starts=[list(map(float,x.get('Position').split(',')[:2])) for x in seats[:2]]
            types=Counter(o.get('Type')for o in objects.iter('ObjectDoodad'))
            units={o.get('UnitType','')for o in objects.iter('ObjectUnit')}
            def extra(typ,base):
                return sorted(v for v in units if v not in base and v.endswith(tuple(self.defaults['resourceFamilies'][typ])))
            weather=sorted(t for t in types if t in self.defaults['effects'] or t.startswith(tuple(self.defaults['effectPrefixes'])))
            editor=sorted(t for t in types if re.search(self.defaults['editorPattern'],t))
            snow={'tiles':{b:v for b,v in cfg['roleOverrides'].items() if b in m['ground']}}
            resolved=resolve_tiles(m['ground'],catalog,snow)
            if any(not row['role']for row in resolved):raise ValueError('Unassigned brush')
            spec.update(source=source,size=[w,h],sourceTitle=m['names'].get('enus',m['name']),version='01',starts=starts,
                        biome=cfg['biome'],seed=cfg['seed'],scatterScale=cfg['scatterScale'],objects=[],editorMarkers=editor,weatherObjects=weather,
                        light=native['environment']['Lighting'],snow=snow,siteEffects=cfg['siteEffects'],
                        additionalVentTypes=extra('gas',{'VespeneGeyser','Assimilator'}),additionalMineralTypes=extra('minerals',{'MineralField'}))
            if m['water']:spec['waterAdapter']='belshir'
            spec['views'].insert(0,['base','初始基地',*starts[0]])
            receipt.update(originFiles=detail['files'],originalSeats=[{'name':v.get('Name'),'position':v.get('Position')}for v in seats],
                           sourceStarts=starts,roles=resolved,editor=editor,weather=weather,objectCount=sum(types.values()),types=types,scatter=m['scatter'])
        return spec,receipt
    def emit(self,job,output):
        spec,receipt=self.resolve(job)
        dest=self.profile(job['game'],job['id'])
        if dest.is_file():
            old=read(dest)
            if (old.get('map') or old.get('source'))!=receipt['source']:raise ValueError('Refuse to replace a different source')
        save(dest,spec)
        receipt['compiledSHA256']=sha(dest)
        save(output/(job['id']+'.binding.json'),receipt)
        save(output/(job['id']+'.generated.json'),spec)
        return spec
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',required=True,type=Path)
    parser.add_argument('--atlas',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--plan',type=Path,default=HERE/'jobs.json')
    args=parser.parse_args()
    lib=Library(args.root,args.atlas,args.plan)
    for job in lib.jobs:
        print(lib.emit(job,args.out)['id'])

