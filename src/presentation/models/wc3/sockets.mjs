import {Vector3} from 'three'
import {isAlternateClip,nodePositionInRoot,rootPointToWorld} from './pose-cache.mjs'
import {bindWeaponSockets,weaponImpactLocal,weaponMuzzleWorld} from './weapon-sockets.mjs'

// Exported attachment names contain spaces. GLTFLoader converts them to
// underscores, and some models only provide the underlying rider bones.
const refs = {
  overhead_ref:'overhead', overhead_alternate_ref:'altOverhead', eattree_ref:'eatTree',
  chest_ref:'chest', head_ref:'head', hand_left_ref:'left', hand_right_ref:'right',
  weapon_ref:'weapon', weapon_right_ref:'rightWeapon', weapon_left_ref:'leftWeapon',
  weapon_r_ref:'rightWeapon', weapon_l_ref:'leftWeapon',
  weapon_ref01:'leftWeapon', weapon_a_ref:'weapon',
  chest_alternate_ref:'altChest', head_alternate_ref:'altHead',
  hand_left_alternate_ref:'altLeft', hand_right_alternate_ref:'altRight',
  weapon_alternate_ref:'altWeapon', weapon_left_alternate_ref:'altWeapon',
  weapon_right_alternate_ref:'altWeapon',
  chest_ref_alternate:'altChest', head_ref_alternate:'altHead', weapon_ref_alternate:'altWeapon',
  chest_aternate_ref:'altChest', head_aternate_ref:'altHead',
  hand_left_aternate_ref:'altLeft', hand_right_aternate_ref:'altRight',
  head_mount_ref:'mountHead', chest_mount_ref:'mountChest', chest_mount_alternate_ref:'altMountChest',
}
const fallback = {bone_chest:'chest', bone_head:'head', bone_hand_left:'left', bone_hand_right:'right',
  bone_chest_alternate:'altChest', bone_head_alternate:'altHead',
  bone_hand_left_alternate:'altLeft', bone_hand_right_alternate:'altRight'}
const chestJoints = {bone_chest:'chestJoint',bone_chest_alternate:'altChestJoint'}

function extractSpellCode(raw) {
  if (typeof raw !== 'string') return undefined
  const first = raw.indexOf(':')
  if (first < 0) return undefined
  const second = raw.indexOf(':', first + 1)
  return second >= 0 ? raw.slice(first + 1, second) : raw.slice(first + 1)
}


export class Wc3Sockets {
  bind(node) {
    if (node.isMesh || !node.name) return
    const name=node.name.toLowerCase().replaceAll(' ','_')
    bindWeaponSockets(this,node,name)
    if (node.isBone && Object.hasOwn(chestJoints,name)) this[chestJoints[name]]=node
    if (Object.hasOwn(refs,name)) this[refs[name]]=node
    else if (node.isBone && Object.hasOwn(fallback,name)) this[fallback[name]] ??= node
    else if (node.isBone && !this.grip && /^(?:weapon|hand_r|handright)/i.test(name)) this.grip=node
  }

  // Express the joint in actor space before applying the world transform.
  // Reforged sometimes collapses a hidden mesh or attachment to the origin.
  local(body,node,out,minY=1) {
    if (!node) return
    if (node.scale && Math.abs(node.scale.x*node.scale.y*node.scale.z)<1e-9) return
    if (body.root) nodePositionInRoot(body.root,node,out)
    else node.getWorldPosition(out)
    const extent=Math.max(40,body.bounds?.maxY ?? 0,(body.spec?.r ?? 12)*2)
    const lenSq=out.lengthSq()
    if (lenSq<1 || !(lenSq<extent*extent*4)) return
    const airborne=minY<=1 && Boolean(body.entity?.flying ?? body.spec?.flying)
    const floorY=airborne ? Math.min(minY,(body.bounds?.minY ?? -36)-6) : minY
    out.y=Math.max(floorY,out.y)
    return out
  }

  alternate(body) { return isAlternateClip(body.active) }

