import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,
  abs,
  clamp,
  float,
  floor,
  fwidth,
  max,
  min,
  mix,
  mod,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl'
import {W,H,rocks,coastalWalkable,mapLayout,stormRegion,hasRelief} from '../../domain/shared.ts'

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
function surveyMaterial(width,height,pad=0) {
  const columns=Math.ceil(width/major),rows=Math.ceil(height/major)
  const g=sheet(columns*112,rows*24)
  g.font='bold 14px monospace'
  g.fillStyle='white'
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++)
    g.fillText(i*major+' / '+j*major,i*112+4,j*24+18)
  const atlas=new T.CanvasTexture(g.canvas)
  atlas.anisotropy=4
  const material=new MeshStandardNodeMaterial({map:atlas,vertexColors:false,roughness:.84,envMapIntensity:.22})
  const uSurveySize=uniform(new T.Vector2(width,height))
  const uSurveySpan=uniform(new T.Vector2(width+2*pad,height+2*pad))
  const uSurveyPad=uniform(pad)
  const invGridCols=vec2(1/columns,1/rows)
  const surveyLine=(d,pixel,halfWidth)=>{
    const lines=float(1.0).sub(smoothstep(vec2(halfWidth).sub(pixel.mul(0.5)),vec2(halfWidth).add(pixel.mul(0.5)),d))
    return max(lines.x,lines.y)
  }
  material.colorNode=Fn(()=>{
    const mapUv=uv()
    const coords=vec2(mapUv.x,float(1.0).sub(mapUv.y)).mul(uSurveySpan).sub(vec2(uSurveyPad))
    const pixel=max(fwidth(coords),vec2(0.01))
    const spacing=max(pixel.x,pixel.y)
    const block=mod(coords,float(256.0))
    const dMajor=min(block,vec2(256.0).sub(block))
    const dMinor=abs(mod(coords.add(32.0),float(64.0)).sub(32.0))
    const tick=abs(mod(coords.add(8.0),float(16.0)).sub(8.0))
    const details=float(1.0).sub(smoothstep(1.2,3.3,spacing))
    const inBounds=step(0.0,coords.x).mul(step(coords.x,uSurveySize.x)).mul(step(0.0,coords.y)).mul(step(coords.y,uSurveySize.y))
    const minor=surveyLine(dMinor,pixel,0.58).mul(float(1.0).sub(smoothstep(3.0,12.0,spacing)))
    const axis=surveyLine(abs(coords.sub(uSurveySize.mul(0.5))),pixel,2.0).mul(inBounds)
    const ruler=max(
      surveyLine(vec2(tick.x,999.0),pixel,0.56).mul(step(dMajor.y,4.0)),
      surveyLine(vec2(tick.y,999.0),pixel,0.56).mul(step(dMajor.x,4.0)),
    ).mul(inBounds)
    const label=block.sub(vec2(5.0,4.0)).div(vec2(96.0,22.0))
    const cellCoord=floor(clamp(coords,vec2(0.0),uSurveySize.sub(1.0)).div(256.0))
    const atlasUv=cellCoord.add(clamp(label,vec2(0.01),vec2(0.99))).mul(invGridCols)
    const textInk=texture(atlas,vec2(atlasUv.x,float(1.0).sub(atlasUv.y))).a.mul(details).mul(inBounds)
    let rgb=vertexColor().rgb
    rgb=rgb.mul(float(1.0).sub(minor.mul(0.16)))
    rgb=rgb.mul(float(1.0).sub(surveyLine(dMajor,pixel,1.0).mul(0.36)))
    rgb=mix(rgb,vec3(0.025,0.052,0.065),max(ruler.mul(details),textInk).mul(0.78))
    rgb=mix(rgb,vec3(0.42,0.055,0.026),axis)
    return vec4(rgb,1.0)
  })()
  return material
}

