// Run from the repository root with node tools/art/marine/08/icons/render.mjs.
import {mkdir,writeFile} from 'node:fs/promises'
import {createCanvas} from '@napi-rs/canvas'
import {Vector3} from 'three'
import {buildActor} from '../model/actor.mjs'
import {durations} from '../model/pose.mjs'
import {RIFLE_PULSES} from '../../../../../src/presentation/models/marine/flash.mjs'
import {Booth} from './studio.mjs'

const out=new URL('../../../../../assets/units/marine/08/',import.meta.url)
const publish=async (name,bytes)=>{
  await writeFile(new URL(name,out),bytes)
  console.log(name,bytes.length,'bytes')
}
const teams=[[.10,.37,.95],[.87,.16,.086]]
const actor=buildActor(true)
const icon=createCanvas(256,256)
const print=new Booth(256)
actor.pose(0,'Idle')
icon.getContext('2d').putImageData(print.shoot(actor,{
  center:[-.005,1.60,.164],width:1.69,yaw:.085,pitch:.135,team:teams[0]
}),0,0)
await mkdir(out,{recursive:true})
await publish('portrait.png',icon.encodeSync('png'))

const booth=new Booth(128)
const atlas=createCanvas(2048,896),sheet=atlas.getContext('2d')
for(const [i,team] of teams.entries()){
  for(let frame=0;frame<52;frame++){
    const shot=frame>=40, march=frame>=32&&!shot
    const time=shot?(frame-40)/20:march?(frame-32)*durations.Walk/8:frame*durations.Idle/32
    actor.pose(time,shot?'Basic':march?'Walk':'Idle')
    const head=actor.nodes.Helmet.getWorldPosition(new Vector3())
    const image=booth.shoot(actor,{
      center:[head.x*.8,head.y*.7+.592,head.z*.9+.034],
      width:.612,yaw:.19,pitch:.064,team,
      blink:frame===21?.09:frame===22?.73:1,
      flash:shot?Math.max(...RIFLE_PULSES.map(t=>Math.exp(-(((time-t)/.03)**2)))):0
    })
    const idx=52*i+frame
    sheet.putImageData(image,idx%16*128,Math.floor(idx/16)*128)
  }
}
await publish('portrait.webp',atlas.encodeSync('webp',84))
