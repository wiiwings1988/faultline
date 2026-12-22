import {writeField} from '../write-field.mjs'
import {Exosuit} from './shell.mjs'
import {bridge,receivers} from './bridge.mjs'
import {wearer} from './wearer.mjs'
import {legs} from './legs.mjs'
import {weapons,ports} from './cannons.mjs'

const suit=new Exosuit()
await wearer(suit)
bridge(suit)
legs(suit)
weapons(suit)
const platedCount=suit.parts.reduce((n,{g})=>n+(g.index?.count??g.attributes.position.count),0)
receivers(suit)
await writeField(suit,'02D',ports,platedCount)
