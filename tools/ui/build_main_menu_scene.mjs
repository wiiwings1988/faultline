import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {fileURLToPath} from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const worktreeRoot = path.resolve(__dirname, '../..')
const repoRoot = path.resolve(worktreeRoot, '../..')
const fbDir = path.join(repoRoot, 'experiments/firebat-field')
const outAssetDir = path.join(worktreeRoot, 'assets/ui/main-menu/scene')
const outPackFile = path.join(
  worktreeRoot,
  'src/presentation/ui/pages/main-menu/scene/packs/faultline-03-diorama.js',
)

fs.mkdirSync(outAssetDir, {recursive: true})
fs.mkdirSync(path.dirname(outPackFile), {recursive: true})

const snapshot = fs.readFileSync(path.join(fbDir, 'work/scene.html'), 'utf8')
const snapSha = crypto.createHash('sha256').update(snapshot).digest('hex')
if (snapSha !== '22198d7961df5c8ceb6cd4faa51ab76fcd469cb9e73b49ddfd06fdb3a678ee73') {
  throw new Error('Unexpected work/scene.html SHA-256: ' + snapSha)
}

// 1. Extract binary assets into assets/ui/main-menu/scene/
const bioMatch = /const bioEncoded="([A-Za-z0-9+/=]+)";/.exec(snapshot)
if (!bioMatch) throw new Error('Missing bioEncoded in work/scene.html')
fs.writeFileSync(path.join(outAssetDir, 'bio.bin'), Buffer.from(bioMatch[1], 'base64'))

const rawLine = snapshot.split('\n').find(l => l.includes('window.battle3=') && l.includes(',raw:{"hero":'))
if (!rawLine) throw new Error('Missing battle3 raw GLB line')
const rawJson = rawLine.slice(rawLine.indexOf(',raw:{') + 5, -1)
const rawObj = JSON.parse(rawJson)
for (const key of ['hero', 'iron', 'bug']) {
  if (!rawObj[key]) throw new Error('Missing raw GLB ' + key)
  fs.writeFileSync(path.join(outAssetDir, `${key}.glb`), Buffer.from(rawObj[key], 'base64'))
}
fs.copyFileSync(
  path.join(fbDir, 'dist/Firebat-Field-v2-Low.glb'),
  path.join(outAssetDir, 'firebat-field-low.glb'),
)

// 2. Extract Block 1 (WebGL2 battle3 core) and Block 2 (V19 review simulation & formations)
const script1Start = snapshot.indexOf('</main><script>') + '</main><script>'.length
const script1End = snapshot.indexOf('\n</script>\n<script>\nconst reviewTextures=', script1Start)
if (script1Start < 15 || script1End < 0) throw new Error('Cannot locate script1 boundaries')
let core = snapshot.slice(script1Start, script1End)

const simStart = snapshot.indexOf('function makeReviewSimulation(){', script1End)
const simEnd = snapshot.lastIndexOf("(function(){\n 'use strict';")
if (simStart < 0 || simEnd < 0) throw new Error('Cannot locate simulation boundaries')
const simCode = snapshot.slice(simStart, simEnd)

const oresMatch = /const ores=(\[\[168,160,87.*?\]\]);/.exec(snapshot)
if (!oresMatch) throw new Error('Cannot locate original mineral coordinates')
const oresLiteral = oresMatch[1]

function patch(tag, replacement) {
  const first = core.indexOf(tag)
  if (first === -1 || first !== core.lastIndexOf(tag)) {
    throw new Error('Patch anchor missing or ambiguous: ' + tag.slice(0, 90))
  }
  core = core.replace(tag, () => replacement)
}

