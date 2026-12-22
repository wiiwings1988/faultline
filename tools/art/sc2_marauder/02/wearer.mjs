// Wearable core. All hard plates share the load bridge. The occupant's
// gold face shield is a recessed faceted lens, with no exposed head above.
import * as T from 'three'
import {loadImage,createCanvas} from '@napi-rs/canvas'
import {span} from './shell.mjs'
const b='BoneBack02'

// Bake a very small amount of the approved wearer's portrait into the
// opaque gold lens vertices. The glass shape, rim, lighting and highlights
// remain three-dimensional. No concept sheet or portrait texture at runtime.
async function shield(s){
  const img=await loadImage(new URL('../../../../docs/units/sc2_marauder/Marauder-02D-Impact.png',import.meta.url).pathname)
  const ctx=createCanvas(img.width,img.height).getContext('2d')
  ctx.drawImage(img,0,0)
  const data=ctx.getImageData(0,0,img.width,img.height).data
  const pos=[],rgb=[],indices=[]
  const nx=14,ny=17,lerp=T.MathUtils.lerp
  for(let j=0;j<=ny;j++){
    const t=j/ny,w=.077+.021*Math.sin(t*Math.PI)-.018*t
    for(let i=0;i<=nx;i++){
      const u=i/nx,r=2*u-1
      const x=lerp(lerp(1114,1297,u),lerp(1209,1357,u),t)/1774
      const y=lerp(lerp(332,305,u),lerp(578,549,u),t)/887
      const at=4*(Math.round(y*img.height)*img.width+Math.round(x*img.width))
      const light=new T.Color().setRGB(data[at]/255,data[at+1]/255,data[at+2]/255,T.SRGBColorSpace)
      // Deep amber around the gasket, a clear gold centre that remains
      // legible when the portrait is smaller than a dozen pixels.
      const transmission=1-.68*T.MathUtils.smoothstep(Math.abs(r),.62,1)
      const gold=transmission*(1-.76*T.MathUtils.smoothstep(t,.35,1))
      rgb.push(.23*gold+.88*light.r*transmission,.085*gold+.95*light.g*transmission,
        .006*gold+.84*light.b*transmission)
      pos.push(r*w,.988-.183*t,.190+.146*t+.016*Math.sin(t*Math.PI)-.012*r*r-.021*Math.max(0,Math.abs(r)-.72))
      const k=j*(nx+1)+i
      if(i<nx&&j<ny)indices.push(k,k+nx+1,k+nx+2,k,k+nx+2,k+1)
    }
  }
  const g=new T.BufferGeometry().setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('tint',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  s.add(b,'glass',g)
}

export async function wearer(s){
  // Laminated textile bellows overlap the belt in the compressed posture.
  s.loft('BoneBack01','joint',[
    [.563,0,.010,.308,.236,.055],[.663,0,.010,.370,.268,.067],
    [.780,0,.015,.402,.296,.071],
  ])
  for(let i=0;i<5;i++){
    const y=.583+i*.034,w=.344+i*.022,d=.258+i*.018
    s.loft('BoneBack01',i%2?'rubber':'joint',[
      [y,0,.017,w-.023,d-.021,.070],[y+.012,0,.017,w,d,.073],
      [y+.032,0,.020,w,d,.075],[y+.040,0,.020,w-.012,d-.020,.064],
    ])
  }
  s.loft(b,'joint',[
    [.683,0,.04,.355,.300,.079],[.752,0,.051,.498,.388,.104],
    [.865,0,.001,.559,.379,.078],[.996,0,-.012,.437,.335,.069],
  ])
  // Rear flexible spinal protection. Hard cheeks extend down into a chin skid.
  for(let i=0;i<4;i++)s.box('BoneBack01','steel',[0,.600+i*.042,-.129-i*.007],[.122,.043,.059],.010)
  span(s,b,'mirror',1,[
    {x:-.128,yz:[[.748,.292],[.835,.264],[.992,.170],[1.014,.116],[1.006,-.151],[.759,-.141],[.706,.071]]},
    {x:.128,yz:[[.748,.292],[.835,.264],[.992,.170],[1.014,.116],[1.006,-.151],[.759,-.141],[.706,.071]]},
  ])
  for(const side of [-1,1]){
    span(s,b,'mirror',side,[
      {x:.063,yz:[[.723,.373],[.765,.378],[.834,.314],[.975,.163],[.990,.079],[.745,.043],[.697,.198]]},
      {x:.126,yz:[[.730,.315],[.791,.313],[.845,.248],[.962,.212],[.994,.069],[.752,.020],[.700,.183]]},
      {x:.219,yz:[[.776,.226],[.806,.254],[.877,.223],[.952,.191],[.979,.105],[.804,.014],[.749,.162]]},
      {x:.269,yz:[[.800,.175],[.835,.213],[.880,.198],[.932,.180],[.957,.095],[.825,.038],[.793,.149]]},
    ])
    // Side window gasket and brow on the two swept-back planes.
    s.local([side*.153,.923,.212],[-.36,side*.32,-.38*side],()=>{
      s.box(b,'steel',[0,0,0],[.132,.087,.055],.015)
      s.box(b,'smoke',[0,-.002,.024],[.115,.061,.035],.011)
      s.box(b,'mirrorLight',[0,.043,.006],[.146,.032,.088],.011)
    })
    s.tube(b,'navy',[side*.061,.771,.357],[side*.109,.885,.235],.019,.014,8)
    for(let j=0;j<3;j++){
      const x=side*(.158+j*.018),y=.804+.013*j,z=.278-.012*j
      s.tube(b,'bolt',[x,y,z-.009],[x,y,z+.006],.009,.008,7)
      s.tube(b,'lamp',[x,y,z+.006],[x,y,z+.008],.005,.005,6)
    }
    s.box(b,'mirrorLight',[side*.106,1.009,.066],[.083,.067,.252],.022,[-.005,0,-side*.29])
    s.tube(b,'joint',[side*.21,.730,.065],[side*.244,.815,.020],.039,.047,8)
  }
  // Deep shadow behind the glass, extending under its outer chamfers.
  s.loft(b,'slot',[
    [.774,0,.270,.134,.108,.022],[.815,0,.239,.163,.173,.023],
    [.913,0,.169,.202,.163,.032],[.988,0,.122,.173,.126,.017],
  ])
  await shield(s)
  s.box(b,'steel',[0,.991,.178],[.185,.028,.044],.009,[-.38,0,0])
  s.box(b,'light',[0,1.009,.159],[.185,.041,.086],.011,[-.24,0,0])
  s.box(b,'navy',[0,1.012,-.023],[.161,.048,.291],.013)
  for(const z of [-.107,-.017,.073])s.box(b,'team',[0,1.041,z],[.131,.033,.088],.008)
  s.box(b,'team',[0,1.029,.136],[.112,.017,.068],.005,[-.26,0,0])
  s.loft(b,'team',[
    [.717,0,.320,.096,.102,.010],[.752,0,.323,.143,.111,.023],
    [.815,0,.306,.141,.067,.017],[.823,0,.300,.119,.054,.012],
  ])
  s.box(b,'mirrorLight',[0,.730,.361],[.152,.063,.079],.017,[-.21,0,0])
  s.box(b,'steel',[0,.766,.386],[.047,.012,.040],.005,[-.37,0,0])
}