function plinthSkirtGeometry(width,height,step,topAt,baseY=-156) {
  const positions=[],normals=[],colors=[]
  const rimHi=new T.Color(0x7c8a97),rimLo=new T.Color(0x556473)
  const wallHi=new T.Color(0x414f5e),wallLo=new T.Color(0x161f2a)
  const ribHi=new T.Color(0x637384),ribLo=new T.Color(0x243140)
  const pushQuad=(ax,ay,az,bx,by,bz,cx,cy,cz,dx,dy,dz,nx,ny,nz,cTopA,cBot,cTopD)=>{
    positions.push(ax,ay,az, bx,by,bz, cx,cy,cz, ax,ay,az, cx,cy,cz, dx,dy,dz)
    for(let i=0;i<6;i++)normals.push(nx,ny,nz)
    colors.push(
      cTopA.r,cTopA.g,cTopA.b, cBot.r,cBot.g,cBot.b, cBot.r,cBot.g,cBot.b,
      cTopA.r,cTopA.g,cTopA.b, cBot.r,cBot.g,cBot.b, cTopD.r,cTopD.g,cTopD.b
    )
  }
  const addSegment=(x0,z0,x1,z1,nx,nz,coord0,coord1)=>{
    const t0=topAt(x0,z0),t1=topAt(x1,z1)
    const lip0=Math.max(baseY+18,t0-14),lip1=Math.max(baseY+18,t1-14)
    const rib=Math.abs(((coord0+coord1)*.5)%major)<step*.75
    pushQuad(x0,t0,z0, x0,lip0,z0, x1,lip1,z1, x1,t1,z1, nx,0,nz, rimHi,rimLo,rimHi)
    pushQuad(x0,lip0,z0, x0,baseY,z0, x1,baseY,z1, x1,lip1,z1, nx,0,nz,
      rib?ribHi:wallHi, rib?ribLo:wallLo, rib?ribHi:wallHi)
  }
  // South (+Z), North (-Z), East (+X), West (-X) with outward CCW winding
  for(let x=0;x<width;x+=step) addSegment(x,height,x+step,height,0,1,x,x+step)
  for(let x=width;x>0;x-=step) addSegment(x,0,x-step,0,0,-1,x,x-step)
  for(let z=height;z>0;z-=step) addSegment(width,z,width,z-step,1,0,z,z-step)
  for(let z=0;z<height;z+=step) addSegment(0,z,0,z+step,-1,0,z,z+step)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geo
}

function plinthMesh(width,height,step,topAt,baseY=-156) {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.14,envMapIntensity:.24})
  const mesh=new T.Mesh(plinthSkirtGeometry(width,height,step,topAt,baseY),mat)
  mesh.name='whitebox.plinth'
  mesh.receiveShadow=true
  mesh.castShadow=true
  return mesh
}

