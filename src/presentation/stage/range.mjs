import * as T from 'three'
import {W,H,rocks,coastalWalkable,mapLayout,mapSize,stormRegion,hasRelief} from '../../domain/shared.ts'

// The printed coordinate sheet, boundary walls and barriers share world units.
const grid=64, major=4*grid
function sheet(width,height) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas.getContext('2d')
}
function plane(mat) {
  const mesh=new T.Mesh(new T.PlaneGeometry(W,H),mat)
  mesh.rotation.x=-Math.PI/2
  mesh.position.set(W/2,0,H/2)
  return mesh
}

function floorMap(mapId='training') {
  const g=sheet(W*2,H*2)
  g.scale(2,2)
  g.fillStyle='#c9ced0'
  g.fillRect(0,0,W,H)
  // Faint variation in the individual modular floor plates.
  for(let x=0;x<W;x+=grid) for(let z=0;z<H;z+=grid) {
    g.fillStyle='rgba(255,255,255,'+(.038*(1+Math.sin(x*17.1+z*11.7)))+')'
    g.fillRect(x,z,grid,grid)
    g.fillStyle='#ffffff94'
    g.fillRect(x+1,z,1,grid)
    g.fillRect(x,z+1,grid,1)
    g.fillStyle=x%major===0?'#87939a':'#aab3b9'
    g.fillRect(x,z,x%major===0?1.3:.8,grid)
    g.fillStyle=z%major===0?'#87939a':'#aab3b9'
    g.fillRect(x,z,grid,z%major===0?1.3:.8)
    g.fillStyle='#65727a'
    g.fillRect(x-2,z-.45,4,.9)
    g.fillRect(x-.45,z-2,.9,4)
  }
  g.font='bold 10px monospace'
  for(let x=0;x<W;x+=major) for(let z=0;z<H;z+=major) {
    g.fillStyle='#596976aa'
    g.fillRect(x-6,z-1,12,2)
    g.fillRect(x-1,z-6,2,12)
    g.fillText(x+' / '+z,x+6,z+14)
    for(let d=16;d<major;d+=16) {
      g.fillRect(x+d,z,1,3)
      g.fillRect(x,z+d,3,1)
    }
  }
  // The transverse line is the zero-offset reference through both halves.
  g.fillStyle='#ae4639'
  g.fillRect(W/2-2,0,4,H)
  g.fillRect(0,H/2-2,W,4)
  for(let i=0;i<W;i+=16) g.fillRect(i,H/2-1,1,i%64?6:14)
  for(let i=0;i<H;i+=16) g.fillRect(W/2-1,i,i%64?6:14,1)
  for(const [x,y,team] of mapId==='training'?[[386,948,0],[1735,383,1]]:[]) {
    g.save()
    g.translate(x,y)
    g.scale(1,1.35)
    g.fillStyle=team?'#9f4c445e':'#38577575'
    g.font='900 41px Arial'
    g.fillText(team?'02':'01',0,0)
    g.fillRect(55,-28,3,28)
    g.font='bold 11px monospace'
    g.fillText('FAULTLINE',66,-17)
    g.fillText('TEST RANGE',66,-3)
    g.restore()
  }
  for (const {x,y,r} of mapLayout(mapId).rocks) {
    const gradient=g.createRadialGradient(x,y,r*.75,x,y,r*1.32)
    gradient.addColorStop(0,'#2f3b49a1')
    gradient.addColorStop(1,'#28394a00')
    g.fillStyle=gradient
    g.fillRect(x-r*1.35,y-r*1.35,2.7*r,2.7*r)
  }
  g.strokeStyle='#535d65'
  g.lineWidth=4
  g.strokeRect(8,8,W-16,H-16)
  const map=new T.CanvasTexture(g.canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

// Store only the coordinate labels in the atlas. The grid is evaluated in
// world units so the large map needs no 16k canvas and stays crisp up close.
function surveyMaterial(width,height) {
  const columns=Math.ceil(width/major),rows=Math.ceil(height/major)
  const g=sheet(columns*112,rows*24)
  g.font='bold 14px monospace'
  g.fillStyle='white'
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++)
    g.fillText(i*major+' / '+j*major,i*112+4,j*24+18)
  const atlas=new T.CanvasTexture(g.canvas)
  atlas.anisotropy=4
  const material=new T.MeshStandardMaterial({map:atlas,vertexColors:true,roughness:.84})
  material.onBeforeCompile=shader=>{
    shader.uniforms.surveySize={value:new T.Vector2(width,height)}
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform vec2 surveySize;
        float surveyLine(vec2 d,vec2 pixel,float halfWidth) {
          vec2 lines=1.-smoothstep(vec2(halfWidth)-.5*pixel,vec2(halfWidth)+.5*pixel,d);
          return max(lines.x,lines.y);
        }`)
      .replace('#include <map_fragment>','')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 coords=vec2(vMapUv.x,1.-vMapUv.y)*surveySize;
        vec2 pixel=max(fwidth(coords),vec2(.01));
        float spacing=max(pixel.x,pixel.y);
        vec2 block=mod(coords,256.);
        vec2 dMajor=min(block,256.-block);
        vec2 dMinor=abs(mod(coords+32.,64.)-32.);
        vec2 tick=abs(mod(coords+8.,16.)-8.);
        float details=1.-smoothstep(1.2,3.3,spacing);
        float minor=surveyLine(dMinor,pixel,.58)*(1.-smoothstep(3.,12.,spacing));
        float axis=surveyLine(abs(coords-.5*surveySize),pixel,2.);
        float ruler=max(surveyLine(vec2(tick.x,999.),pixel,.56)*step(dMajor.y,4.),
                        surveyLine(vec2(tick.y,999.),pixel,.56)*step(dMajor.x,4.));
        vec2 label=(block-vec2(5.,4.))/vec2(96.,22.);
        vec2 uv=(floor(coords/256.)+clamp(label,vec2(.01),vec2(.99)))/ceil(surveySize/256.);
        float textInk=texture2D(map,vec2(uv.x,1.-uv.y)).a*details;
        diffuseColor.rgb*=1.-.16*minor;
        diffuseColor.rgb*=1.-.36*surveyLine(dMajor,pixel,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.052,.065),.78*max(ruler*details,textInk));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.055,.026),axis);`)
  }
  return material
}

