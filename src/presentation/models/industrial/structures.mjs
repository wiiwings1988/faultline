import { sides, TAU } from './foundry.mjs'

function hazard(m,x,y,z,width) {
  m.plate('void',x,y,z,width,1.6,5)
  for (let u = -width/2+2; u < width/2-3; u+=6) {
    m.rail('yellow',[x+u,y+1.68,z+2.4],[x+u+2.6,y+1.68,z-2.4],2.66,.6)
  }
}

function foundation(m,width,depth) {
  m.plate('rubber',0,0,0,width,4,depth,width*.2,1)
  m.plate('steel',0,4,0,width-3,5,depth-3,width*.18,2.6)
  m.plate('iron',0,8,0,width-11,3,depth-11,width*.17,1.1)
  for (const s of sides) {
    m.plate('lamp',s*width*.31,5,depth*.5-2.5,4,1.3,1.6)
    m.plate('yellow',s*width*.28,8.8,depth*.5-5,5,.65,2.1)
  }
}

function apron(m,x,z,width) {
  m.plate('iron',x,0,z,width,7,34,6,.9)
  m.plate('rubber',x,6,z,width-8,3.5,31,3)
  for (let i=0;i<7;i++) m.plate('steel',x,9.45,z+i*4-12,width-11,1.3,2.7)
  for (const s of sides) m.plate('yellow',x+s*(width/2-3.6),7,z,1.7,1,24)
}

function pod(m,x,z) {
  m.plate('iron',x,3,z,34,17,38,7,2)
  m.plate('ivory',x,17,z,33,21,35,7,4,-3)
  m.plate('team',x,36,z-2,29,6,31,6,2.1)
  m.grate(x,42,z-2,16,19,5)
  m.plate('rubber',x,23,z+16.6,21,5,4,1)
  m.plate('light',x,24.1,z+18.6,13,2.1,1)
  hazard(m,x,19,z+17,17)
}

function portal(m,x,y,z,width) {
  for (const s of sides) {
    m.plate('iron',x+s*(width*.5+4),y,z,11,28,12,2.5,1)
    m.plate('team',x+s*(width*.5+4),y+3,z+2,9,24,12,2,1.7)
    m.plate('lamp',x+s*(width*.5+4),y+7,z+8,2,10,1.5)
  }
  m.plate('edge',x,y+23,z-1,width+12,6,14,3,1.5)
  hazard(m,x,y+28.8,z+2,width-1)
}

