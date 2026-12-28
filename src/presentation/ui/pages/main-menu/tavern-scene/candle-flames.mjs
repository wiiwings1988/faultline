import * as T from 'three'

// Positions are the tips of the wicks in the hall frame. Both point lights
// replace the former shelf lanterns, so the room's light count stays fixed.
export const barCandles = [
  {x:3.62, y:2.06, z:-9.56, power:5.2},
  {x:9.31, y:1.97, z:-9.58, power:4.9},
]

const {sin,cos} = Math
export function candlePower(t,i){
  const p=i*2.72
  return 1+.079*sin(t*3.6+p)+.059*sin(t*8.3+p*1.46)+
    .043*sin(t*14.5+p*.7)+.024*sin(t*21.3+p*2.2)
}

// A small solid volume. Its foot stays fixed on the wick while the airflow
// propagates upwards. The moving centroid drives the light and its halo.
export function makeFlame(root,glow,wick,index){
  const profile=[
    [0,.009,0xff6720],[.09,.047,0xffba4c],[.22,.059,0xffeeaa],
    [.35,.054,0xffefb8],[.51,.042,0xffd565],[.69,.029,0xffa421],
    [.83,.016,0xff7812],[.94,.008,0xff5206],[1,0,0xf74002]
  ]
  const rings=profile.length
  const geo=new T.LatheGeometry(profile.map(([h,r])=>new T.Vector2(r,h)),12)
  const pos=geo.attributes.position
  const neutral=pos.array.slice()
  pos.setUsage(T.DynamicDrawUsage)
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  for(let j=0;j<rings;j++){
    const c=new T.Color(profile[j][2])
    for(let k=j;k<pos.count;k+=rings)colors.setXYZ(k,c.r,c.g,c.b)
  }
  geo.setAttribute('color',colors)
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,.22,0),.4)
  const core=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true}))
  core.position.copy(wick)
  core.userData.dynamic=true
  root.add(core)
  const lamp=new T.PointLight(0xff993e,0,5.7,2)
  lamp.name='Tavern candle '+index
  root.add(lamp)
  const halo=glow(root,wick.x,wick.y+.13,wick.z,1,0xff8315,.36)
  const phase=index*2.09
  function update(t){
    const power=candlePower(t,index)
    const draft=.042*sin(1.59*t)+.022*cos(4.1*t+phase)
    const length=(index ? .41 : .445)*(.98+.76*(power-1)+.057*sin(10.6*t+phase))
    const width=1.01-.42*(power-1)
    for(let j=0;j<rings;j++){
      const h=profile[j][0],delay=t-.103*h
      const dx=h*h*(draft+.062*sin(6.71*delay+phase)+.038*sin(13.8*delay+phase*3))
      const dz=h*h*(.055*cos(5.1*delay+phase)+.019*cos(16.7*delay))
      for(let k=j;k<pos.count;k+=rings)
        pos.setXYZ(k,neutral[k*3]*width+dx,length*h,neutral[k*3+2]*width+dz)
      if(j===3)lamp.position.set(wick.x+dx,wick.y+length*h,wick.z+dz)
    }
    pos.needsUpdate=true
    core.material.color.setScalar(5.8*power)
    lamp.intensity=barCandles[index].power*power
    halo.position.copy(lamp.position)
    halo.scale.setScalar(1.16*power)
    halo.material.opacity=.46*power
    return power
  }
  // The room prepares materials and light anchors before its first tick.
  update(0)
  return update
}
