"""PLACEHOLDER_SC2. Recover non-hero ability effects from the supplied M3s.

Keep native reference models, PAR_ clocks, burst keys and original sprite
sheets outside the source tree. The arena owns trigger and lifetime policy.
"""
import base64
import gzip
from io import BytesIO
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.work/sc2-ability-art'
BASE = ROOT / '参考/sc2-placeholder/raw/mods'
fx = runpy.run_path(str(ROOT / 'scripts/sc2-worker-effects.py'))
helpers = fx['helpers']
m3io = fx['m3io']
trim = runpy.run_path(str(ROOT/'tools/sc2/build_actor_vfx_packs.py'))['trim_glb_animations_to_m3']
MODS = ('core', 'liberty', 'swarm', 'void', 'voidmulti')
WEAPON_BEAMS = {
    'ArchonAttackBeam','SentryAttackBeam','ProbeAttackBeam','MothershipAttackBeam',
    'InterceptorAttackBeam','RipFieldAttackBeam','VoidRayCenterBeam','ColossusAttackBeam',
    'LiberatorAttackBeam',
}
MODELS = """
StimpackStartImpact StimpackEndImpact GhostSnipeAttackBeam GhostSnipeAttackLaunch GhostSnipeAttackImpact
GhostEMPAttackImpactEffect KD8Charge KD8ChargeWeapon BurrowFXSmall BurrowFXMedium BurrowFXLarge
CycloneTargetingBeam HunterSeekerWeapon HunterSeekerAttackImpact BattlecruiserYamatoAttackChargeModel
HyperjumpLaunch HyperjumpImpact DropPodFalling AutoTurretReleaseMissileImpact ScannerSweepModel
SupplyDropModel FungalGrowth FungalGrowthImpact FungalGrowthMissile BlindingCloud BlindingCloudModelAttachment
SquibTransfusion YoinkTentacle YoinkImpactModel LarvaSuperEgg SpawningMutantLarva QueenCreepBirth CreepTumorMissile
OverlordGenerateCreepModel RavagerCorrosiveBilePrecursor RavagerCorrosiveBileImpact RavagerCorrosiveBileMissile
LocustMPEggAttackLaunchModel TimeWarp TimeWarpLaunch GuardianShield FeedbackLaunch FeedbackImpact
AdeptSpiritOut AdeptSpiritIn ArchonMergeStart ArchonMerge HighTemplarPsiStormModel HighTemplarPsiStormImpact
PurificationNovaBirth PurificationNova PurificationNovaImpact HallucinationBirth BlinkOriginModel BlinkStopModel
WarpTrainModel HallucinationDeath ShuttleTransportUnloadModel CloakUnitImpact VoidRayChargeBase Medivac Zealot
BanelingCocoon RavagerCocoon OverlordCocoon LurkerMPEgg BroodLordCocoon
ImmortalOverload TemporalFieldGrowingBubbleModel TemporalFieldImpactModel
WidowMineAttackLaunch TornadoMissileWeapon WidowMineAttackImpact WidowMineAirAttackImpact
MedivacHealBeam MedicHealModel
LongboltMissileWeapon BroodLordWeapon LurkerMPAttackSpike LurkerMPAttackSpikeImpact
CycloneMissileLaunch CycloneMissileLarge CycloneMissileImpactLarge
""".split()+sorted(WEAPON_BEAMS)
RIGS = {'KD8ChargeWeapon','HunterSeekerWeapon','DropPodFalling','SupplyDropModel',
        'TornadoMissileWeapon',
        'LongboltMissileWeapon','BroodLordWeapon','LurkerMPAttackSpike','CycloneMissileLarge',
        'FungalGrowthMissile','RavagerCorrosiveBileMissile','CreepTumorMissile','LarvaSuperEgg',
        'ImmortalOverload','TemporalFieldGrowingBubbleModel','FeedbackImpact','AdeptSpiritIn',
        'AdeptSpiritOut','GuardianShield','ScannerSweepModel','HighTemplarPsiStormModel',
        'BanelingCocoon','RavagerCocoon','OverlordCocoon','LurkerMPEgg','BroodLordCocoon'}
