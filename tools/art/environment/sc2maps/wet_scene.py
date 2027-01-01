"""PLACEHOLDER_SC2. Static water scenes assembled from the supplied local CWater data.

The caller keeps ownership of geometry, material binding, compression and
publication. Resolve only water IDs referenced by this map; the editor also
saves unused presets. Every height is in the same datum as the exported bed.
"""
from types import SimpleNamespace
from pathlib import Path
from xml.etree import ElementTree as ET
import copy
import math
import struct
import tempfile
import numpy as np
from source_io import ROOT, index, vector


def _rectangles(a, payload, precision, samples):
    """Canonicalise only when all three downstream lattices agree.

    Small export drift can survive in float32 rectangle endpoints. Projection
    to the nearest half-cell must reproduce BOTH the existing contact sampler's
    floor index and the scene's rounded packed coordinate. Keep the raw and
    canonical values for review and leave the archive untouched.
    """
    if len(payload)<=32 or (len(payload)-32)%56:
        raise ValueError('Missing or incomplete t3Water records')
    if struct.unpack_from('<I',payload,8)[0]!=(len(payload)-32)//56:
        raise ValueError('Inconsistent t3Water record count')
    corrected=bytearray(payload[:32])
    rows=[];changes=[]
    for i,(key,*coords) in enumerate(struct.iter_unpack('<40s4f',payload[32:])):
        name=key.partition(b'\0')[0].decode()
        x,y,X,Y=coords
        if not (name and all(map(math.isfinite,coords)) and x<X and y<Y):
            raise ValueError('Unsupported water rectangle')
        rounded=[round(v*2)*.5 for v in coords]
        for original,canonical in zip(coords,rounded):
            if (round(original*precision)!=round(canonical*precision) or
                    int(original*samples)!=int(canonical*samples)):
                raise ValueError('Water coordinate changes packed geometry or shore index')
        # An editor may retain a rectangle beyond a resized terrain. Validate
        # the original half-grid encoding above, then intersect its footprint
        # with the field. Only positive area can produce a surface or a bank.
        x,y,X,Y=rounded
        clipped=[max(0.,x),max(0.,y),min(float(a.w),X),min(float(a.h),Y)]
        x,y,X,Y=clipped
        if X<=x or Y<=y:
            changes.append(dict(index=i,pool=name,source=coords,canonical=None,reason='outside'))
            continue
        if not (0<=x<X<=a.w and 0<=y<Y<=a.h and all((v*2).is_integer() for v in clipped)):
            raise ValueError('Unsupported water rectangle')
        if clipped!=coords:
            changes.append(dict(index=i,pool=name,source=coords,canonical=clipped,
                                reason='clipped' if clipped!=rounded else 'rounded'))
        corrected.extend(struct.pack('<40s4f',key,*clipped))
        rows.append((name,clipped))
    if not rows:raise ValueError('No water intersects the terrain')
    struct.pack_into('<I',corrected,8,len(rows))
    return rows,changes,bytes(corrected)


def _mod_stack(a):
    campaign=a.spec['source'].split('/')[1].split('.')[0]
    mods=['liberty']
    if campaign in ('swarm','void'):mods.append('swarm')
    if campaign=='void':mods.append('void')
    return mods