function surveyRange(region) {
  const {width,height}=mapSize(region.layout.id),step=16
  const nx=width/step,nz=height/step
  const root=new T.Group(),material=surveyMaterial(width,height)
  const low=new T.Color(0xb8c3c2),high=new T.Color(0xe1e4e6),ramp=new T.Color(0xe3bd76)
  const blocked=new T.Color(0x697987),water=new T.Color(0x397d99)
  root.name='storm.survey'
  // PlaneGeometry splits each cell along the same NE–SW diagonal used by
  // the elevation query. Keep the bed below the water for an exact shore.
  const ground=new T.PlaneGeometry(width,height,nx,nz)
  const p=ground.attributes.position,colors=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++) {
    const v=region.fieldAt(i%(nx+1)*step,Math.floor(i/(nx+1))*step)
    p.setZ(i,v.bed)
    const shade=!v.walk?blocked:v.ramp?ramp:v.bed>44?high:low
    shade.toArray(colors,3*i)
  }
  ground.setAttribute('color',new T.BufferAttribute(colors,3))
  ground.computeVertexNormals()
  const flood=new T.PlaneGeometry(width,height,width/major,height/major)
  const blue=new Float32Array(flood.attributes.position.count*3)
  for(let i=0;i<blue.length;i+=3)water.toArray(blue,i)
  flood.setAttribute('color',new T.BufferAttribute(blue,3))
  for(const geo of [ground,flood]) {
    const mesh=new T.Mesh(geo,material)
    mesh.rotation.x=-Math.PI/2
    mesh.position.set(width/2,geo===flood?region.fieldAt(0,0).water:0,height/2)
    mesh.receiveShadow=true
    mesh.castShadow=geo===ground
    root.add(mesh)
  }
  return root
}