// Fill the same indexed PlaneGeometry lattice row by row. A full Storm
// survey has 297,025 vertices. Avoid large temporary arrays and let a live
// switch pause between rows, before allocating a material or GPU resources.
function* surveyRange(region) {
  const {width,height}=region.size,step=16,pad=256
  const totalW=width+2*pad,totalH=height+2*pad
  const nx=totalW/step,nz=totalH/step,stride=nx+1,count=stride*(nz+1)
  const low=new T.Color(0xb8c3c2),high=new T.Color(0xe1e4e6),ramp=new T.Color(0xe3bd76)
  const blocked=new T.Color(0x697987),water=new T.Color(0x397d99)
  const waterLevel=region.fieldAt(0,0).water
  const sampleClamped=(wx,wz)=>region.fieldAt(Math.max(0,Math.min(width,wx)),Math.max(0,Math.min(height,wz)))
  // PlaneGeometry splits each cell along the same NE–SW diagonal used by
  // the elevation query. Keep the bed below the water for an exact shore,
  // and extend a 256-unit horizontal border shelf so elevated south cliffs never expose a vertical wall.
  const positions=new Float32Array(count*3),colors=new Float32Array(count*3)
  const normals=new Float32Array(count*3),texcoords=new Float32Array(count*2)
  const indices=count>65535?new Uint32Array(nx*nz*6):new Uint16Array(nx*nz*6)
  let hasWater=false
  for(let z=0;z<=nz;z++){
    const wz=z*step-pad
    for(let x=0;x<=nx;x++){
      const i=z*stride+x,wx=x*step-pad
      const v=sampleClamped(wx,wz)
      positions[3*i]=x*step-totalW/2
      positions[3*i+1]=-(z*step-totalH/2)
      positions[3*i+2]=v.bed
      texcoords[2*i]=x/nx
      texcoords[2*i+1]=1-z/nz
      if(v.flooded||v.bed<=waterLevel+.5)hasWater=true
      const inside=wx>=0&&wx<=width&&wz>=0&&wz<=height
      const shade=!v.walk?blocked:inside&&v.ramp?ramp:v.bed>44?high:low
      shade.toArray(colors,3*i)
    }
    yield
  }
  // On a regular grid the two face cross products reduce to signed
  // height differences times the cell pitch. Accumulate in triangle
  // order and round on every Float32 write as computeVertexNormals does.
  function add(i,x,y){
    normals[3*i]+=x
    normals[3*i+1]+=y
    normals[3*i+2]+=step*step
  }
  let k=0
  for(let z=0;z<nz;z++){
    for(let x=0;x<nx;x++){
      const a=z*stride+x,b=a+stride,c=b+1,d=a+1
      indices[k++]=a;indices[k++]=b;indices[k++]=d
      indices[k++]=b;indices[k++]=c;indices[k++]=d
      const ha=positions[3*a+2],hb=positions[3*b+2],hc=positions[3*c+2],hd=positions[3*d+2]
      const ax=step*(ha-hd),ay=step*(hb-ha),cx=step*(hb-hc),cy=step*(hc-hd)
      add(a,ax,ay);add(b,ax,ay);add(d,ax,ay)
      add(b,cx,cy);add(c,cx,cy);add(d,cx,cy)
    }
    yield
  }
  const normal=new T.Vector3()
  for(let z=0;z<=nz;z++){
    for(let i=3*z*stride,end=i+3*stride;i<end;i+=3)normal.fromArray(normals,i).normalize().toArray(normals,i)
    yield
  }
  const root=new T.Group(),material=surveyMaterial(width,height,pad)
  root.name='storm.survey'
  const ground=new T.BufferGeometry()
  ground.setIndex(new T.BufferAttribute(indices,1))
  ground.setAttribute('position',new T.BufferAttribute(positions,3))
  ground.setAttribute('normal',new T.BufferAttribute(normals,3))
  ground.setAttribute('uv',new T.BufferAttribute(texcoords,2))
  ground.setAttribute('color',new T.BufferAttribute(colors,3))
  const groundMesh=new T.Mesh(ground,material)
  groundMesh.rotation.x=-Math.PI/2
  groundMesh.position.set(width/2,0,height/2)
  groundMesh.receiveShadow=true
  groundMesh.castShadow=true
  root.add(groundMesh)

  if(hasWater) {
    const flood=new T.PlaneGeometry(totalW-4,totalH-4,Math.max(1,Math.round(totalW/major)),Math.max(1,Math.round(totalH/major)))
    const blue=new Float32Array(flood.attributes.position.count*3)
    for(let i=0;i<blue.length;i+=3)water.toArray(blue,i)
    flood.setAttribute('color',new T.BufferAttribute(blue,3))
    const floodMesh=new T.Mesh(flood,material)
    floodMesh.rotation.x=-Math.PI/2
    floodMesh.position.set(width/2,waterLevel,height/2)
    floodMesh.receiveShadow=true
    root.add(floodMesh)
  }

  const plinth=plinthMesh(totalW,totalH,step,(x,z)=>sampleClamped(x-pad,z-pad).bed,-240)
  plinth.position.set(-pad,0,-pad)
  root.add(plinth)
  return root
}

function releaseRange(root){
  root.removeFromParent()
  const resources=new Set()
  root.traverse(node=>{
    if(node.isInstancedMesh)resources.add(node)
    if(node.geometry)resources.add(node.geometry)
    if(node.material)resources.add(node.material)
    if(node.material?.map)resources.add(node.material.map)
  })
  for(const resource of resources)resource.dispose()
  root.clear()
}

