import { Bone, BufferAttribute, BufferGeometry, Color, Matrix4, MeshStandardMaterial } from 'three'
import legParts from '../../../../assets/units/firebat/07/leg-parts.json'
import { attachBattleWeatherCoat } from '../weather-coat.mjs'

// Battle palette for the cast plates. Tint the base metal before wear and lighting.
const castIron = new Color(0x948f87)

// The GLB contains batches per rigid part and surface. Store the local vertices
// in one shared stream. The animation nodes become bones, including the flexible
// sleeves, so material boundaries no longer require separate draw calls.
function pack(scene) {
  const parts = []
  const bones = []
  const root = new Bone()
  root.name = 'Suit'
  // Match leg-parts.json. Part zero stays on the authored pelvis.
  const lowerBones = ['Boot','Shin','Knee','Thigh'].flatMap(part=>['R','L'].map(side=>{
    const bone = new Bone()
    bone.name = part+'_'+side
    root.add(bone)
    return bones.push(bone)-1
  }))
  function visit(node, parent) {
    node.updateMatrix()
    // Static material batches in this export are in their parent joint's space.
    const joint = !node.isMesh || node.name.startsWith('Flex_') || !node.matrix.equals(identity)
    let bone = parent
    if (joint) {
      bone = new Bone()
      bone.copy(node, false)
      parent.add(bone)
      bones.push(bone)
    }
    if (node.isMesh) parts.push({mesh:node, index:bones.indexOf(bone), lower:node.parent.name==='F07'})
    for (const child of node.children) visit(child, bone)
  }
  const identity = new Matrix4()
  visit(scene, root)
  const total = parts.reduce((sum, p) => sum+p.mesh.geometry.attributes.position.count, 0)
  const geometry = new BufferGeometry()
  function attribute(name,size,Type=Float32Array) {
    const array = new Type(total*size)
    geometry.setAttribute(name, new BufferAttribute(array,size))
    return array
  }
  const position = attribute('position',3)
  const normal = attribute('normal',3)
  const uv = attribute('uv',2)
  const color = attribute('color',3)
  const metal = attribute('alloy',4)
  const skin = attribute('skinIndex',4,Uint16Array)
  const weight = attribute('skinWeight',4)
  const indices = []
  let base = 0
  for (const {mesh,index,lower} of parts) {
    const {geometry:g,material:m} = mesh
    const a = g.attributes
    const ids = lower ? legParts[mesh.userData.name??mesh.name] : null
    if(lower && ids?.length!==a.position.count) throw Error('Mismatched Firebat leg parts for '+mesh.name)
    position.set(a.position.array,base*3)
    normal.set(a.normal.array,base*3)
    uv.set(a.uv.array,base*2)
    for (const id of g.index.array) indices.push(base+id)
    const channel = m.name==='team' ? 1 : m.name.includes('heat') ? 2 : m.name==='Eyes' ? 3 : 0
    const metalColor = m.name==='cast' ? castIron : m.color
    const baseColor = channel ? [1,1,1] : metalColor.toArray()
    const surface = [m.roughness,m.metalness,m.map ? m.normalScale.x : 0,channel]
    for (let k=0; k<a.position.count; ++k) {
      const v = base+k
      for(let c=0;c<3;c++) color[v*3+c] = baseColor[c] * a.color.array[3*k+c]
      metal.set(surface,4*v)
      // Preserve rigid plates even where several shells overlap in height.
      const part = ids ? Number(ids[k]) : 0
      skin[4*v] = part ? lowerBones[part-1] : index
      weight[4*v] = 1
    }
    base += a.position.count
  }
  geometry.setIndex(indices)
  const atlas = parts.find(({mesh}) => mesh.material.map).mesh.material
  const maps = {map:atlas.map,normalMap:atlas.normalMap,roughnessMap:atlas.roughnessMap,metalnessMap:atlas.metalnessMap}
  return {root,geometry,maps}
}

function surfaceMaterial(maps, team) {
  const material = new MeshStandardMaterial({...maps,vertexColors:true,metalness:1,roughness:1,envMapIntensity:.78})
  material.customProgramCacheKey = () => 'firebat-07-enamel-v2'
  // Keep the renderer's lighting, shadow and color-management passes. Only
  // replace the scalar material inputs with each part's original GLB values.
  material.onBeforeCompile = shader => {
    shader.uniforms.teamTint = {value:team}
    shader.vertexShader = 'attribute vec4 alloy; varying vec4 surface;\n' + shader.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\n surface=alloy;')
    shader.fragmentShader = 'uniform vec3 teamTint; varying vec4 surface;\n' + shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor*surface.x,.16,.94);
        metalnessFactor *= surface.y * .72;
        if(surface.w > 2.5){
          totalEmissiveRadiance = vec3(1.4,.19,.012);
          diffuseColor.rgb *= vec3(1.,.07,.008);
        } else if(surface.w > 1.5){
          totalEmissiveRadiance = teamTint*2.1 + vec3(.085);
          diffuseColor.rgb *= teamTint;
        } else if(surface.w > .5){
          diffuseColor.rgb *= teamTint;
          totalEmissiveRadiance = .18*teamTint;
        }
      `)
      .replace('#include <normal_fragment_maps>', `
        vec2 mapScale = normalScale * surface.z;
        vec3 bump = texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        float suitPx = max(abs(dFdx(vViewPosition.x)),abs(dFdy(vViewPosition.y)));
        float relief = mix(1.,.32,smoothstep(.16,.52,suitPx));
        normal = normalize(tbn * vec3(bump.xy*mapScale*relief,bump.z));
      `)
  }
  return attachBattleWeatherCoat(material, {structure:false, snowWeight:.22, wetWeight:1.0})
}

export class SuitAsset {
  constructor({scene,animations}) {
    const {root,geometry,maps} = pack(scene)
    this.rig = root
    this.geometry = geometry
    this.maps = maps
    this.clips = animations
    this.materials = new Map()
  }
  material(tint) {
    if(!this.materials.has(tint)) this.materials.set(tint,surfaceMaterial(this.maps,new Color(tint)))
    return this.materials.get(tint)
  }
  dispose() {
    this.geometry.dispose()
    for(const mat of this.materials.values()) mat.dispose()
    for(const map of new Set(Object.values(this.maps))) {
      map.dispose()
      map.image.close?.()
    }
  }
}
