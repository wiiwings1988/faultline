import { sides } from './foundry.mjs'
import { shard } from './ore.mjs'

function suspension(node,e,time) {
  const phase = time*6 + e.id*.71
  node.position.y = Math.sin(phase)*.14
  node.rotation.x = e.moving ? .045+Math.sin(phase*1.3)*.025 : 0
}

export function worker(add) {
  add('ore skiff', m => {
    m.plate('rubber',0,1.5,-1,24,5,24,5,1)
    m.plate('steel',0,4,-.5,21,5.5,23,4,1.4)
    m.plate('void',0,9,-6.4,13,1.3,13,2.2,.6)
    for (let i=-2;i<=2;i++) m.plate('iron',0,10.3,-6+i*2.1,11,.47,.9)
    for (const s of sides) {
      const x = s*10.5
      m.plate('light',x,1,-1,6,1.8,22,2.4,.7)
      m.plate('iron',x,2,-1,8.5,6.4,27,3,1)
      m.plate('team',x,7,-1,8.4,5.1,25.5,2.6,1.4)
      m.plate('pale',x,12.1,.7,6,.36,2)
      m.grate(x,12.1,-7,4.6,6,3)
      m.plate('yellow',x,5,11,6.3,4,3.2,1,.6)
      m.plate('white',x,6.5,12.7,3.5,1.45,.55)
      m.plate('light',s*14.8,6,-1,.45,1.3,8)
      m.plate('light',x,4,-14.7,4,1.4,1.2)
      // Pivot brackets for the exposed ore tongs.
      const u = s*5.5
      m.plate('edge',u,3.5,12,3,3,9,1,.6)
      m.plate('yellow',u,4,16,4,4,6,1,1)
      m.drum('iron',u,8,15.4,1.2,.5,1.1,6)
      m.plate('rubber',u-s*.8,4.4,19.3,5.5,2,1.7,.5)
      m.plate('lamp',s*4.4,15.7,2.3,1.3,1.4,1.4,.45,.3)
    }
    m.plate('ivory',0,7.6,5,15.2,4.8,13.6,3,1.4,-.7)
    m.plate('glass',0,12.25,5,11.7,3.3,9.2,2,.7,-1.2)
    m.plate('light',0,13.5,9,7,1,1,.3)
    m.plate('ivory',0,15.3,3.2,10.5,1.65,6,1.8,.7)
    m.plate('steel',0,16.95,2,5,.35,1)
  },suspension)

  add('payload',m => {
    shard(m,0,10,-6,3.1,9,-1,-2,.15)
    for (const side of sides) shard(m,side*3,10,-5,2.3,6,side*2,-1,side)
  },(node,e,time) => {
    node.visible = !!e.cargo
    suspension(node,e,time)
  })
}

function gait(e,time) {
  return (e.id || 0)*.77 + time*15
}

export function striker(add) {
  for (const s of sides) {
    const x = s*7.1
    add('stride '+s,m => {
      m.plate('rubber',x,0,.7,9.7,3.2,14.2,2.2,.65)
      m.plate('steel',x,2.75,1,9.6,4.1,13.7,2.6,1.45)
      m.plate('team',x,4,4.5,9.5,3.3,8.3,1.6,1.2)
      m.plate('light',x,4,8.6,4.2,.85,.65)
      m.plate('iron',x,5,-1,7.3,9.8,7.8,1.4,.92,2)
      m.plate('ivory',x,7,2.5,8.7,6.7,7.9,1.9,1.2)
      m.plate('steel',x,9.4,6.4,4,1.4,.5)
      m.pipe('edge',[s*10,10,1],[s*11.6,10,1],2.6)
      m.plate('rubber',x,12,-.5,6.3,6.2,6.4,1.5,.7)
    },(node,e,t) => {
      const a = gait(e,t)
      node.position.y = e.moving ? 3.1*Math.max(0,Math.cos(a)*s) : 0
      node.position.z = e.moving ? 4.2*Math.sin(a)*s : 0
    })

    add('driver '+s,m => {
      const u = s*14.6
      m.plate('rubber',u,13,-.8,7.4,14,8,1.6,.8)
      m.pipe('steel',[u,15,1],[u+s*4.3,15,1],3.6,10)
      m.pipe('edge',[u+s*4.2,15,1],[u+s*4.75,15,1],2.2,8)
      m.plate('team',u,10,7,10,10,12.5,2.1,1.6)
      m.plate('edge',u,10,12,10.4,10,5.3,1.6,1.1)
      for (let i=-1;i<=1;i++) m.plate('iron',u+i*3,11,14.5,2.6,7.2,2.5,.65,.7)
      m.plate('yellow',u,18.4,14.5,6.4,1.2,1.8)
      m.grate(u,20,6,5.8,5.5,3)
    },(node,e,t) => {
      const swing = Math.sin(gait(e,t))*s
      const reach = e.firing ? Math.max(0,swing)*8 : 0
      node.position.z = (e.moving ? -2.9*swing : 0)+reach
      node.position.y = reach*.65
    })
  }
  add('iron guard',m => {
    m.plate('iron',0,13,0,19.3,7.7,12,2.9,1.2)
    m.plate('rubber',0,17,0,23,5,14,3,1.3)
    m.plate('team',0,20,0,21.7,10.7,18.6,4.5,2.5,1)
    m.plate('ivory',0,21,8.1,15.6,6.6,6,1.9,1.3)
    m.plate('rubber',0,22.5,11,7,4.4,1.6,.6)
    for (let i=-1;i<=1;i++) m.plate('edge',i*2.1,23,11.9,.92,3.4,.4)
    for (const s of sides) {
      m.plate('iron',s*4.4,22,-8.4,7.6,11,8.5,1.9,1)
      m.grate(s*4.4,33,-8,4.6,4.9,3)
      m.plate('light',s*4.4,32,-12.5,4.4,1,.8)
      const x = s*14.2
      m.plate('iron',x,20,-1.5,11,7,12,2.7,1.1)
      m.pipe('edge',[x,25,-1.5],[s*20.3,25,-1.5],4.6,10)
      m.pipe('iron',[s*20,25,-1.5],[s*20.7,25,-1.5],3,8)
      m.plate('ivory',x,24,-.5,12.1,8,15.6,2.8,1.9)
      m.plate('team',x,29.8,0,12.2,5.8,14,3,1.9)
      m.plate('pale',x,35.6,1.9,8.4,.4,1.8)
      m.plate('light',x,31,7,5.2,1.3,.65)
      m.plate('iron',x,35.6,-2.1,6.3,.47,3.3,.56)
      for (const i of [-1,0,1]) m.plate('edge',x+i*1.75,36.07,-2.1,.8,.27,2.2)
    }
    m.plate('rubber',0,27,5.3,12,6.4,14,3.1,1)
    m.plate('light',0,30.2,11.9,8.5,2,1.8,.7)
    m.plate('ivory',0,32.3,4.5,12.2,5.1,14.8,3,1.7)
    m.plate('iron',0,37.3,3,4,.7,7,.8,.3)
    m.plate('edge',0,38,2,1.2,.32,4)
  },(node,e,t) => {
    const a = gait(e,t)
    node.position.y = e.moving ? Math.abs(Math.sin(a))*1.6 : .28*Math.sin(a*.2)
    node.rotation.y = e.moving ? Math.sin(a)*.095 : 0
  })
}