def _terrain_lighting(a,report):
    # Resolve only terrain inputs used by native_terrain.palette. Runtime
    # colours, exposure and weather remain under stage control.
    path='base.sc2data/gamedata/lightdata.xml'
    folder=a.ref/'sc2-placeholder/raw/mods'
    docs=[(mod,ET.parse(folder/(mod+'.sc2mod')/path)) for mod in ['core',*_mod_stack(a)]]
    if a.spec['source']+'/'+path in index:docs.append(('map',ET.fromstring(a.read(path))))
    def chain(name,visited):
        if name in visited:raise ValueError('Circular CLight ancestry '+name)
        nodes=[(mod,n) for mod,doc in docs for n in doc.findall('CLight') if n.get('id')==name]
        if not nodes:raise ValueError('No CLight definition for '+name)
        parent=next((n.get('parent') for _,n in reversed(nodes) if n.get('parent')),None)
        return (chain(parent,visited+[name]) if parent else [])+nodes
    fields={};origin={}
    for mod,node in chain(a.spec['light'],[]):
        tod=node.find('ToDInfoArray[@index="0"]')
        if tod is None:continue
        for key in ('TerrainSpecularExp','TerrainHDRSpecular'):
            el=tod.find(f'Param[@index="{key}"]')
            if el is not None:
                fields[key]=el.get('value')
                origin[key]=mod
        sun=tod.find('DirectionalLight[@index="Key"]')
        if sun is not None:
            direction=sun.get('Direction')
            if sun.find('Direction') is not None:direction=sun.find('Direction').get('value')
            if direction:
                fields['Direction']=direction
                origin['Direction']=mod
    if len(fields)!=3 or any(not v for v in fields.values()):
        raise ValueError('Incomplete source terrain light '+a.spec['light'])
    light=ET.Element('ToDInfoArray',index='0')
    ET.SubElement(light,'DirectionalLight',index='Key',Direction=fields.pop('Direction'))
    for key,value in fields.items():ET.SubElement(light,'Param',index=key,value=value)
    report['lightSource']=origin['Direction']
    report['lightFields']=origin
    return light


