// PLACEHOLDER_SC2. Original local ability models and shared PAR_/RIB_ sheets.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {readFile} from 'node:fs/promises'

const wrap=value=>'document.currentScript.factory=module=>{module.exports='+JSON.stringify(value)+'}\n'

export async function appendSc2AbilityArt(output) {
  const registry='presentation/sc2/ability-assets.js'
  const path='.work/sc2-ability-art/index.json'
  const script='scripts/sc2-ability-art.py'
  const deps=[script,'scripts/sc2-worker-effects.py','scripts/sc2-rally.py','tools/sc2/build_actor_vfx_packs.py',
    '参考/tools/m3_to_glb.py','参考/tools/m3lib/structures.xml','参考/sc2-placeholder/data/casc_all_files.txt',
    ...['core','liberty','swarm','void','voidmulti'].map(m=>
      '参考/sc2-placeholder/raw/mods/'+m+'.sc2mod/base.sc2data/gamedata/modeldata.xml')]
  if (existsSync('参考/sc2-casc/SC2Data') && deps.every(existsSync) &&
      (!existsSync(path)||deps.some(f=>statSync(f).mtimeMs>statSync(path).mtimeMs))) {
    execFileSync('python3',['-B',script],{stdio:'inherit'})
  }
  if(!existsSync(path))return
  assert(output.has(registry),'星际施法效果未接入表现层')
  const data=JSON.parse(await readFile(path,'utf8'))
  for(const id of ['ArchonAttackBeam','SentryAttackBeam','ProbeAttackBeam','MothershipAttackBeam',
    'InterceptorAttackBeam','RipFieldAttackBeam','VoidRayCenterBeam','ColossusAttackBeam','LiberatorAttackBeam']) {
    assert(data.models[id]?.url?.startsWith('data:image/webp;base64,'),'星际普通武器束带缺失 '+id)
  }
  for(const id of ['LongboltMissileWeapon','BroodLordWeapon','LurkerMPAttackSpike','CycloneMissileLarge']){
    assert(data.models[id]?.glb,'星际普通武器网格缺失 '+id)
  }
  assert(data.burrow?.clips?.length===3 && data.models.TornadoMissileWeapon?.glb &&
    data.models.MedivacHealBeam?.beam!=null && data.models.WidowMineAirAttackImpact?.clips?.Death,
    '雷兽潜地、寡妇雷导弹或医疗运输机效果缺失')
  assert(data.atlas?.url?.startsWith('data:image/webp;base64,') &&
    data.models?.SquibTransfusion?.clips?.Birth && data.models.FeedbackImpact?.emitters.length &&
    data.models.CycloneTargetingBeam?.beam!=null,'星际技能缺少命中或持续发射数据')
  for(const key of ['BanelingCocoon','RavagerCocoon','LurkerMPEgg','OverlordCocoon','BroodLordCocoon']){
    assert(data.models[key]?.glb && data.models[key].clips?.Birth,'缺少异虫变形茧 '+key)
  }
  const sc2AbilityArtPack='presentation/sc2/packs/ability-art.js'
  output.set(sc2AbilityArtPack,wrap({default:data}))
  output.set(registry,wrap({sc2AbilityArtPack}))
  console.log('星际技能 · PLACEHOLDER_SC2 · '+Object.keys(data.models).length+' 项原模型及发射数据')
}