RIBBONS = {'GhostSnipeAttackBeam','CycloneTargetingBeam','VoidRayChargeBase','YoinkTentacle',
           'MedivacHealBeam',
           'HighTemplarPsiStormModel','BattlecruiserYamatoAttackChargeModel'}
SPECIFIC = {'Medivac': {'Spell B'}, 'Zealot': {'Walk Spell'}, 'LurkerMPAttackSpike': {'Attack'}}
standard_material = m3io.resolve_standard_material


def effect_material(model, index):
    # The barrier and temporal bubble mix a distortion pass with a standard
    # emissive layer. Recover the latter on the original mesh. A pure DIS_
    # shell is intentionally hidden by the field renderer.
    ref = model.materialReferences[index]
    if ref.materialType == 3:
        for part in model.compositeMaterials[ref.materialIndex].sections:
            layer = standard_material(model, part.materialReferenceIndex)
            if layer is not None:
                return layer
    return standard_material(model,index)


def catalog(resolver):
    paths = {}
    for mod in MODS:
        data = BASE / (mod+'.sc2mod') / 'base.sc2data/gamedata/modeldata.xml'
        if not data.exists():
            continue
        for model in ET.parse(data).findall('CModel'):
            key = model.get('id')
            link = model.find('Model')
            if key not in MODELS or link is None:
                continue
            name = link.get('value').replace('\\', '/').lower()
            for source in reversed(MODS):
                path = 'mods/'+source+'.sc2mod/base.sc2assets/'+name
                if path in resolver.by_lower_path:
                    paths[key] = path
                    break
    if set(MODELS)-paths.keys():
        raise ValueError('Missing M3 source '+str(set(MODELS)-paths.keys()))
    return paths


def rest(model, index):
    matrix = model.absoluteInverseBoneRestPositions[index].matrix
    inverse = np.array([[getattr(getattr(matrix,col),row) for col in 'xyzw'] for row in 'xyzw'])
    pose = np.linalg.inv(inverse)
    # M3 +Z up, +Y north. Store position and local vertical axis in field space.
    return [round(float(v),4) for v in [pose[0,3],pose[2,3],-pose[1,3],pose[0,2],pose[2,2],-pose[1,2]]]


def export(key, path, model, texture):
    clips, emitters, links = {}, [], {}
    result = dict(source=path, clips=clips, emitters=emitters)
    if key in WEAPON_BEAMS:
        ribbon=model.ribbons[0]
        mat=m3io.resolve_standard_material(model,ribbon.materialReferenceIndex)
        # Native ribbon maps are long in V, as are the field's axial quads.
        # Keep each small map independent from the animated PAR_ pages.
        layer=None
        for choice in ('diffuseLayer','emissiveLayer') if key=='MothershipAttackBeam' else ('emissiveLayer','diffuseLayer'):
            layer=m3io.layer_first(mat,choice)
            if layer and layer.imagePath:
                break
        result['ribbon']=texture.resolver.resolve_texture_casc(layer.imagePath)
        return result
    if key in RIBBONS:
        ribbon = model.ribbons[0]
        mat = m3io.resolve_standard_material(model,ribbon.materialReferenceIndex)
        result['beam'] = texture(mat,1,1,True)
    for i, clip in enumerate(model.sequences):
        if key in SPECIFIC and clip.name not in SPECIFIC[key]:
            continue
        if clip.name not in ('Birth','Birth 01','Birth 02','Stand','Stand 01','Stand 04','Death','Spell B',
                             'Burrow','Unburrow','Walk Spell','Attack','Stand Work','Spell') and key not in RIGS:
            continue
        channels = fx['tracks'](model,i)
        duration = clip.animEndInMS-clip.animStartInMS
        events = []
        for pi,p in enumerate(model.particles):
            rate = channels(p.emissionRate)
            burst = channels(p.partEmit)
            keys = [[t,n] for t,n in zip(burst['times'],burst['values']) if 0 <= t < duration and n > 0]
            if not keys and max(rate['values']) < .001:
                continue
            if pi not in links:
                mt = m3io.resolve_standard_material(model,p.materialReferenceIndex)
                if not mt or not any(t and t[0].imagePath for t in (mt.diffuseLayer,mt.emissiveLayer)):
                    continue
                entry = fx['emitter'](model,p,texture)
                entry['anchor'] = rest(model,p.boneIndex)
                # Additive alpha and additive share the same premultiplied
                # coverage in the field batch.
                if entry['blend']==3:
                    entry['blend']=2
                links[pi]=len(emitters)
                emitters.append(entry)
            events.append(dict(emitter=links[pi],rate=rate,bursts=keys))
        if events or key in RIGS:
            clips[clip.name] = dict(duration=duration,events=events)
    return result


