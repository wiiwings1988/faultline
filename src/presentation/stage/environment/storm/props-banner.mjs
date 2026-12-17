import * as T from 'three'
import {seeded} from '../terrain/surface.ts'

// Keep the original 03.3 pennant tessellation, bindings and wind deformation.
// Rebind the two passes to this map's wind uniforms without touching the coast.
function clothPass(source,uniforms){
  const pass=source.clone()
  pass.onBeforeCompile=shader=>{
    source.onBeforeCompile(shader)
    Object.assign(shader.uniforms,uniforms)
    // Screen derivatives already give the view-facing side on a folded rag.
    shader.fragmentShader=shader.fragmentShader.replace(
      'normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)))*faceDirection;',
      'normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));')
  }
  pass.customProgramCacheKey=()=>source.customProgramCacheKey()+'.storm'
  return pass
}

/** Survey flags stand in pairs at selected cuts. Bind all braces to local soil. */
export function addBanners(parent,sites,coastal,uniforms,heightAt){
  const points=[],colours=[],anchors=[],levers=[],scales=[],triangles=[]
  const steel=[],metalColours=[],metalIndices=[]
  const up=new T.Vector3(0,1,0)
  function rod(start,end,bottom,top,hex){
    const a=new T.Vector3(...start),b=new T.Vector3(...end),d=b.clone().sub(a)
    const q=new T.Quaternion().setFromUnitVectors(up,d.clone().normalize())
    const part=new T.CylinderGeometry(top,bottom,d.length(),bottom>.7?8:5)
    const middle=a.add(b).multiplyScalar(.5)
    part.applyQuaternion(q).translate(middle.x,middle.y,middle.z)
    const color=new T.Color(hex),base=steel.length/3
    for(const v of part.attributes.position.array)steel.push(v)
    for(let i=0;i<part.attributes.position.count;i++)metalColours.push(color.r,color.g,color.b)
    for(const i of part.index.array)metalIndices.push(i+base)
    part.dispose()
  }
  function flag(x,z,n){
    const rnd=seeded(21+n*13),s=.98+rnd()*.24,y=heightAt(x,z)
    const top=y+66*s,eye=y+66*s*.963
    const tube=(a,b,r,t,c)=>rod([x,a,z],[x,b,z],r,t,c)
    tube(y-3,top+2,1.52*s,.87*s,0x514e45)
    tube(y-3,y+8,4.2,2.5,0x252b30)
    for(const f of [.18,.54,.66,.962,1.017]){
      const h=y+66*s*f
      tube(h-1,h+1,1.9,1.7,f>.9?0xbc8c5c:0x865535)
    }
    for(const side of [-1,1]){
      const X=x+9*side,Z=z+side*2,foot=heightAt(X,Z)
      rod([X,foot-2,Z],[X,foot+2,Z],3,2.6,0x865535)
      rod([X,foot+1,Z],[x,y+23*s,z],.8,.66,0x292b2e)
      rod([X,foot+1,Z],[x,y+40*s,z],.28,.22,0x5f5a4b)
    }
    const dye=new T.Color([0xd84c23,0xc75424,0xba4527,0xcb6932][n%4])
    const binding=new T.Color(0xe7b577)
    const tears=[[.71,.59,.05,.085],[.56,.83,.032,.067],[.66,.22,.023,.041],[.39,.61,.025,.043]]
    const columns=41,rows=19
    for(let j=0;j<=rows;j++){
      const v=j/rows
      for(let i=0;i<=columns;i++){
        const u=i/columns,k=scales.length,shade=(j>0&&j<rows ? .92 : .44)+.12*rnd()
        const tone=i<2?binding:dye
        points.push(x+67*u*s,eye-24*v*s,z-u*12*s)
        colours.push(tone.r*shade,tone.g*shade,tone.b*shade)
        anchors.push(x,eye,z)
        levers.push(u,v)
        scales.push(s)
        if(!i||!j)continue
        const tail=.805+.148*Math.sin(43*v+n)+.042*Math.sin(v*24)+.083*rnd()
        if(u>tail||((j===6||j===13||j===14)&&u>.51+.13*rnd()))continue
        if(tears.some(([a,b,w,h])=>Math.hypot((u-a)/w,(v-b)/h)<.85+.3*rnd()))continue
        if(j===rows&&i>11&&rnd()<.36)continue
        const prev=k-columns-1
        triangles.push(prev-1,prev,k,prev-1,k,k-1)
      }
    }
  }
  sites.forEach(({x,y},i)=>flag(x,y,i))
  const shore=coastal.plants
  const canvas=clothPass(shore.material,uniforms),depth=clothPass(shore.mesh.customDepthMaterial,uniforms)
  const metal=shore.metalMaterial.clone()
  function attach(positions,colors,index,material,name){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setIndex(index)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const mesh=new T.Mesh(geo,material)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
  const flags=attach(points,colours,triangles,canvas,'storm.survey.pennants')
  flags.geometry.setAttribute('shoreAnchor',new T.Float32BufferAttribute(anchors,3))
  flags.geometry.setAttribute('shoreLever',new T.Float32BufferAttribute(levers,2))
  flags.geometry.setAttribute('shoreScale',new T.Float32BufferAttribute(scales,1))
  flags.geometry.setAttribute('shoreKind',new T.BufferAttribute(new Float32Array(scales.length).fill(1),1))
  flags.geometry.boundingSphere.radius+=220
  flags.customDepthMaterial=depth
  attach(steel,metalColours,metalIndices,metal,'storm.survey.masts')
  return {dispose(){canvas.dispose();depth.dispose();metal.dispose()}}
}