export function hq(add) {
  add('command deck',m => {
    foundation(m,165,142)
    apron(m,0,63,48)
    m.plate('iron',0,8,0,137,23,118,30,5)
    m.plate('steel',0,28,-5,126,17,108,31,6)
    // Tiered bridge. The window mullions follow the octagonal silhouette.
    m.plate('rubber',0,43,-5,112,12,98,30,2.2)
    m.plate('dark',0,48,-5,113,6.4,99,30)
    m.plate('light',0,50.7,-5,114,2,100,30.5)
    m.plate('iron',0,55,-5,118,6.5,103,30,1.8)
    m.plate('ivory',0,60,-5,116,9,102,29,3.2)
    m.plate('team',0,68.6,-5,111,5,96.5,28,1.7)
    m.plate('steel',0,73.3,-5,101,3.4,89,27,1.2)
    for (const s of sides) {
      pod(m,s*69,7)
      pod(m,s*53,-43)
      for (const n of [0,1,2]) {
        m.plate('iron',s*(5+n*9.5),48,45,2,7,3.8)
        const x = 27+n*9.6
        m.plate('iron',s*x,48,72-x,3,7,3.7)
      }
      // Raised service wedges flank the entrance.
      m.plate('iron',s*42,5,43,39,17,41,10,2)
      m.plate('ivory',s*42,20,42,36,18,37,8,3,-6)
      m.plate('team',s*42,37,36,28,7,31,6,2.3)
      m.plate('rubber',s*42,23,57,22,7,6,2)
      m.plate('light',s*42,25,60,12,1.5,1.5)
      for (let j=-1;j<=1;j++) m.plate('steel',s*42+j*6,11,63.5,3,6,2)
      m.drum('iron',s*42,44,35,6,1.4,5.6,8)
      m.drum('edge',s*42,45.3,35,3,.8,2.6,8)
      for (const v of sides) {
        m.pipe(v>0?'brass':'edge',[s*(75+v*2.8),20,-4],[s*(75+v*2.8),23,-29],2.1)
        m.pipe(v>0?'brass':'edge',[s*(75+v*2.8),23,-29],[s*(65+v*2.8),25,-41],2.1)
      }
      m.plate('iron',s*35,76.6,-20,15,3,15,3)
      m.mast(s*35,79.6,-20,s<0?27:19)
      m.plate('edge',s*35,79.6,-20,11,2,9,2.2,.7)
      m.plate('lamp',s*24,74,39.5,3,2,2.5)
    }
    m.plate('steel',0,10,48,50,27,20,4,2)
    for (let i=0;i<5;i++) m.plate('iron',0,22+i*3,57,28,1.1,3)
    for (const s of sides) {
      m.plate('rubber',17*s,37.4,51,8,2.1,15,1.2)
      m.plate('edge',17*s,39.45,53,4,.75,6)
    }
    m.plate('void',0,10,58,32,24,3)
    for (let i=0;i<5;i++) m.plate('iron',0,10+i*4,59.5,30,3,2)
    m.plate('rubber',0,10,60.7,2,20,1.4)
    portal(m,0,10,60,32)
    m.plate('white',0,31,62,24,1.7,1)
    // Service trenches and handrails separated from the signal ring.
    for (const s of sides) {
      m.plate('iron',s*37,76.6,-1,15,1.9,25,2.8,.7)
      m.grate(s*37,78.5,-1,11,18,5)
      m.plate('iron',s*22,76.6,-34,16,1.6,7,1.2)
      m.plate('pale',s*22,78.2,-34,7,.65,2)
      m.plate('iron',s*35,76.6,17,11,1.45,9,2.1,.42)
      for (const q of sides) {
        m.drum('edge',s*(35+q*2.5),78.04,17,1.2,.68,1.2,6)
        m.plate('dark',s*(14+q*3.5),76.7,32,2,.8,8)
      }
      for (let i=0;i<4;i++) {
        const u = s*(24+6*i), v = 35-6*i
        m.rail('iron',[u,74.2,v],[u,78.7,v],1.2)
        m.drum('edge',u,74,v,1.5,1.6,1.35,6)
      }
      m.pipe('brass',[s*24,79,35],[s*42,79,17],.85,5)
      m.plate('steel',s*14,76.6,32,17,1,9,1.2)
      m.plate('iron',s*14,77.6,32,15,.75,6,1)
      hazard(m,s*14,78.1,32,14)
      m.pipe('edge',[s*61,15,55],[s*68,23,42],1.7)
      m.pipe('edge',[s*68,23,42],[s*68,27,21],1.7)
      m.plate('rubber',s*48,7,63,5,5,4)
      m.plate('lamp',s*48,9,65,3,1.5,1.4)
      m.plate('steel',s*42,44,43,14,1.3,5.3,1)
      m.plate('iron',s*42,45.3,43,11,.68,3,.6)
      for (const k of [-1,0,1]) m.plate('edge',s*42+k*3,45.95,43,1.5,.5,2)
      m.plate('iron',s*64,41,9,3.3,2.2,20,1)
      for (const k of [-1,0,1]) m.plate('lamp',s*(13+4*k),36,46,1.5,4,1.6)
    }
    m.plate('dark',0,42.8,46,22,1.4,6,1)
    m.rail('ivory',[-8,44.2,45],[0,44.2,48],1.75,.9)
    m.rail('ivory',[8,44.2,45],[0,44.2,48],1.75,.9)
    m.drum('rubber',0,76,-5,32,3,30,24)
    m.drum('edge',0,79,-5,29,2,28,24)
    m.drum('dark',0,81,-5,26,1.5,25,24)
    m.drum('iron',0,82,-5,20,3.5,19,16)
    m.drum('ivory',0,85.5,-5,18,6,13,16)
    m.drum('glass',0,91.5,-5,10,2,9,16)
    m.drum('light',0,93.5,-5,7.5,1.6,6,16)
    m.drum('white',0,95,-5,4.5,.5,4,16)
  })
  add('signal sweep',m => {
    for (let i=0;i<16;i++) {
      const a = i*TAU/16, c = Math.cos(a), s = Math.sin(a)
      m.rail(i%8<2?'light':i%2?'iron':'edge',[21*c,83,21*s],[27*c,83,27*s],3,1.75)
    }
  },(node,e,t) => {
    node.position.z = -5
    node.rotation.y = t*.55 + TAU*(e.progress || 0)
  })
}

