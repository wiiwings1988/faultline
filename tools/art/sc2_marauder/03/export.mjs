// Anvil 07 • 03. Keep the entire wearable chassis and convert only the arms.
import {mkdir} from 'node:fs/promises'
import {writeField} from '../write-field.mjs'
import {Exosuit} from '../02/shell.mjs'
import {bridge,receivers} from '../02/bridge.mjs'
import {wearer} from '../02/wearer.mjs'
import {legs} from '../02/legs.mjs'
import {gauntlets,ports} from './gauntlets.mjs'

const suit=new Exosuit()
await wearer(suit)
bridge(suit)
legs(suit)
gauntlets(suit)
const platedCount=suit.parts.reduce((n,{g})=>n+(g.index?.count??g.attributes.position.count),0)
receivers(suit)
await mkdir(new URL('../../../../assets/units/sc2_marauder/03/',import.meta.url),{recursive:true})
await writeField(suit,'03',ports,platedCount)