  // Chest bones, rather than attachment helpers, can take an additive
  // contact rotation. The rider joint leaves the mount's gait intact.
  contactJoint(body) {
    return this.alternate(body) ? this.altChestJoint ?? this.chestJoint : this.chestJoint
  }

  #pickLocal(body,out,a,b,c,d) {
    return Boolean(
      (a && this.local(body,a,out)) ||
      (b && this.local(body,b,out)) ||
      (c && this.local(body,c,out)) ||
      (d && this.local(body,d,out))
    )
  }

  // AbilitySkin attachment names on the current pose, including alternate
  // forms. A missing overhead reference falls back to the visible bounds.
  effect(body,role,out) {
    const alt=this.alternate(body)
    let node
    switch(role){
      case 'overhead':node=alt&&this.altOverhead||this.overhead;break
      case 'head':node=alt&&this.altHead||this.head||this.mountHead;break
      case 'chest':node=alt&&this.altChest||this.chest||this.mountChest;break
      case 'chest,mount':node=alt&&this.altMountChest||this.mountChest||this.chest;break
      case 'hand,left':node=alt&&this.altLeft||this.left;break
      case 'hand,right':node=alt&&this.altRight||this.right;break
      case 'weapon,left':node=this.leftWeapon||this.left;break
      case 'weapon,right':node=this.rightWeapon||this.weapon||this.right;break
      case 'eattree':node=this.eatTree||this.head;break
      default:return
    }
    if (this.local(body,node,out))return body.root?rootPointToWorld(body.root,out):out
  }

  world(body,role,slot,out=new Vector3()) {
    if (role==='weapon') return weaponMuzzleWorld(body,this,slot,out)
    const alt=this.alternate(body)
    const chest=alt ? this.altChest ?? this.chest : this.chest
    let found=false
    if (role==='impact') {
      found=this.#pickLocal(body,out,chest,alt && this.altMountChest,this.mountChest,alt && this.chest) ||
        !!weaponImpactLocal(body,out)
    } else {
      const right=alt ? this.altRight ?? this.right : this.right
      const left=alt ? this.altLeft ?? this.left : this.left
      const weapon=(alt ? this.altWeapon : null) ?? this.weapon ?? this.rightWeapon ?? this.leftWeapon ?? this.grip
      const spell=extractSpellCode(body.entity?.spell) ?? extractSpellCode(body.casting?.spell)
      // An attack modifier uses the same grip as the ordinary arrow, even
      // when ordered from the spell button instead of the autocast queue.
      if (spell==='AHfa' || spell==='ANfa' || spell==='ANba') return weaponMuzzleWorld(body,this,1,out)
      // A hidden alternate's attachment can collapse to zero. Try the rest
      // of the current form's chain before using the visible body bounds.
      found=spell==='Adev'
        ? this.#pickLocal(body,out,this.mountHead,chest,right,weapon)
        : spell==='AHtb'
          ? this.#pickLocal(body,out,this.rightWeapon,weapon,right,left)
          : this.#pickLocal(body,out,right,weapon,left,chest)
    }
    if (!found) {
      const height=body.bounds?.maxY ?? (body.spec.building ? 64 : 36)
      out.set(0,Math.max(4,height*(role==='cast' ? .62 : .5)),role==='impact' ? 0 : body.spec.r)
    }
    return body.root ? rootPointToWorld(body.root,out) : out
  }

  // Existing acid and arc rigs are already children of body.root. A world
  // coordinate here would apply the actor's heading and flying lift twice.
  remains(body,out,i) {
    const alt=this.alternate(body)
    const head=alt ? this.altHead ?? this.head : this.head
    const right=alt ? this.altRight ?? this.right : this.right
    const left=alt ? this.altLeft ?? this.left : this.left
    const chest=alt ? this.altChest ?? this.chest : this.chest
    const node=i===0 ? head : i===1 ? right : i===3 ? left : chest
    return this.local(body,node,out,2) ?? this.local(body,chest,out,2)
  }
}
