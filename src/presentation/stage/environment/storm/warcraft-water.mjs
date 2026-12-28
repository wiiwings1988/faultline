import * as T from 'three'
import {getWarcraftScenery} from '../warcraft-scenery.mjs'
import {surveyWarcraft,warcraftVertices,shadeWarcraftRamps} from './warcraft-survey.mjs'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute,cameraViewMatrix,clamp,cos,float,mix,normalize,positionWorld,sin,smoothstep,transformNormalByViewMatrix,vec2,vec3} from 'three/tsl'
import {asTextureNode} from '../tsl-material.mjs'
import {depthTint,waterProfile} from './warcraft-depth.mjs'

const STEP=16,SPAN=64,LIFT=.54

// The existing deep river handles wave displacement and reflections. The
// wet bed shares its time, wind, light, terrain noise and weather exposure.
export function fordMaterial(uniforms,profile){
  const mat=new MeshStandardNodeMaterial({transparent:true,depthWrite:true,alphaTest:.035,roughness:.33,metalness:.07})
  mat.name='wc3.river.wash'
  const time=uniforms.terrainTime.mul(profile?.speed??1),wind=uniforms.stormPrevailing,wet=uniforms.terrainWet
  const tex=asTextureNode(uniforms.noiseMap)
  const mask=attribute('wash','vec4')
  const p=positionWorld.xz
  const noise=(v)=>tex.sample(v.div(256)).level(0).r
  const ripple=p.sub(wind.xy.mul(time.mul(wind.z.mul(1.4).add(1.3))))
  const coast=noise(p.mul(.049)).sub(.5).mul(.51).add(noise(p.mul(.18)).sub(.5).mul(.2))
  const depth=smoothstep(.04,.95,mask.y.add(coast.mul(.65)))
  const fringe=mask.x.add(coast.mul(profile ? .92 : .76))
  // Noise breaks up the contact line without creating isolated water
  // fragments on zero-coverage dry corners.
  const skin=smoothstep(.13,.78,fringe).mul(smoothstep(0,.16,mask.x))
  const bend=vec2(noise(ripple.mul(.037)),noise(ripple.yx.mul(.023))).sub(.5)
  const wave=ripple.add(bend.mul(14))
  const current=noise(wave.mul(vec2(.078,.223))).sub(.5)
  const curl=noise(wave.yx.mul(vec2(.143,.041))).sub(.5)
  const tide=sin(wave.x.mul(.065).add(wave.y.mul(.125)).sub(time.mul(1.8)).add(curl.mul(4.7)))
  const chop=cos(wave.y.mul(.268).sub(time.mul(1.9)).add(current.mul(5.2)))
  const foam=smoothstep(.52,.98,mask.x).oneMinus().mul(smoothstep(.24,.85,curl.add(tide.mul(.33)).add(.35)))
  const glint=smoothstep(.73,.99,chop.mul(.28).add(current.mul(.82)).add(.4))
  let base=mix(vec3(.028,.172,.166),vec3(.012,.067,.109),depth)
  let crest=vec3(.16,.32,.34).mul(glint.mul(.19).add(foam.mul(.39)).add(tide.mul(.018)))
  let opacity=mix(float(.61),float(1),depth)
  if(profile){
    const tint=attribute('waterTint','vec4')
    base=mix(vec3(...profile.shallows),vec3(...profile.basin),depth).mul(tint.rgb)
    // The 25-unit surf threshold comes from the native UI data. Disturb
    // this narrow fringe with the same wind and moving wave as the basin.
    const breaker=smoothstep(9,25,mask.w).mul(smoothstep(25,44,mask.w).oneMinus())
    const breakerBand=mask.x.sub(.52).abs()
    const line=smoothstep(.02,.31,breakerBand).oneMinus()
    const contact=smoothstep(.07,.33,mask.x).mul(smoothstep(.68,.97,mask.x).oneMinus())
    const foamEdge=breaker.mul(contact.mul(.65).add(.35)).add(line.mul(.67)).mul(
      smoothstep(.22,.87,current.add(chop.mul(.38)).add(.31)))
    const curlLight=smoothstep(.37,.8,curl.add(tide.mul(.29)).add(.22))
    crest=vec3(...profile.crest).mul(glint.mul(.18).add(foam.mul(.19))
      .add(foamEdge.mul(.29)).add(curlLight.mul(.034)))
    // Some original palettes have translucent deep colours. Do not let a
    // submerged navigation shelf dominate those colours from underneath.
    opacity=mix(tint.a.mul(.62).add(.22),float(.98),depth)
  }
  mat.colorNode=base.mul(curl.mul(.49).add(.92)).add(crest).mul(wet.mul(-.13).add(1))
  mat.roughnessNode=clamp(float(.39).add(curl.mul(.23)).sub(wet.mul(.09)),.18,.54)
  const n=normalize(vec3(current.mul(.27).add(tide.mul(.035)),1,curl.mul(.26).add(chop.mul(.064))))
  mat.normalNode=normalize(transformNormalByViewMatrix(n,cameraViewMatrix))
  mat.opacityNode=skin.mul(opacity).mul(mask.z)
  return mat
}

