import {writeField} from '../write-field.mjs'
import {Foundry} from './foundry.mjs'
import {cuirass} from './cuirass.mjs'
import {legs} from './legs.mjs'
import {heavyLegs} from './legs-01b3.mjs'
import {weapons,pauldrons,ports} from './ordnance.mjs'

const s=new Foundry()
const legacy=process.argv.includes('--b2')
const version=legacy?'01B2':'01B3'
cuirass(s,legacy)
if(legacy)legs(s)
else heavyLegs(s)
weapons(s,legacy)
const bareCount=s.parts.reduce((total,{g})=>total+(g.index?.count??g.attributes.position.count),0)
pauldrons(s)
await writeField(s,version,ports,bareCount)