export class Range {
  constructor(scene) {
    this.root=new T.Group()
    this.root.name='coordinate-whitebox'
    scene.add(this.root)
    this.training=new T.Group()
    this.root.add(this.training)
    this.trainingBuilt=false
  }
  ensureTraining(){
    if(this.trainingBuilt)return
    this.trainingBuilt=true
    const scene=this.training
    const floor=plane(new T.MeshStandardMaterial({map:floorMap(),roughness:.84,envMapIntensity:.22}))
    floor.receiveShadow=true
    scene.add(floor)
    scene.add(plinthMesh(W,H,64,()=>0,-120))
    this.blocks(scene)
  }
  showReliefBlocks=true
  setReliefBlocksVisible(visible){
    const next=!!visible
    if(this.showReliefBlocks===next)return
    this.showReliefBlocks=next
    if(this.stormBlocks)this.stormBlocks.visible=next
  }
  #surveyBlocks(root,region){
    if(!region.layout.rocks.length)return null
    const blocks=new T.Group()
    blocks.visible=this.showReliefBlocks
    root.add(blocks)
    this.blocks(blocks,region.layout.rocks,false,region.heightAt)
    return blocks
  }
  #installSurvey(region,root,blocks){
    if(this.storm)releaseRange(this.storm)
    this.region=region
    this.storm=root
    this.stormBlocks=blocks
    if(blocks)blocks.visible=this.showReliefBlocks
    this.root.add(root)
    this.surveyWarmed=false
  }
  async prepareSurvey(region,{shouldYield,yieldFrame,compile,uploadTexture},current){
    const fresh=this.region!==region
    if(!fresh&&this.surveyWarmed)return current()
    let root,blocks
    try{
      await yieldFrame()
      if(!current())return false
      if(fresh){
        const rows=surveyRange(region)
        let row=rows.next()
        while(!row.done){
          if(shouldYield()){
            await yieldFrame()
            if(!current())return false
          }
          row=rows.next()
        }
        root=row.value
        blocks=this.#surveyBlocks(root,region)
      }else root=this.storm
      // Warm the actual meshes, including an earlier hidden survey built
      // during map acceptance. The terrain remains visible throughout.
      await yieldFrame()
      if(!current())return false
      const bed=root.children[0]
      if(!bed.geometry.boundingSphere)bed.geometry.computeBoundingSphere()
      uploadTexture(bed.material.map)
      await yieldFrame()
      if(!current())return false
      await compile(root)
      if(!current())return false
      await yieldFrame()
      if(!current())return false
      if(fresh)this.#installSurvey(region,root,blocks)
      this.surveyWarmed=true
      return true
    }finally{
      if(fresh&&root&&this.storm!==root)releaseRange(root)
    }
  }
  dispose(){
    releaseRange(this.root)
    this.region=this.storm=this.stormBlocks=null
  }
  setMap(map='training'){
    if(map==='training'&&this.root.visible)this.ensureTraining()
    if(map==='coastal'&&this.root.visible&&!this.coastal){
      const root=this.coastal=new T.Group();this.root.add(root)
      const positions=[],uv=[],step=16
      for(let z=0;z<H;z+=step)for(let x=0;x<W;x+=step){
        if(!coastalWalkable({x:x+step/2,y:z+step/2}))continue
        for(const [a,b] of [[x,z],[x,z+step],[x+step,z],[x+step,z],[x,z+step],[x+step,z+step]]){positions.push(a,0,b);uv.push(a/W,1-b/H)}
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals()
      const ground=new T.Mesh(geo,new T.MeshStandardMaterial({map:floorMap('coastal'),roughness:.84,envMapIntensity:.22}));ground.receiveShadow=true;root.add(ground)
      const water=plane(new T.MeshBasicMaterial({color:0x16424e}));water.position.y=-2;root.add(water)
      root.add(plinthMesh(W,H,64,()=>-2,-120))
      this.blocks(root,mapLayout('coastal').rocks,false)
    }
    const region=hasRelief(map)?stormRegion(map):undefined
    if(region && this.root.visible && this.region!==region) {
      const rows=surveyRange(region)
      let row=rows.next()
      while(!row.done)row=rows.next()
      this.#installSurvey(region,row.value,this.#surveyBlocks(row.value,region))
    }
    this.training.visible=map==='training'
    if(this.coastal)this.coastal.visible=map==='coastal'
    if(this.storm)this.storm.visible=!!region&&this.region===region
  }
  blocks(scene,obstacles=rocks,wall=true,heightAt=()=>0) {
    // Each physical circle gets a low, chamfered calibration block of the same radius.
    const cap=new T.MeshStandardMaterial({color:0xdfe1df,roughness:.78,envMapIntensity:.28})
    const inset=new T.MeshStandardMaterial({color:0x697780,roughness:.85,envMapIntensity:.24})
    const face=new T.MeshStandardMaterial({color:0xbac3c7,roughness:.85,envMapIntensity:.26})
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