class Atlas:
    def __init__(self, resolver):
        self.resolver = resolver
        self.layers = []

    def __call__(self, material, cols, rows, beam=False):
        diff = m3io.layer_first(material,'diffuseLayer')
        emit = m3io.layer_first(material,'emissiveLayer')
        mask = m3io.layer_first(material,'alphaMaskLayer')
        layer = diff if diff and diff.imagePath else emit
        if beam and emit and emit.imagePath:
            layer = emit
        source = self.resolver.resolve_texture_casc(layer.imagePath)
        alpha = self.resolver.resolve_texture_casc(mask.imagePath) if mask and mask.imagePath else None
        entry = (source,alpha,mask.colorChannelSetting if mask else 0,max(1,cols),max(1,rows),beam)
        if entry not in self.layers:
            self.layers.append(entry)
        return self.layers.index(entry)

    def pack(self,folder):
        size = 2048
        paths = {p for row in self.layers for p in row[:2] if p}
        helpers['extract'](folder, paths)
        sheet = Image.new('RGBA',(size,size))
        rects = [None]*len(self.layers)
        x=y=step=0
        for i in sorted(range(len(self.layers)),key=lambda i:-self.layers[i][4]):
            path,mask,channel,cols,rows,beam = self.layers[i]
            rgb = Image.open(folder/path).convert('RGBA')
            if mask:
                alpha = Image.open(folder/mask).convert('RGBA')
                a = alpha.getchannel('A') if channel==2 else alpha.convert('L')
                rgb.putalpha(a.resize(rgb.size,Image.Resampling.LANCZOS))
            else:
                rgb.putalpha(255)
            cap = 256 if max(cols,rows)>=8 or beam else 144 if cols*rows>1 else 104
            w,h = (min(cap,rgb.width)//cols)*cols,(min(cap,rgb.height)//rows)*rows
            rgb = rgb.resize((w,h),Image.Resampling.LANCZOS)
            if x+w>size:
                x,y,step=0,y+step,0
            if y+h>size:
                raise ValueError('Ability atlas overflow')
            sheet.paste(rgb,(x,y))
            rects[i]=dict(source=path,x=x,y=y,w=w,h=h,cols=cols,rows=rows)
            x+=w
            step=max(step,h)
        output=BytesIO()
        sheet.save(output,format='WEBP',lossless=True,method=3,exact=True)
        return dict(size=size,rects=rects,url='data:image/webp;base64,'+base64.b64encode(output.getvalue()).decode())


def burrow_animation(folder):
    # The supplied UltraliskEx1 GLB has no embedded skeletal actions. Bind
    # only the three burrow clips from its external RequiredAnims by bone.
    game = ET.parse(BASE/'swarm.sc2mod/base.sc2data/gamedata/modeldata.xml')
    actor = game.find('CModel[@id="Ultralisk"]')
    def source(tag):
        return 'mods/swarm.sc2mod/base.sc2assets/'+actor.find(tag).get('value').lower().replace(chr(92),'/')
    base, required = source('Model'), source('RequiredAnims')
    helpers['extract'](folder,[base,required])
    rig = m3io.m3.loadModel(str(folder/base))
    motion = m3io.m3.loadModel(str(folder/required))
    joints = {b.name.strip().lower(): b for b in motion.bones}
    clips = []
    properties = (
        ('location','position',m3io.convert_vec3_m3_to_gltf),
        ('rotation','quaternion',m3io.convert_quat_m3_to_gltf),
        ('scale','scale',m3io.convert_scale_m3_to_gltf),
    )
    for i,s in enumerate(motion.sequences):
        if s.name not in ('Burrow','Stand Burrow','Unburrow'):
            continue
        data = {}
        for j in motion.sequenceTransformationGroups[i].stcIndices:
            c=motion.sequenceTransformationCollections[j]
            for aid,ref in zip(c.animIds,c.animRefs):
                array={2:c.sd3v,3:c.sd4q}.get(ref>>16)
                if array is not None:
                    data[aid]=array[ref&65535]
        tracks=[]
        for b in rig.bones:
            source_bone=joints.get(b.name.strip().lower(),b)
            for key,prop,convert in properties:
                entry=data.get(getattr(b,key).header.animId) or data.get(getattr(source_bone,key).header.animId)
                if not entry or not len(entry.frames):
                    continue
                clipped=m3io.clip_m3_track_to_window(entry.frames, entry.keys, s.animStartInMS,
                         s.animEndInMS, convert, is_quat=prop=='quaternion')
                if clipped is None:
                    continue
                times,values=clipped
                tracks.append([b.name,prop,times.round(5).tolist(),values.reshape(-1).astype(float).round(6).tolist()])
        if not tracks:
            raise ValueError('No burrow tracks for '+s.name)
        clips.append(dict(name=s.name,duration=(s.animEndInMS-s.animStartInMS)/1000,tracks=tracks))
    return dict(source=required,clips=clips)


def main():
    OUT.mkdir(exist_ok=True,parents=True)
    m3io.resolve_standard_material = effect_material
    resolver=m3io.CascAssetResolver()
    paths=catalog(resolver)
    sheet=Atlas(resolver)
    models={}
    with TemporaryDirectory(dir=OUT) as tmp:
        folder=Path(tmp)
        m3io.CACHE_DIR=folder
        helpers['extract'](folder,paths.values())
        for key,path in paths.items():
            model=m3io.m3.loadModel(str(folder/path))
            entry=export(key,path,model,sheet)
            models[key]=entry
            if key in RIGS:
                glb=folder/(key+'.glb')
                clips={'stand','birth','burrow','unburrow'} if key=='SupplyDropModel' else {'stand','birth'}
                if key.endswith('Cocoon') or key=='LurkerMPEgg':
                    clips.add('death')
                if key=='LurkerMPAttackSpike':
                    clips={'attack'}
                m3io.convert_m3_file_to_glb(folder/path,key,glb,resolver,None,exposure=1.72,
                    include_animations=True,anim_filter=clips,max_tex_size=192 if key.endswith(('Egg','Cocoon')) else 128)
                trim(glb,folder/path)
                entry['glb']=base64.b64encode(gzip.compress(glb.read_bytes(),compresslevel=4,mtime=0)).decode()
        helpers['extract'](folder,[models[k]['ribbon'] for k in WEAPON_BEAMS])
        for key in WEAPON_BEAMS:
            entry=models[key]
            tex=Image.open(folder/entry['ribbon']).convert('RGBA')
            tex.thumbnail((112,384),Image.Resampling.LANCZOS)
            # Some additive beams have opaque black backing. Preserve the
            # original RGB detail and remove that backing on the outer pass.
            rgba=np.array(tex)
            if rgba[:,:,3].min()>240:
                rgba[:,:,3]=rgba[:,:,:3].max(axis=2)
            output=BytesIO()
            Image.fromarray(rgba).save(output,format='WEBP',lossless=True,method=3)
            entry['url']='data:image/webp;base64,'+base64.b64encode(output.getvalue()).decode()
        atlas=sheet.pack(folder)
        file=folder/'index.json'
        file.write_text(json.dumps(dict(models=models,atlas=atlas,burrow=burrow_animation(folder)),
                                    separators=(',',':'),allow_nan=False))
        print('PLACEHOLDER_SC2 abilities',len(models),'models',len(RIGS),'rigs',
              len(atlas['rects']),'sprite sheets',file.stat().st_size,'bytes')
        file.replace(OUT/'index.json')


if __name__=='__main__':
    main()