export function bay(add) {
  add('twin furnaces',m => {
    foundation(m,131,109)
    apron(m,8,48,59)
    m.plate('steel',0,9,-2,116,25,83,15,2)
    m.plate('iron',-33,22,-23,56,20,44,9,2)
    for (const x of [-46,-21]) {
      m.drum('iron',x,39,-29,13,24,10,8)
      m.drum('edge',x,45,-29,13,3,12.6,8)
      m.drum('team',x,57,-29,12,9,12.6,8)
      m.drum('ivory',x,65,-29,13,6,12,8)
      m.drum('rubber',x,71,-29,9,1.3,9,8)
      m.drum('hot',x,72.3,-29,6.5,.65,6,8)
      m.drum('spark',x,72.9,-29,3.2,.5,3,8)
    }
    m.plate('team',24,31,-16,66,22,68,10,4)
    m.plate('ivory',24,52,-16,65,12,63,11,4)
    m.plate('steel',20,63.7,-19,43,5,45,6,2.4)
    m.grate(20,68.7,-19,31,31,7)
    m.mast(46,64,-24,24)
    for (const k of [0,1,2]) {
      const x = 56+3.8*k
      m.pipe(k===2?'brass':'edge',[48,54,-15],[x,41,-12],1.6)
      m.pipe(k===2?'brass':'edge',[x,41,-12],[x,27,25],1.6)
    }
    m.plate('iron',-45,11,12,38,30,55,9,2)
    m.plate('team',-45,40,13,35,8,46,6,2)
    for (let i=0;i<3;i++) {
      m.plate('ivory',-45,47,12*i,29,7,10,2.7,2)
      m.plate('light',-45,49,12*i+5,14,1.5,1)
    }
    m.grate(-45,41,36,19,6,2)
    m.plate('rubber',8,10,25,79,31,38,9,2)
    m.plate('team',8,40,23,76,8,40,8,2)
    m.plate('ivory',8,47,22,71,9,39,7,3)
    m.plate('dark',8,56,23,50,1.7,23,4,.7)
    for (let i=-1;i<=1;i++) m.rail('ivory',[4+i*10,58,29],[12+i*10,58,17],4,1.1)
    for (const s of sides) {
      const x=8+s*33
      m.plate('ivory',x,9,38,18,30,31,5,2)
      m.plate('team',x,39,38,18,6,26,4,1.5)
      m.grate(x,45,39,9,12,3)
    }
    for (const s of sides) {
      for (let i=0;i<3;i++) {
        const x = s*15+20
        m.drum('edge',x,69,-37+18*i,1.1,.75,1,6)
      }
      m.plate('iron',21+s*24,64,-15,6,1.4,30,1.3)
      m.plate('steel',21+s*24,65.4,-15,3,.7,22,.8)
      m.plate('iron',8+s*28,56,23,4,1.4,21,1)
      m.drum('edge',8+s*28,57.4,29,1.5,.7,1,6)
      m.drum('edge',8+s*28,57.4,17,1.5,.7,1,6)
      m.plate('lamp',8+s*35,33,53,4,1.6,1.4)
      hazard(m,8+s*33,40,50,11)
    }
    m.plate('steel',-45,11,40,24,24,5,1)
    m.plate('void',-45,13,42,19,18,3,1)
    for (let i=0;i<5;i++) m.plate('iron',-45,14+3.4*i,43.5,17,1.7,1.5)
    hazard(m,-45,35,40,22)
    for (const x of [-46,-21]) {
      for (const s of sides) {
        m.pipe('steel',[x+s*8,42,-21],[x+s*8,65,-21],1.42,6)
        m.plate('brass',x+s*7,66,-21,2.1,5,2.1)
      }
    }
    m.plate('hot',8,10,44,45,22,1.9)
    m.plate('spark',8,10,45,44,3,1)
    for (let i=-2;i<=2;i++) m.plate('rubber',8+i*9,10,45.6,2.7,22,1.5)
    portal(m,8,10,48,45)
  })
  add('loading shutter',m => {
    for (let i=0;i<5;i++) m.plate(i%2?'iron':'steel',8,i*3.9,47,46,3.6,1.5)
  },(node,e) => {
    const cycle = e.progress || 0
    node.position.y = 14 + 11*Math.sin(cycle*Math.PI)
    node.scale.y = 1 - .58*Math.sin(cycle*Math.PI)
  })
}