core = core.replace(/const bioEncoded="[A-Za-z0-9+/=]+";/, '')
patch(
  `     const bytes=atob(bioEncoded)
     const field=new Uint8Array(1024*896*4)
     for(let i=0;i<field.length;i+=4)field[i]=255
     for(let z=0,j=0;z<896;z++){
        let x=bytes.charCodeAt(j)+256*bytes.charCodeAt(j+1)
        const last=x+bytes.charCodeAt(j+2)+256*bytes.charCodeAt(j+3)
        j+=4
        for(let at=(z*1024+x)*4,end=(z*1024+last)*4;at<end;at++)field[at]=bytes.charCodeAt(j++)
     }`,
  `     const bytes=bioBinary
     const field=new Uint8Array(1024*896*4)
     for(let i=0;i<field.length;i+=4)field[i]=255
     for(let z=0,j=0;z<896;z++){
        let x=bytes[j]+256*bytes[j+1]
        const last=x+bytes[j+2]+256*bytes[j+3]
        j+=4
        for(let at=(z*1024+x)*4,end=(z*1024+last)*4;at<end;at++)field[at]=bytes[j++]
     }`,
)
patch(
  ` for(const key of ['iron','hero','bug']){
   const str=atob(encoded[key]),src=new Uint8Array(str.length)
   for(let j=0;j<src.length;j++)src[j]=str.charCodeAt(j)
   rigs[key]=gpu.mesh(loadRig(src,key))
 }`,
  ` for(const key of ['iron','hero','bug']){
   rigs[key]=gpu.mesh(loadRig(encoded[key],key))
 }`,
)
core = core.replace(/,raw:\{"hero":"[\s\S]*?"\}\}/, '}')
patch('window.battle3=', 'battle3=')

const suitGlsl = fs.readFileSync(path.join(fbDir, 'suit.glsl'), 'utf8')
const soldierJs = fs.readFileSync(path.join(fbDir, 'soldier.js'), 'utf8')
  .replaceAll('window.suits', 'suitsStore')

patch('mat4 m=model*bone[int(ids.y+.5)];', 'mat4 m; if(ids.x>=1280.)m=model*armor[int(ids.y+.5)]; else m=model*bone[int(ids.y+.5)];')
patch('uniform mat4 model,projection,bone[19];', 'uniform mat4 model,projection,bone[19];\nlayout(std140) uniform FieldPose {mat4 armor[128];};')
patch('uniform float owned,serialSeed;', `uniform float owned,serialSeed;
uniform sampler2D paintMap,alloyMap,stampMap;
uniform vec4 fieldSurface[32];
uniform int measureMask,focusSlot;`)
patch('float rockLit=shadow(pos,N);', `if(measureMask>0){outputColor=vec4(vec3((markId>=80&&focusSlot==measureMask)?1.:0.),1.);return;}
 float rockLit=shadow(pos,N);`)
patch('if(mat==5||mat==11){\n    float slope=', suitGlsl + 'if(mat==5||mat==11){\n    float slope=')
patch('    let vao=null\n    for(let i=0;i<geos.length;i++){', `    let vao=null
    if(!shadowPass){
      const s=suitsStore
      bind(loc,'paintMap',7,s.maps[0]);bind(loc,'alloyMap',8,s.maps[1]);bind(loc,'stampMap',9,s.maps[2])
      g.activeTexture(g.TEXTURE0)
      g.uniform4fv(loc('fieldSurface[0]'),s[v.lod].lut)
      g.uniform1i(loc('measureMask'),v.mask||0)
    }
    for(let i=0;i<geos.length;i++){
      const it=geos[i]
      if(it.suit){
        g.bindBuffer(g.UNIFORM_BUFFER,suitsStore.ubo)
        g.bufferSubData(g.UNIFORM_BUFFER,0,it.suit)
        if(!shadowPass)g.uniform1i(loc('focusSlot'),it.slot)
      }`)
patch('  meshes(loc,false)\n  if(v.look)colonyLayer(v)', `  meshes(loc,false)
  if(v.mask){
    const pixels=new Uint8Array(w*h*4)
    g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,pixels)
    v.silhouette=pixels
    g.bindFramebuffer(F,null)
    return
  }
  if(v.look)colonyLayer(v)`)
const pushAnchor = '    list.push(body(geo,modelMatrix(x,lift,z,u.yaw,size),bones,burst*.56,a.ownerId,a.id))'
patch(pushAnchor, soldierJs + pushAnchor)
patch(' const quad=g.createVertexArray(), shadowSize=2048', ' const plume=initPlume(g,program)\n const quad=g.createVertexArray(), shadowSize=2048')
patch('  decals(marks,v.matrix,v.powder?10.2:.6)', '  decals(marks,v.matrix,v.powder?10.2:.6)\n  if(v.burn&&v.group.length)plume(v,depth)')
patch('   const dst=f.target||nearest(acid?our:foes,f.x2,f.y2)', '   if(src?.fieldSlot&&!view.legacy)return\n   const dst=f.target||nearest(acid?our:foes,f.x2,f.y2)')
patch('       const sourceColor=acid?', '       const sourceColor=f.source?.fieldSlot?[.053,.31,1.]:acid?')
patch('    if(burst>0)floorInk(x+r*cos(u.yaw)', '    if(burst>0&&(!a.fieldSlot||v.legacy))floorInk(x+r*cos(u.yaw)')
patch('   v.sparks=pulses', '   v.sparks=pulses\n   if(v.burn&&v.group.length)addPlumeLight(v)')
patch('uniform vec2 windClock;', 'uniform vec2 windClock;\nuniform vec3 stepPhase;')
patch(' vec4 p=m*vec4(pt,1.);', ` vec3 p0=pt;
 if(ids.x>=1280.&&ids.y>=110.){
    float s=sign(pt.x), w=1.-smoothstep(.50,1.17,pt.y);
    p0.z+=s*stepPhase.x*w;
    p0.y+=max(.0,s*stepPhase.y)*w;
 }
 vec4 p=m*vec4(p0,1.);`)
