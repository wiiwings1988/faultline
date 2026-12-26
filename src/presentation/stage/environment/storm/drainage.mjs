import {Fn,If,abs,clamp,dot,float,max,min,smoothstep,vec2,vec3} from 'three/tsl'

// The shallow grade of the old south loading flat. Its two drainage lines
// follow the foot of the rock and die out at either end of the shelf.
export function loadingFlat(p){
  const q=p.sub(vec2(2880,7732))
  return vec2(dot(q,vec2(.92,-.391)),dot(q,vec2(.391,.92)))
}

// All three consumers (surface, rain impacts and reflection rays) sample the
// same surface in metres of map space. Wind only moves the water normals.
export function createDrainage(u,noise,fieldAt){
  return Fn(([p])=>{
    const water=u.standingWater
    const grit=noise(p.mul(.242))
    const vein=noise(p.mul(.051).add(17.94))
    const moist=u.terrainWet.mul(smoothstep(.27,.78,vein.mul(.66).add(grit.mul(.34))).mul(.61).add(.39))
    const cover=vec3(moist,0,0).toVar()
    If(water.greaterThan(.002),()=>{
      const bed=fieldAt(p).b
      // Four neighbours on the 16-unit survey distinguish a flat mineral
      // terrace from a cliff. The rock channel describes material, not grade.
      const l=fieldAt(p.sub(vec2(16,0))).b,r=fieldAt(p.add(vec2(16,0))).b
      const a=fieldAt(p.sub(vec2(0,16))).b,b=fieldAt(p.add(vec2(0,16))).b
      const span=max(abs(l.sub(r)),abs(a.sub(b))).mul(320)
      const flat=smoothstep(3.2,10.5,span).oneMinus().mul(smoothstep(-32,-26,bed.mul(320).sub(64)))
      const bowl=clamp(l.add(r).add(a).add(b).sub(bed.mul(4)).mul(16),-.14,.14)
      const uv=loadingFlat(p)
      const rills=noise(vec2(uv.x.mul(.033),uv.y.mul(.119)).add(vein.mul(.74)))
      const warp=noise(p.mul(.012)).sub(.5).mul(22).add(vein.sub(.5).mul(10))
        .add(rills.sub(.5).mul(5))
      const v=uv.y.add(warp)
      const axis=vec2(uv.x,v)
      const basin=noise(axis.mul(vec2(.0058,.018))).mul(.62)
        .add(noise(axis.mul(vec2(.015,.038)).add(63.8)).mul(.38))
      const broken=vein.sub(.5).mul(.133).add(grit.sub(.5).mul(.091)).add(rills.sub(.5).mul(.111))
      // Separately sloping depressions beneath the cut and the hoist.
      // Short pinches of relatively high ground divide the flooded shelf.
      const hollow=(x,z,rx,rz,skew)=>{
        const reach=uv.x.sub(x)
        const q=vec2(reach.div(rx),v.sub(z).add(reach.mul(skew)).div(rz))
        return smoothstep(.05,1.28,dot(q,q)).oneMinus()
      }
      const apron=hollow(-12,9,126,24,.066)
      const shoulder=hollow(212,-5,85,27,-.147)
      const scar=hollow(83,37,54,10,.176)
      const sill=hollow(-58,-49,50,34,.20)
      const runout=hollow(-158,23,41,14,-.18).mul(.8)
      const spill=hollow(134,-14,40,13,-.216).mul(.82)
      const cuts=hollow(-42,42,39,6,.23).mul(.71)
      const swale=max(max(apron,shoulder),max(max(scar.mul(.81),sill),max(max(runout,spill),cuts)))
      const relief=basin.mul(.53).add(.133).add(swale.mul(.29)).add(bowl.mul(.52)).add(broken)
      // Gravel shoals remain exposed a little longer than adjacent silt.
      // Their footprint is stationary, including through wind reversals.
      const chip=smoothstep(.575,.81,grit.mul(.59).add(vein.mul(.41)))
      const level=relief.sub(float(.718).sub(water.mul(.206))).sub(chip.mul(.16))
      const fill=smoothstep(.008,.71,water).mul(flat)
      const pool=smoothstep(-.014,.033,level).mul(fill)
      const edge=smoothstep(-.072,-.013,level).mul(smoothstep(-.006,.048,level).oneMinus()).mul(fill)
      cover.assign(vec3(max(moist,min(1,pool.mul(.95).add(edge.mul(.34)))),pool,edge))
    })
    return cover
  })
}