// Shared triangle winding with FieldSurvey. Open channels without a
// connected W3E surface keep the existing river and animated shoreline.
export function fordGeometry(grid,vertices,X,Z) {
  const {width,height,stride}=grid
  const {surface:y,wash:coverage,depth:deep,sea}=vertices
  const n=Math.min(SPAN,width-X)+1,m=Math.min(SPAN,height-Z)+1
  const indices=[],positions=[],mask=[],normals=[],colors=[]
  const useTint=!!waterProfile(grid)
  const lookup=new Int32Array(n*m).fill(-1)
  function emit(x,z,height,cover,depth,measured){
    const id=positions.length/3
    positions.push(x*STEP,height+LIFT,z*STEP)
    normals.push(0,1,0)
    mask.push(cover,depth,Math.max(0,Math.min(1,(height-sea)/6)),measured)
    if(useTint)colors.push(...depthTint(grid.tileset,measured))
    return id
  }
  function vertex(i,j){
    const local=j*n+i
    if(lookup[local]>=0)return lookup[local]
    const k=(Z+j)*stride+X+i
    lookup[local]=emit(X+i,Z+j,y[k],coverage[k],deep[k],vertices.measured?.[k]??0)
    return lookup[local]
  }
  const wet=(x,z)=>x>=0&&z>=0&&x<width&&z<height?grid.wet[z*width+x]:0
  function midpoint(a,b,cover){
    const x=(positions[3*a]+positions[3*b])/(2*STEP)
    const z=(positions[3*a+2]+positions[3*b+2])/(2*STEP)
    const height=(positions[3*a+1]+positions[3*b+1])/2-LIFT
    return emit(x,z,height,cover,(mask[4*a+1]+mask[4*b+1])/2,(mask[4*a+3]+mask[4*b+3])/2)
  }
  function wetEdge(a,b,other){
    if(!other||Math.max(mask[4*a],mask[4*b])>.001)return undefined
    // A one-cell wet channel may have dry corners on both banks. Its wet
    // shared edge is still water. Recover the midpoint symmetrically,
    // including where this edge belongs to two separate render blocks.
    return midpoint(a,b,other===2?.74:.6)
  }
  for(let j=0;j<m-1;j++)for(let i=0;i<n-1;i++){
    const k=(Z+j)*stride+X+i
    const cell=(Z+j)*width+X+i,water=grid.wet[cell]
    // Keep the feather on the wet side of authored dry walking cells.
    // This includes narrow bridges and ramp landings at the same height as
    // the ford. No separate painted puddle may cross their triangles.
    if(grid.walk[cell]&&!water)continue
    const cover=Math.max(coverage[k],coverage[k+1],coverage[k+stride],coverage[k+stride+1])
    if(!water&&cover===0)continue
    if(Math.max(y[k],y[k+1],y[k+stride],y[k+stride+1])<=sea)continue
    const a=vertex(i,j),b=vertex(i,j+1),c=vertex(i+1,j),d=vertex(i+1,j+1)
    if(water&&Math.min(coverage[k],coverage[k+1],coverage[k+stride],coverage[k+stride+1])<=.001){
      const x=X+i,z=Z+j
      const ab=wetEdge(a,b,Math.min(water,wet(x-1,z)))
      const bd=wetEdge(b,d,Math.min(water,wet(x,z+1)))
      const dc=wetEdge(d,c,Math.min(water,wet(x+1,z)))
      const ca=wetEdge(c,a,Math.min(water,wet(x,z-1)))
      if(cover===0||[ab,bd,dc,ca].some(id=>id!==undefined)){
        const center=midpoint(b,c,Math.max(water===2?.76:.63,(mask[4*b]+mask[4*c])/2))
        const ring=[a,ab,b,bd,d,dc,c,ca].filter(id=>id!==undefined)
        for(let e=0;e<ring.length;e++)indices.push(center,ring[e],ring[(e+1)%ring.length])
        continue
      }
    }
    indices.push(a,b,c,c,b,d)
  }
  if(!indices.length)return
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('wash',new T.Float32BufferAttribute(mask,4))
  if(useTint)g.setAttribute('waterTint',new T.Float32BufferAttribute(colors,4))
  g.setIndex(indices)
  g.computeBoundingSphere()
  return g
}

