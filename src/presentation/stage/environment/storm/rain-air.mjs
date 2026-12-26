import {Fn,Loop,clamp,dot,exp,float,max,min,mix,smoothstep,vec2,vec3} from 'three/tsl'

// Begin at the depth-tested pixel and integrate towards the eye. The bank
// follows the terrain rather than crossing the silhouettes of roofs and tanks.
export function rainAir(u){
  const noise=p=>u.noiseMap.sample(p.div(256)).level(0).r
  return Fn(([rgb,world])=>{
    const rain=u.industrialRain
    const ratio=u.viewDirection.xz.div(min(-.02,u.viewDirection.y))
    const density=float(0).toVar()
    const gust=u.filmDrift.mul(1.63)
    Loop(4,({i})=>{
      const h=float(i).add(.45).mul(16)
      const p=world.xz.add(ratio.mul(h))
      const uv=p.add(8).div(u.coastalMapSize.add(16))
      const field=u.stormField.sample(uv).level(0)
      const bed=max(-36,field.b.mul(320).sub(64))
      const rise=world.y.add(h).sub(bed)
      const hollow=smoothstep(-4,12,rise).mul(smoothstep(18,63,rise).oneMinus())
      const shore=smoothstep(-36,3,bed).oneMinus()
      const shadow=field.g.mul(.49).add(shore.mul(.45)).add(.074)
      const eddy=p.sub(gust).add(vec2(.52,-.24).mul(rise))
      const pocket=noise(eddy.mul(vec2(.007,.016))).mul(.75)
        .add(noise(eddy.mul(.034).add(u.terrainTime.mul(.08))).mul(.25))
      density.addAssign(hollow.mul(shadow).mul(smoothstep(.31,.82,pocket)))
    })
    const scatter=exp(density.mul(rain.mul(rain)).mul(-.163)).oneMinus()
    const lum=dot(rgb,vec3(.23,.68,.09))
    const shadow=smoothstep(.05,.26,lum).mul(smoothstep(.28,.65,lum).oneMinus())
    const grade=rgb.mul(vec3(.89,.89,.855).sub(vec3(.13,.11,.13).mul(shadow)))
    // Preserve separation of saturated team paint, mineral clusters and
    // self-lit surfaces when compressing midtones under the cloud deck.
    const chroma=max(rgb.r,max(rgb.g,rgb.b)).sub(min(rgb.r,min(rgb.g,rgb.b)))
    const neutral=smoothstep(.08,.29,chroma).oneMinus()
    const contrast=mix(rgb,grade,smoothstep(.18,.99,rain).mul(smoothstep(.37,.82,lum).oneMinus()).mul(neutral))
    return mix(contrast,vec3(.48,.56,.58),clamp(scatter,0,.32))
  })
}