export class Range {
  constructor(scene) {
    this.root=new T.Group()
    this.root.name='coordinate-whitebox'
    scene.add(this.root)
    this.training=new T.Group()
    this.root.add(this.training)
    scene=this.training
    const floor=plane(new T.MeshStandardMaterial({map:floorMap(),roughness:.84}))
    floor.receiveShadow=true
    scene.add(floor)
    this.blocks(scene)
  }
  setMap(map='training'){
    if(map==='coastal'&&!this.coastal){
      const root=this.coastal=new T.Group();this.root.add(root)
      const positions=[],uv=[],step=16
      for(let z=0;z<H;z+=step)for(let x=0;x<W;x+=step){
        if(!coastalWalkable({x:x+step/2,y:z+step/2}))continue
        for(const [a,b] of [[x,z],[x,z+step],[x+step,z],[x+step,z],[x,z+step],[x+step,z+step]]){positions.push(a,0,b);uv.push(a/W,1-b/H)}
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals()
      const ground=new T.Mesh(geo,new T.MeshStandardMaterial({map:floorMap('coastal'),roughness:.84}));ground.receiveShadow=true;root.add(ground)
      const water=plane(new T.MeshBasicMaterial({color:0x16424e}));water.position.y=-2;root.add(water)
      this.blocks(root,mapLayout('coastal').rocks,false)
    }
    const region=hasRelief(map)?stormRegion(map):undefined
    if(region && this.root.visible && this.region!==region) {
      if(this.storm){
        this.storm.removeFromParent()
        const materials=new Set()
        this.storm.traverse(n=>{
          n.geometry?.dispose()
          if(n.material)materials.add(n.material)
        })
        for(const m of materials){m.map?.dispose();m.dispose()}
      }
      this.region=region
      this.storm=surveyRange(region)
      if(region.layout.rocks.length)this.blocks(this.storm,region.layout.rocks,false,region.heightAt)
      this.root.add(this.storm)
    }
    this.training.visible=map==='training'
    if(this.coastal)this.coastal.visible=map==='coastal'
    if(this.storm)this.storm.visible=!!region&&this.region===region
  }
  blocks(scene,obstacles=rocks,wall=true,heightAt=()=>0) {
    // Each physical circle gets a low, chamfered calibration block of the same radius.
    const cap=new T.MeshStandardMaterial({color:0xdfe1df,roughness:.78})
    const inset=new T.MeshStandardMaterial({color:0x697780,roughness:.85})
    const face=new T.MeshStandardMaterial({color:0xbac3c7,roughness:.85})
    for(const [top,bottom,h,y,mat] of [[1,1,.1,.05,inset],[1,1,.42,.31,face],[.92,1,.08,.56,cap]]) {
      const geo=new T.CylinderGeometry(top,bottom,h,12)
      const instances=new T.InstancedMesh(geo,mat,obstacles.length)
      const m=new T.Matrix4()
      obstacles.forEach(({x,y:z,r},i)=>{
        m.makeScale(r,r,r).setPosition(x,y*r+heightAt(x,z),z)
        instances.setMatrixAt(i,m)
      })
      instances.receiveShadow=instances.castShadow=true
      scene.add(instances)
    }
    if(!wall)return
    const barrier=new T.Mesh(new T.BoxGeometry(W+8,192,12),face)
    barrier.position.set(W/2,96,-6)
    barrier.receiveShadow=true
    scene.add(barrier)
    for(let i=0;i<=W;i+=grid) {
      const strip=new T.Mesh(new T.BoxGeometry(i===W/2?5:1.4,192,1),i===W/2?new T.MeshStandardMaterial({color:0xba4233}):inset)
      strip.position.set(i,96,.5)
      scene.add(strip)
    }
  }
}