patch('        g.bindBuffer(g.UNIFORM_BUFFER,suitsStore.ubo)', '        g.uniform3fv(loc("stepPhase"),it.steps)\n        g.bindBuffer(g.UNIFORM_BUFFER,suitsStore.ubo)')

const fxSource = fs.readFileSync(path.join(fbDir, 'model/fx.mjs'), 'utf8')
const fxEndIdx = fxSource.indexOf('\nfunction volume(scene,steam,index){')
if (fxEndIdx < 0) throw new Error('Cannot slice model/fx.mjs')
const fxVolumeHeader = fxSource
  .slice(0, fxEndIdx)
  .replace("import * as T from 'three'", '')
  .replace('export const EFFECT_SPAN=10', '')

const plumeSource = fs.readFileSync(path.join(fbDir, 'plume.mjs'), 'utf8')
  .replace("import {Matrix4,Vector3,BoxGeometry} from 'three'\n", '')
  .replace("import {noiseVolume,volumeFS} from './model/fx.mjs'\n", '')
  .replace('window.initPlume=', 'const initPlume=')
  .replace('window.addPlumeLight=', 'const addPlumeLight=')
  .replaceAll('new Matrix4', 'new T.Matrix4')
  .replaceAll('new Vector3', 'new T.Vector3')
  .replaceAll('new BoxGeometry', 'new T.BoxGeometry')

const ASSETS_ROOT = '../../../../../../../assets'

