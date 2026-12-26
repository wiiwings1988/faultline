// Offline art export only. The match consumes the PNGs directly.
import {writeFile} from 'node:fs/promises'
import {units} from './wire-units.mjs'
import {poseUnit} from './wire-poses.mjs'
import {renderWire} from './wire-render.mjs'

const args=process.argv.slice(2)
const items=args.length ? args.map(id=>{
  const unit=units.find(u=>u.id===id)
  if(!unit)throw Error('Unknown wireframe: '+id)
  return unit
}) : units
for(const unit of items){
  const scene=await poseUnit(unit)
  await writeFile(unit.output,renderWire(scene,unit))
}