export function attachFords(ground,grid,vertices){
  const group=new T.Group()
  group.name='wc3.river'
  let material
  try {
    if(grid.waters)for(let z=0;z<grid.height;z+=SPAN)for(let x=0;x<grid.width;x+=SPAN){
      const geometry=fordGeometry(grid,vertices,x,z)
      if(!geometry)continue
      material??=fordMaterial(ground.uniforms,waterProfile(grid))
      const mesh=new T.Mesh(geometry,material)
      mesh.name='wc3.river.ford'
      mesh.renderOrder=1
      mesh.receiveShadow=true
      mesh.matrixAutoUpdate=false
      mesh.updateMatrix()
      group.add(mesh)
    }
    if(group.children.length){
      ground.root.add(group)
      group.updateMatrixWorld(true)
    }
  } catch(error) {
    dispose()
    throw error
  }
  function dispose(){
    group.removeFromParent()
    for(const child of group.children)child.geometry.dispose()
    group.clear()
    material?.dispose()
  }
  return dispose
}

// W3E already supplies the exact bed including every cliff and ramp. SCM
// ledge fitting must never recut that bed using a 72-unit terrace estimate.
export function originalWarcraft(layout,region,source){
  const grid=surveyWarcraft(region,layout,source??getWarcraftScenery(region))
  const vertices=warcraftVertices(region,grid)
  function sample(s,x,z){
    const gx=T.MathUtils.clamp(x/STEP,0,grid.width),gz=T.MathUtils.clamp(z/STEP,0,grid.height)
    const i=Math.min(grid.width-1,Math.floor(gx)),j=Math.min(grid.height-1,Math.floor(gz))
    const u=gx-i,v=gz-j,d=grid.stride,k=j*d+i
    return u+v<=1 ? s[k]*(1-u-v)+s[k+1]*u+s[k+d]*v :
      s[k+d+1]*(u+v-1)+s[k+1]*(1-v)+s[k+d]*(1-u)
  }
  // Decoration-only sampling. Copy the exact survey everywhere except
  // the trimmed non-walkable lips, including either side of a block seam.
  function heightAt(x,z){
    const delta=sample(vertices.bank,x,z)-sample(vertices.y,x,z)
    return Math.max(vertices.sea,region.heightAt(x,z)+delta)
  }
  function waterHeightAt(x,z){
    const bed=heightAt(x,z)
    return grid.sample(x,z) ? Math.max(bed,sample(vertices.surface,x,z)+LIFT) : bed
  }
  grid.displayHeightAt=heightAt
  let release
  return {
    heightAt,waterHeightAt,
    apply(ground){
      if(release)return
      const texture=ground.uniforms.stormField.value
      const previous=texture.image.data
      const channels=previous.slice()
      const dispose=attachFords(ground,grid,vertices)
      const restoreNormals=shadeWarcraftRamps(ground.root,grid,vertices,channels)
      const shore=ground.shoreMask
      const oldHeights=shore?.image.data
      if(oldHeights && grid.hasSource && grid.waters){
        // The weather shader's R=0 path always uses the global sea level.
        // Inland water instead needs its per-vertex elevation in B.
        const next=oldHeights.slice()
        for(let i=0;i<vertices.surface.length;i++){
          const top=vertices.surface[i]+LIFT
          if(vertices.coverage[i]<.5 || top<vertices.bank[i] || top<=vertices.sea+1)continue
          next[4*i]=255
          next[4*i+2]=Math.max(0,Math.min(255,Math.round((top+64)*255/320)))
        }
        shore.image.data=next
        shore.needsUpdate=true
      }
      texture.image.data=channels
      texture.needsUpdate=true
      ground.warcraftSurvey=grid
      release=()=>{
        dispose()
        restoreNormals()
        if(oldHeights){shore.image.data=oldHeights;shore.needsUpdate=true}
        texture.image.data=previous
        texture.needsUpdate=true
        ground.warcraftSurvey=undefined
        ground.releaseWarcraft=undefined
        release=undefined
      }
      ground.releaseWarcraft=release
    },
    restore(){release?.()},
  }
}