def _water_states(a, rectangles, dz):
    """Resolve authored states separately from shoreline art.

    Sharing the beach and cliff emitters does not imply sharing the body
    colour, the shadows or the floating plants of the shoreline donor.
    """
    path='base.sc2data/gamedata/waterdata.xml'
    mods=a.ref/'sc2-placeholder/raw/mods'
    core=ET.parse(mods/'core.sc2mod'/path).find('CWater[@default="1"]')
    documents=[ET.parse(mods/(mod+'.sc2mod')/path) for mod in _mod_stack(a)]
    if a.spec['source']+'/'+path in index:documents.append(ET.fromstring(a.read(path)))
    donor=documents[0].find('CWater[@id="BelShir"]')
    keys=('BeachShoreline','CliffShoreline','IsLava','TextureKey','ReceiveShadows')
    # Resolve explicit shoreline CModel bindings using the same ordered
    # mod stack as CWater. Empty keys mean no emitter. Both sides may refer
    # to the same M3; do not substitute another map's foam for an empty key.
    model_catalogs=[]
    def shore_path(key):
        if not key:return None
        if not model_catalogs:
            models=path.replace('waterdata.xml','modeldata.xml')
            for mod in _mod_stack(a):
                model_catalogs.append(ET.parse(mods/(mod+'.sc2mod')/models))
            if a.spec['source']+'/'+models in index:
                from source_io import stage
                stage([a.spec['source']+'/'+models],a.spec['id']+'-shore-models')
                model_catalogs.append(ET.fromstring(a.read(models)))
        for doc in reversed(model_catalogs):
            rows=[el.find('Model') for el in doc.findall('CModel') if el.get('id')==key]
            if not rows:continue
            if len(rows)!=1:raise ValueError('Ambiguous shoreline model '+key)
            if rows[0] is None:continue
            source=rows[0].get('value','').replace(chr(92),'/').lower()
            asset=a.mesh.paths.get(source)
            if asset in index and source.startswith('assets/water/shorelines/') and source.endswith('.m3'):
                return asset
            raise ValueError('Unsupported shoreline model '+key)
        raise ValueError('Missing shoreline model '+key)
    def resolve(name, stack):
        if name in stack:raise ValueError('Circular CWater ancestry '+name)
        nodes=[n for doc in documents for n in doc.findall('CWater') if n.get('id')==name]
        if not nodes:raise ValueError('No CWater definition for '+name)
        parent=next((n.get('parent') for n in reversed(nodes) if n.get('parent')),None)
        if parent:
            props,states,chain=resolve(parent,stack+[name])
        else:
            props={k:core.find(k).get('value')for k in keys}
            props['pads']=False
            states={};chain=[]
        for node in nodes:
            for key in keys:
                attr=node.find(key)
                if attr is not None:props[key]=attr.get('value')
            if node.find('Doodads') is not None:
                if node is not donor:raise ValueError('Unrecognised floating object binding '+name)
                props['pads']=True
            for key in ('ScrollVectors','TilingFreq','CausticsFPS','CausticsTilingFreq'):
                if node.find(key) is not None:raise ValueError('Map needs an additional CWater binding for '+key)
            # Unnumbered sibling records follow the preceding array index.
            # Only state zero is the pre-trigger snapshot. Alternate states
            # are recorded separately, never merged into the initial water.
            slot=-1
            seen=set()
            for state in node.findall('State'):
                slot=int(state.get('index',slot+1))
                if slot<0 or slot in seen or state.get('removed')=='1':
                    raise ValueError('Invalid CWater state '+name)
                seen.add(slot)
                params=states.setdefault(slot,{})
                params.update({k:v for k,v in state.items() if k!='index'})
                params.update({p.tag:p.get('value') for p in state})
        return props,states,chain+[name]

    catalog=ET.Element('Catalog')
    bindings=[]
    for name in dict.fromkeys(name for name,_ in rectangles):
        props,states,chain=resolve(name,[])
        params={k:v for k,v in states.get(0,{}).items() if k!='Name'}
        pair=[props[k] for k in keys[:2]]
        files=[shore_path(mid) for mid in pair]
        if props['IsLava']!='0' or props['TextureKey']!=core.find('TextureKey').get('value'):
            raise ValueError('Unsupported liquid material '+name)
        if props['ReceiveShadows'] not in ('0','1'):raise ValueError('Invalid shadow flag')
        if 'Height' not in params:raise ValueError('No explicit native pool height for '+name)
        params['Height']=str(float(params['Height'])+dz)
        # native_water starts with core state. Supply the entire effective
        # state explicitly, without inheriting the coastal donor's colours.
        node=ET.SubElement(catalog,'CWater',id=name)
        state=ET.SubElement(node,'State',index='0')
        for key,value in params.items():
            ET.SubElement(state,key,value=value)
        bindings.append(dict(chain=chain,shoreModels=pair,shoreFiles=files,pads=props['pads'],
                             receiveShadow=props['ReceiveShadows']=='1',initialState=0,
                             alternateStates={slot:p for slot,p in states.items() if slot!=0}))
    return catalog,bindings


