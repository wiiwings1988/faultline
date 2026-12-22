// Author the suit, stowed cases and sight in one neutral character frame.
// Skinning and deployment are resolved on each instantiated skeleton.
import {mkdir} from 'node:fs/promises'
import {writeField} from '../write-field.mjs'
import {Exosuit} from '../02/shell.mjs'
import {body,receivers} from './body.mjs'
import {GUIDE} from './body-layout.mjs'
import {POD,ports} from './pods-layout.mjs'
import {pods} from './pods.mjs'
import {controls} from './motion.mjs'
import {podJoints} from '../../../../src/presentation/models/marauder/rig.mjs'

const suit=new Exosuit()
await body(suit)
pods(suit)
const platedCount=suit.parts.reduce((n,{g})=>n+(g.index?.count??g.attributes.position.count),0)
receivers(suit)
for(const part of suit.parts){
  // Separate anatomical joints leave the legacy firing controls untouched.
  if(/^Bone(Fore)?Arm[RL]$/.test(part.bone))part.bone=part.bone.replace('Bone','Aim')
}
const mechanism={guide:GUIDE,pod:POD,tracks:await controls(),joints:podJoints}
await mkdir(new URL('../../../../assets/units/sc2_marauder/04/',import.meta.url),{recursive:true})
await writeField(suit,'04A',ports,platedCount,{mechanism})