const moduleCode = `// Auto-generated by tools/ui/build_main_menu_scene.mjs from experiments/firebat-field/
// Dedicated Main Menu background scene pack: 100% unmodified Firebat-Field-v2 / Environment-03
// WebGL2 + 2D FX peninsula clash (#07 Command Hub, 6-wheel mining trucks, Anvil-07 & yellow #07 mechs,
// Firebat-07 volumetric blue flames, pulsing purple Creep, Crown Reapers & 5 live weather presets).
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import landUrl from '${ASSETS_ROOT}/environment/coastal/02/land-source.png'
import apronUrl from '${ASSETS_ROOT}/environment/coastal/02/apron-source.jpg'
import bioBinary from '${ASSETS_ROOT}/ui/main-menu/scene/bio.bin'
import heroBinary from '${ASSETS_ROOT}/ui/main-menu/scene/hero.glb'
import ironBinary from '${ASSETS_ROOT}/ui/main-menu/scene/iron.glb'
import bugBinary from '${ASSETS_ROOT}/ui/main-menu/scene/bug.glb'
import firebatLowBinary from '${ASSETS_ROOT}/ui/main-menu/scene/firebat-field-low.glb'

let battle3 = null
let suitsStore = null

${fxVolumeHeader}

${plumeSource}

async function loadFirebatSuit(bytes) {
  const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : bytes.slice().buffer
  const model = await new GLTFLoader().parseAsync(ab, '')
  const root = model.scene
  const anim = new T.AnimationMixer(root)
  anim.clipAction(model.animations[0]).play()
  const parts = []
  root.traverse(o => { if (o.isMesh) parts.push(o) })
  let nv = 0, ni = 0
  for (const p of parts) {
    nv += p.geometry.attributes.position.count
    ni += p.geometry.index.count
  }
  const vertices = new Float32Array(nv * 11), mantle = new Float32Array(nv * 2), indices = new Uint32Array(ni)
  let start = 0, begin = 0
  const poseIds = parts.map((p, j) =>
    p.parent.name === 'F07' ? 110 + parts.slice(0, j).filter(q => q.parent.name === 'F07').length : j,
  )
  const atlas = parts.find(o => o.material.map).material
  const lut = new Float32Array(32 * 4)
  const palette = []
  parts.forEach(({geometry: g, material: m}, bone) => {
    const a = g.attributes
    if (!palette.includes(m)) palette.push(m)
    const id = palette.indexOf(m)
    const tag = m.name === 'Eyes' ? 1 : m.name.includes('heat') ? 2 : m.name === 'team' ? 3 : ['brass', 'gold', 'oxidised'].includes(m.name) ? 4 : 0
    lut.set([m.roughness, m.metalness, m.map ? m.normalScale.x : 0, tag], 4 * id)
    for (let j = 0; j < a.position.count; j++) {
      const o = start + j, i = o * 11, r = j * 3
      for (let k = 0; k < 3; k++) {
        vertices[i + k] = a.position.array[r + k]
        vertices[i + 3 + k] = a.normal.array[r + k]
        vertices[i + 6 + k] = [m.color.r, m.color.g, m.color.b][k] * a.color.array[r + k]
      }
      vertices[i + 9] = 1280 + id
      vertices[i + 10] = poseIds[bone]
      mantle[o * 2] = a.uv.array[j * 2]
      mantle[o * 2 + 1] = a.uv.array[j * 2 + 1]
    }
    for (const v of g.index.array) indices[begin++] = start + v
    start += a.position.count
  })
  const get = n => root.getObjectByName(n)
  const tips = ['Flare_R', 'Flare_L', 'Vent_R', 'Vent_L'].map(get)
  function pose(t, walk) {
    anim.setTime(t)
    root.updateMatrixWorld(true)
    const buf = new Float32Array(128 * 16)
    const hip = new T.Matrix4(), tmp = new T.Matrix4()
    for (const [j, p] of parts.entries()) {
      let m = p.matrixWorld
      if (walk && p.parent.name === 'F07') {
        hip.makeTranslation(0, 0.018 * Math.abs(walk), 0)
        m = tmp.multiplyMatrices(hip, m)
      }
      m.toArray(buf, poseIds[j] * 16)
    }
    return {
      buf,
      tips: tips.map((p, i) => [
        new T.Vector3().setFromMatrixPosition(p.matrixWorld).toArray(),
        (i < 2 ? new T.Vector3(0, -1, 0) : new T.Vector3(i === 2 ? -0.44 : 0.44, 0.096, -0.886)).transformDirection(p.matrixWorld).toArray(),
      ]),
    }
  }
  return {data: {vertices, mantle, indices}, pose, lut, tri: ni / 3, atlas: [atlas.map, atlas.roughnessMap, atlas.normalMap].map(x => x.image), bones: parts.length}
}

async function readFirebats(gl, lowBytes) {
  const low = await loadFirebatSuit(lowBytes)
  const maps = low.atlas.map(image => {
    const t = gl.createTexture(), texTarget = gl.TEXTURE_2D
    gl.bindTexture(texTarget, t)
    gl.texParameteri(texTarget, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(texTarget, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(texTarget, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(texTarget)
    return t
  })
  const ubo = gl.createBuffer()
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo)
  gl.bufferData(gl.UNIFORM_BUFFER, 128 * 64, gl.DYNAMIC_DRAW)
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo)
  return {high: low, low, ubo, maps}
}

${core}

${simCode}

const ORIGINAL_ORES = ${oresLiteral}
const LOOKS = {clear: 1, rain: 2, snow: 3, sand: 4, wind: 1}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('主菜单场景贴图加载失败'))
    img.src = src
  })
}

export async function createMainMenuBattlefieldScene(glCanvas, fxCanvas) {
  const gl = glCanvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false,
  })
  const fx = fxCanvas.getContext('2d')
  if (!gl || !fx) throw new Error('WebGL 2 unavailable for main menu scene')

  const [land, apron, suits] = await Promise.all([
    loadImage(landUrl),
    loadImage(apronUrl),
    readFirebats(gl, firebatLowBinary),
  ])
  suitsStore = suits

  const world = battle3.makeWorld(gl, land, ORIGINAL_ORES, {
    hero: heroBinary,
    iron: ironBinary,
    bug: bugBinary,
  }, apron)

  battle3.configureWind({strength: 0.75, direction: -18, autoGusts: true, events: []})

  let sim = null
  let scene = null
  let frameIndex = -1
  let currentWeather = 'clear'
  let simClock = 1.65
  let lastNow = null
  let curCx = 575
  let curCy = 290
  let curZoom = 1.0
  let lastW = 0
  let lastH = 0

  function makeView(w, h, previewOnly) {
    const t = scene.t
    const scale = Math.min(w / 1150, h / 647) * curZoom
    const v = battle3.cameraView(w, h, scale, curCx, curCy, 0.13, 0.70, t, 1, 0, LOOKS[currentWeather] ?? 1, 0)
    const wind = battle3.sharedWind(t)
    return Object.assign(v, {
      group: [],
      lod: 'low',
      mask: 0,
      burn: true,
      legacy: false,
      lightPlan: 0,
      clean: true,
      studyColony: true,
      studyWeather: currentWeather,
      previewOnly,
      envWind: [wind.x, wind.z, wind.strength],
      windImpulses: battle3.activeWindEvents(t),
      weatherIntensity: 0.82,
      thunderIntensity: currentWeather === 'rain' ? 0.78 : 0,
    })
  }

  function stepPreview(w, h) {
    battle3.captureWindEvents(scene)
    const v = makeView(w, h, true)
    world.draw(v, scene)
    battle3.paintFieldFX(fx, scene, v)
  }

  function resetSim(w, h, startSec = 1.65) {
    sim = makeReviewSimulation()
    setBattle(sim, 'snow')
    scene = sim.get()
    const roster = scene.squads.flat().filter(a => a.kind === 7)
    const units = [roster[3], roster[4], roster[6]]
    units.forEach((u, i) => { if (u) u.fieldSlot = i + 1 })
    frameIndex = 0
    stepPreview(w, h)
    const targetFrame = Math.max(0, Math.round(startSec * 30))
    while (frameIndex < targetFrame) {
      sim.advance(1 / 30)
      scene = sim.get()
      frameIndex++
      stepPreview(w, h)
    }
    simClock = frameIndex / 30
  }

  return {
    resetClock() {
      lastNow = null
    },
    draw({width, height, weather = 'clear', closeup = false, panYaw = 0, pointerX = 0, pointerY = 0, now = 0}) {
      const ratio = Math.min(1.5, window.devicePixelRatio || 1, 1920 / Math.max(1, width))
      const w = Math.max(320, Math.round(width * ratio))
      const h = Math.max(180, Math.round(height * ratio))
      if (w !== lastW || h !== lastH) {
        lastW = w
        lastH = h
        glCanvas.width = fxCanvas.width = w
        glCanvas.height = fxCanvas.height = h
      }

      const wantedWeather = LOOKS[weather] ? weather : 'clear'
      if (wantedWeather !== currentWeather) {
        currentWeather = wantedWeather
        battle3.configureWind({
          strength: currentWeather === 'sand' ? 1.35 : currentWeather === 'wind' ? 1.15 : 0.75,
          direction: -18,
          autoGusts: true,
        })
        resetSim(w, h, Math.min(simClock, 8.0))
      }

      const dt = lastNow === null ? 0.016 : Math.max(0, Math.min(0.08, (now - lastNow) * 0.001))
      lastNow = now

      const dragOffset = Math.max(-190, Math.min(190, -panYaw * 125))
      const baseCx = closeup ? 705 : 575
      const baseCy = closeup ? 286 : 290
      const targetZoom = closeup ? 1.42 : 1.0
      const targetCx = Math.max(410, Math.min(780, baseCx + dragOffset + pointerX * 14))
      const targetCy = baseCy - pointerY * 10

      const k = 1 - Math.exp(-dt * 7.5)
      curCx += (targetCx - curCx) * k
      curCy += (targetCy - curCy) * k
      curZoom += (targetZoom - curZoom) * k

      if (!sim || frameIndex < 0) {
        resetSim(w, h, 1.65)
      } else {
        simClock += dt
        if (simClock >= 16.5) {
          resetSim(w, h, 1.5)
        } else {
          const targetFrame = Math.round(simClock * 30)
          while (frameIndex < targetFrame) {
            sim.advance(1 / 30)
            scene = sim.get()
            frameIndex++
            if (frameIndex < targetFrame) stepPreview(w, h)
          }
        }
      }

      suitsStore = suits
      battle3.captureWindEvents(scene)
      const v = makeView(w, h, false)
      world.draw(v, scene)
      fx.clearRect(0, 0, w, h)
      battle3.paintFieldFX(fx, scene, v)
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

export default {createMainMenuBattlefieldScene}
`

fs.writeFileSync(outPackFile, moduleCode)
console.log('Generated', path.relative(worktreeRoot, outPackFile), Math.round(Buffer.byteLength(moduleCode) / 1024) + ' KB')