export function relay(add) {
  add('supply coil',m => {
    foundation(m,77,60)
    m.drum('steel',0,9,0,31,10,26)
    m.drum('iron',0,19,0,23,5,21)
    m.drum('dark',0,24,0,16,34,16)
    for (let i=0;i<12;i++) {
      const a=i*TAU/12
      m.drum('light',15.2*Math.cos(a),24,15.2*Math.sin(a),1.9,34,1.9,6)
    }
    m.drum('iron',0,58,0,21,6,21)
    m.drum('ivory',0,64,0,21,7,17)
    m.drum('team',0,71,0,14,5,10)
    m.drum('white',0,76,0,5,2,4)
    for (let i=0;i<10;i++) {
      const a = TAU*i/10
      m.drum('iron',Math.cos(a)*15.4,71,Math.sin(a)*15.4,1.3,1.2,1,6)
    }
    for (const s of sides) {
      m.plate('ivory',s*28,6,3,22,27,32,6,3)
      m.plate('team',s*28,32,3,20,9,28,5,2)
      m.grate(s*28,41,5,9,13,3)
      m.plate('lamp',s*28,20,19,7,1.9,1.4)
      m.pipe('steel',[s*29,41,-5],[s*29,54,-5],2.6)
      m.pipe('steel',[s*29,54,-5],[s*17,62,-5],2.6)
    }
    m.plate('iron',0,9,23,26,14,14,3,2)
    m.grate(0,23,23,14,7,3)
  })
  add('pulse',m => {
    m.drum('white',0,0,0,18,1.75,18)
    m.drum('team',0,1.75,0,18.5,1.5,18.5)
  },(node,e,t) => {node.position.y = 24+30*((t*.56)%1)})
}

export function turret(add) {
  add('sentry footing',m => {
    foundation(m,70,62)
    m.drum('steel',0,9,0,30,12,23)
    m.drum('team',0,21,0,22,8,18)
    m.drum('rubber',0,29,0,19,6,19)
    for (const s of sides) {
      m.plate('ivory',s*24,6,12,20,12,23,5,2.5)
      m.plate('lamp',s*24,12,23,7,2,1)
      m.drum('iron',s*24,18,11,6.5,1,6.5,8)
      m.drum('edge',s*24,19,11,4,1,4,8)
    }
  },(node,e) => {node.rotation.y = e.angle-Math.PI/2})
  add('sentry head',m => {
    m.plate('iron',0,33,0,43,14,37,10,1.7)
    m.plate('ivory',0,44,0,39,11,33,8,3)
    m.plate('team',0,54,0,26,4,22,5,1.3)
    m.plate('light',0,40,18.5,14,3,1.5)
    m.chevron(0,58.2,2,8)
    m.chevron(0,58.2,-3,8)
    for (const s of sides) {
      m.plate('rubber',s*23,49,13,14,1.65,5,1)
      hazard(m,s*23,50.5,13,12)
      m.pipe('iron',[s*23,39,21],[s*23,39,24],5.1,8)
    }
    m.mast(-13,55,-6,14)
    for (const s of sides) {
      const x = 23*s
      m.plate('iron',x,32,0,19,14,30,5,1)
      m.plate('team',x,45,-1,19,7,26,4,2)
      m.grate(x,52,0,10,13,4)
      m.pipe('steel',[x,39,13],[x,39,32],4.4)
      m.plate('ivory',x,33,32,13,12,11,2.6,1.2)
      m.plate('rubber',x,34,37.5,9,9,2)
      m.plate('light',x,37,38.6,6,3,.7)
    }
  },(node,e) => {node.position.z = e.firing ? -3.2 : 0})
}