export function ranger(add) {
  add('tracks',m => {
    m.plate('iron',0,2,0,21,9.8,30,3.1,1.4)
    for (const s of sides) {
      const x = s*11.4
      m.plate('rubber',x,0,0,8.7,8.6,34,2.5,1)
      for (let i=-4;i<=4;i++) m.plate('iron',x,1,i*3.74,9.4,6,2.05)
      for (let i=-2;i<=2;i++) {
        const z = i*6.4
        m.pipe('steel',[15.6*s,4,z],[16.45*s,4,z],2.72)
        m.pipe('iron',[16.4*s,4,z],[16.7*s,4,z],1.65)
      }
      m.plate('steel',x,6.5,0,9.7,4,33,2.6,1.1)
      m.plate('team',x,8,0,9.5,5.7,31,2.3,1.6)
      m.grate(x,13.7,-9,5,7,3)
      m.plate('ivory',x,13.7,7,6.75,.42,3)
      m.plate('iron',x,9,15.4,6.2,3.6,2,.66,.5)
      m.plate('white',x,10,16.3,4,1.5,.9)
      m.plate('lamp',x,8,-16.6,3.5,1,.84)
    }
    m.plate('edge',0,8,9,15.4,6.2,12,2.5,1.6,-1.8)
    m.plate('team',0,14.3,10,8,.68,6,1)
    m.chevron(0,15,10,2.9)
    m.grate(0,11.8,-13,9,5,3)
  })

  add('carriage',m => {
    m.drum('rubber',0,11,-3,10.1,4,10.1,10)
    m.plate('ivory',0,14,-3,21,8.7,18.5,4.1,1.95)
    m.plate('team',0,19,-5,18,5.4,13.7,3.4,1.5)
    m.drum('iron',0,24.4,-6,4.2,1.4)
    m.drum('edge',0,25.7,-6,3,.66)
    m.plate('light',0,26.3,-5,3,.62,1.5)
    m.plate('rubber',0,19.2,4.6,7.3,3.9,4,1.2)
    m.plate('light',0,20.5,6.5,5,1.5,1)
    for (const s of sides) {
      m.plate('steel',s*9,16,-6,4.5,4,10.5,1.4,.7)
      m.plate('lamp',s*9.6,17.4,-.7,2,.8,.6)
    }
  },suspension)

  add('emitter',m => {
    m.plate('steel',0,15,8.5,7.2,6.3,10,1.8,1)
    m.pipe('iron',[0,18.2,10],[0,18.2,25],2.2,8)
    for (const z of [12,15,20]) m.pipe('edge',[0,18.2,z],[0,18.2,z+1.2],2.65)
    m.plate('ivory',0,15,24,6,6.3,7.4,1.2,.83)
    m.plate('rubber',0,15.5,27.7,5.1,5.1,1.35,.7)
    m.plate('light',0,17,28.4,3.7,1.8,.7)
  },(node,e,t) => {
    suspension(node,e,t)
    node.position.z = e.firing ? -3.75 : 0
  })
}
