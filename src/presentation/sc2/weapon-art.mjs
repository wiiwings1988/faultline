// PLACEHOLDER_SC2. The weapon effect, not the shared audio style, selects
// the original ribbon. Data-driven rounds take their impact from the public
// hit (or loss) snapshot, even if the shooter has left the field.
import {HZ} from '../../domain/shared.ts'
import {SC2_GAMEDATA,SC2_FASTER,SC2_GRID_SCALE} from '../../units/sc2-gamedata.generated.ts'

export const weaponBeams={
  ParticleBeam:['ProbeAttackBeam',0x5bcaff,7,.14],
  DisruptionBeam:['SentryAttackBeam',0x66ceff,11,.24],
  PsionicShockwaveDamage:['ArchonAttackBeam',0xa8afff,22,.23],
  OracleWeaponCreatePersistent:['RipFieldAttackBeam',0x5aef9b,13,.20],
  InterceptorBeamPersistent:['InterceptorAttackBeam',0x77cbff,7,.12],
  MothershipBeamSet:['MothershipAttackBeam',0x95bcff,12,.21],
  VoidRaySwarm:['VoidRayCenterBeam',0x43baff,15,.28],
  ThermalLances:['ColossusAttackBeam',0xff7828,16,.34],
  LiberatorAGMissileLMSet:['LiberatorAttackBeam',0xff5540,15,.14],
}

export const confirmedRound=f=>!!(f?.weaponEffect && !f.scAbility &&
  (f.targetId!=null || f.sourceKind?.startsWith('sc2_')))

const speedByWeapon=new Map()
function missileSpeed(id,seen) {
  const effect=SC2_GAMEDATA.effects[id]
  if(!effect || seen.has(id))return 0
  seen.add(id)
  if(effect.kind==='CEffectLaunchMissile')return effect.missileSpeed||20
  for(const key of [effect.initialEffect,...(effect.effects??[]),...(effect.periodicEffects??[]),
      effect.defaultEffect,...(effect.cases??[]).map(item=>item.effect)]){
    const speed=key&&missileSpeed(key,seen)
    if(speed)return speed
  }
  return 0
}

// Use the same release distance, game speed and 20Hz arrival quantisation
// as the public shot's CEffectLaunchMissile. Keep custom pod timing intact.
export function weaponTravel(f) {
  if(!confirmedRound(f) || f.tx==null || f.ty==null)return
  if(f.travelSeconds>0)return f.travelSeconds
  if(!speedByWeapon.has(f.weaponEffect)){
    speedByWeapon.set(f.weaponEffect,missileSpeed(f.weaponEffect,new Set()))
  }
  const speed=speedByWeapon.get(f.weaponEffect)
  if(!speed)return
  const step=Math.max(14,speed*SC2_FASTER*SC2_GRID_SCALE/HZ)
  const ticks=Math.round(Math.hypot(f.tx-f.x,f.ty-f.y)/step)
  return Math.max(1,Math.min(36,ticks))/HZ
}

export function visibleContact(actor,out){
  if(!actor || actor.e?.hidden || actor.e?.hp<=0 || actor.base?.visible===false)return false
  const socket=actor.body?.impactWorld?.(out)
  if(socket){
    if(socket!==out)out.copy(socket)
    return true
  }
  if(!actor.base?.position)return false
  out.copy(actor.base.position)
  out.y+=(actor.body?.root?.position?.y??actor.flyLift??0)+16
  return true
}

export function lurkerWave(shot,launch) {
  const pattern=SC2_GAMEDATA.effects.LurkerMP
  const dx=shot.tx-shot.x,dz=shot.ty-shot.y
  const length=Math.hypot(dx,dz)
  if(length<.001 || !pattern?.periodicOffsets?.length)return false
  const x=dx/length,z=dz/length
  for(const [i,[across,forward]] of pattern.periodicOffsets.entries()){
    const px=shot.x+(-x*forward-z*across)*SC2_GRID_SCALE
    const pz=shot.y+(-z*forward+x*across)*SC2_GRID_SCALE
    launch(px,pz,i*.019,Math.atan2(x,z))
  }
  return true
}