def water_prepare(a, pk, report):
    precision=pk.SCALE*pk.head.get('precision',8)
    rectangles,changes,payload=_rectangles(a,a.read('t3water'),precision,pk.native_water.SAMPLES)
    states,bindings_by_pool=_water_states(a,rectangles,report['heightShift'])
    # Present the common water encoder with a normalised catalog in a private
    # temporary directory. No source material or shared cache is rewritten.
    work = ROOT/'.work/terrain-wet'
    work.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=work) as temp:
        folder = Path(temp)
        file = folder/'base.sc2data/gamedata/waterdata.xml'
        file.parent.mkdir(parents=True)
        ET.ElementTree(states).write(file,encoding='utf-8',xml_declaration=True)
        (folder/'t3water').write_bytes(payload)
        view = copy.copy(a)
        view.split = vector
        view.data = folder
        view.shore_bindings = bindings_by_pool
        view.ambient_candidates=set(report.get('deferredEffects',{}))
        view.files = {**dict.fromkeys(pk.native_water.WATER_OBJECTS,()), **a.files}
        bindings = SimpleNamespace(**vars(pk))
        # Each archive stages a different set of emitters. Concurrent
        # exporters must not overwrite another map's input manifest.
        bindings.ROOT = work/a.spec['id']
        bindings.art = view
        coast = pk.native_water.prepare(bindings)

    for pool,record in zip(coast['pools'],bindings_by_pool,strict=True):
        models=[coast['shoreModels'].index(path) if path else None for path in record['shoreFiles']]
        pool.update(shoreline=any(record['shoreFiles']),receiveShadow=record['receiveShadow'],floatingPads=record['pads'])
        if models[0]!=models[1]:pool['shorePair']=models
        elif models[0] is not None:pool['shoreModel']=models[0]
    for obj in coast['objects']:
        kind=obj['kind']
        if kind in report.get('deferredEffects',{}):
            report['deferredEffects'][kind]-=1
            if not report['deferredEffects'][kind]:del report['deferredEffects'][kind]
            placed=report.setdefault('ambientPoolEffects',{})
            placed[kind]=placed.get(kind,0)+1
    if not any(record['pads'] for record in bindings_by_pool):
        coast.update(lily=[],pads=[],pad={'Density':0.})
    # Use the same half-cell height lattice for simulation and water rendering.
    # -1.5 is the existing dry-map sentinel, yielding -256 world units.
    plane = np.full((2*a.h+1,2*a.w+1),-1.5,dtype='<f4')
    for pool in coast['pools']:
        if not math.isfinite(pool['Height']) or pool['Height']<=-1.5:
            raise ValueError('Unsupported water elevation')
        for x,y,X,Y in pool['rects']:
            patch = plane[round(2*y):round(2*Y)+1,round(2*x):round(2*X)+1]
            np.maximum(patch,pool['Height'],out=patch)
    a.water_plane = plane
    report['water'] = dict(family='CWater static snapshot',rectangles=len(rectangles),bindings=bindings_by_pool,
        sourceRectangles=(len(a.read('t3water'))-32)//56,normalized=changes,packedUnitsPerCell=precision,shoreSamplesPerCell=pk.native_water.SAMPLES,
        pools=[dict(name=n.get('id'),height=p['Height'],color=p['Color'],shore=p['shoreline'])
               for n,p in zip(states,coast['pools'],strict=True)],
        caustics=coast['caustics']['count'])
    return coast


def height_shift(a):
    # Source heights and model placements are absolute. The shared encoder
    # recentres the lower cliff tier to 8. Translate water and absolute objects
    # by exactly that same amount, leaving relative-height doodads unchanged.
    data = a.s['z'].find('vertData')
    top = np.frombuffer(a.read('t3heightmap'),'<u2',offset=32).reshape(a.h+1,a.w+1,3)[:,:,0]
    zero = float(np.median(top))*float(data.get('quantizeScale'))-float(data.get('quantizeBias'))
    return float(data.get('standardHeight'))-zero


def inspect_wet(a):
    # Use the same endpoint and CWater ancestry checks as the real encoder.
    # No geometry or simulated units are created in this pass.
    import native_water
    dz=height_shift(a)
    rectangles,changes,_=_rectangles(a,a.read('t3water'),32*8,native_water.SAMPLES)
    states,bindings=_water_states(a,rectangles,dz)
    return dict(heightShift=dz,rectangles=len(rectangles),sourceRectangles=(len(a.read('t3water'))-32)//56,normalized=changes,bindings=bindings,
                pools=[dict(name=v.get('id'),height=float(v.find('State/Height').get('value')))for v in states])


def convert_wet(a, report):
    from convert import encode_scene
    if a.spec.get('waterAdapter') != 'belshir':
        raise ValueError('Unrecognised water adapter')
    dz = height_shift(a)
    report['heightShift'] = dz
    scene = copy.copy(a)
    scene.obj = copy.deepcopy(a.obj)
    for item in scene.obj.iter('ObjectDoodad'):
        if item.find('Flag[@Index="HeightAbsolute"][@Value="1"]') is None:
            continue
        x,y,z = item.get('Position').split(',')
        item.set('Position',','.join([x,y,str(float(z)+dz)]))
    scene.light=_terrain_lighting(a,report)
    encode_scene(scene,report,water_prepare)
