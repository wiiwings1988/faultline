import {canvas,save,mesh,stand,vec} from './panels.mjs'
import {pose,base} from './reference.mjs'
import {mkdir} from 'node:fs/promises'
await mkdir(new URL('output/Marauder-01/',base),{recursive:true})
const colors=['#9fa1a1','#858c95','#858c95','#71757b','#a5a7a6','#8e9293','#dddcce']
const out='output/Marauder-01/'
{
 const [c,g]=canvas(1024,1024,'#2b343f')
 mesh(g,stand,512,510,676,-27,10,{colors})
 await save(c,out+'Guide.png')
}
{
 const [c,g]=canvas(1750,668,'#dadfe2')
 for (let [i,a] of [0,-90,180].entries())mesh(g,stand,[332,875,1418][i],335,425,a,0,{colors})
 await save(c,out+'Orthos.png')
}
{
 const [c,g]=canvas(1450,710,'#778593')
 for (let [i,a] of [-28,152].entries())mesh(g,stand,355+i*720,349,409,a,40,{colors})
 await save(c,out+'Field.png')
}
