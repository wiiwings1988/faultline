import {Mesh, OrthographicCamera, Scene, Texture, WebGLRenderer} from 'three'
import {makeRelief} from './geometry.mjs'
import {surface} from './surface.mjs'
import {windowStyles} from './windows.mjs'
import terran from '../../../../assets/hud/20/terran.webp'
import protoss from '../../../../assets/hud/20/protoss.webp'
import zerg from '../../../../assets/hud/20/zerg.webp'
import terranField from '../../../../assets/hud/20/terran.bin'
import protossField from '../../../../assets/hud/20/protoss.bin'
import zergField from '../../../../assets/hud/20/zerg.bin'

const plates = {
  terran: [terran,terranField], protoss:[protoss,protossField], zerg:[zerg,zergField],
}

function viewport(host,race) {
  const screenW=innerWidth, screenH=innerHeight
  // Two corner pieces. Their black insets and DOM hit areas use the same
  // dimensions. Never stretch them together across an ultrawide viewport.
  const steel=race==='terran'
  const port=Math.min(342,Math.max(steel ? 252 : 186,screenW*.21),screenW*.36)
  const bank=Math.min(528,Math.max(326,screenW*.325),screenW*.63)
  // Match the opening in the stamped metal. Keep the controls centred in the
  // recess, not in the entire plate (the upper reinforcement is much taller).
  const gauge=Math.min(.33,port/750,bank/750)
  const outer=steel ? 85*gauge : Math.min(34,screenW*.021)
  const inner=steel ? 79*gauge : Math.min(71,screenW*.044)
  const mid=steel ? (136-43)*gauge-1 : 22
  for (const [name,value] of Object.entries({port,bank,outer,inner,mid})) {
    host.style.setProperty('--helm-'+name,value+'px')
  }
  return {screenW,screenH,port,bank,outer,inner,gauge}
}

// One transparent, input-free HUD layer for both bezels. Does not resize,
// clear or change the stage's render targets, camera or visibility pass.
// The owning Hud ticks it; no second animation loop or wall clock.
export class Relief {
  themes = new Map()
  shapes = new Map()
  signature = ''
  lastTime = -1
  lastPulse = -1
  failed = false
  lost = false

  constructor(host) {
    this.host=host
    this.canvas=document.createElement('canvas')
    this.canvas.className='hud-relief'
    this.canvas.setAttribute('aria-hidden','true')
    host.prepend(this.canvas)
  }

  prepare(race) {
    if (this.themes.has(race)) return this.themes.get(race).ready
    const [url,field]=plates[race]
    const image=new Image()
    const theme={field}
    this.themes.set(race,theme)
    image.src=url
    theme.ready=image.decode().then(()=>{
      theme.windows=windowStyles(race,image)
      const atlas=new Texture(image)
      atlas.flipY=false
      atlas.needsUpdate=true
      theme.material=surface(race,atlas)
    }).catch(error=>{
      console.warn('HUD 外壳载入失败，保留旧版',race,error)
    })
    return theme.ready
  }

  init() {
    const canvas=this.canvas
    const context=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:true,powerPreference:'low-power'})
    if (!context) throw new Error('WebGL2 unavailable for HUD')
    this.renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:false})
    this.renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      throw new Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n') || 'HUD shader link failed')
    }
    this.renderer.setClearColor(0,0)
    this.scene=new Scene()
    this.camera=new OrthographicCamera(0,1,0,-1,.1,400)
    this.camera.position.z=160
    canvas.addEventListener('webglcontextlost',()=>{
      this.lost=true
      this.hide()
    })
    canvas.addEventListener('webglcontextrestored',()=>{
      this.lost=false
      this.signature=''
    })
  }

  hide() {
    if (this.host.hasAttribute('data-relief')) this.host.removeAttribute('data-relief')
  }

  clearShapes() {
    for (const shape of this.shapes.values()) shape.dispose()
    this.shapes.clear()
  }

  dispose() {
    this.lost = true
    this.hide()
    if (this.mesh && this.scene) {
      this.scene.remove(this.mesh)
      this.mesh = null
    }
    this.clearShapes()
    for (const theme of this.themes.values()) {
      theme.material?.uniforms?.uAtlas?.value?.dispose?.()
      theme.material?.dispose?.()
    }
    this.themes.clear()
    if (this.renderer) {
      this.renderer.dispose()
      this.renderer = null
    }
    if (this.canvas) {
      try {
        const gl = this.canvas.getContext('webgl2') || this.canvas.getContext('webgl')
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
      } catch { /* ignore */ }
      this.canvas.width = 0
      this.canvas.height = 0
      this.canvas.remove()
    }
    this.scene = null
    this.camera = null
  }

  render(race, width, scale, open, seconds, pulse) {
    if (this.failed || this.lost) return
    const theme=this.themes.get(race)
    if (!theme) this.prepare(race)
    if (!theme?.material) {
      this.hide()
      this.signature=''
      return
    }
    try {
      if (!this.renderer) this.init()
      const signature=[race,innerWidth,innerHeight,devicePixelRatio,scale].join()
      const layout=open ? (width*scale < innerWidth-1 ? 'drawer' : 'quick') : 'combat'
      if (signature!==this.signature) {
        this.clearShapes()
        this.viewport=viewport(this.host,race)
        const ratio=Math.min(devicePixelRatio,2,Math.sqrt(3600000/(innerWidth*innerHeight)))
        const w=Math.round(innerWidth*ratio), h=Math.round(innerHeight*ratio)
        if (this.canvas.width!==w || this.canvas.height!==h) this.renderer.setSize(w,h,false)
        this.camera.right=innerWidth
        this.camera.bottom=-innerHeight
        this.camera.updateProjectionMatrix()
        this.signature=signature
        this.layout=''
      }
      if (layout!==this.layout) {
        let shape=this.shapes.get(layout)
        if (!shape) {
          shape=makeRelief(race,theme.field,this.viewport,width,scale,open)
          this.shapes.set(layout,shape)
        }
        if (this.mesh) {
          this.mesh.geometry=shape
          this.mesh.material=theme.material
        } else {
          this.mesh=new Mesh(shape,theme.material)
          this.scene.add(this.mesh)
        }
        this.layout=layout
      } else if (seconds===this.lastTime && pulse===this.lastPulse) return
      const {uTime,uScale,uPulse}=theme.material.uniforms
      uScale.value=scale
      uTime.value=this.lastTime=seconds
      uPulse.value=this.lastPulse=pulse
      this.renderer.render(this.scene,this.camera)
      if (this.host.dataset.relief!==race) {
        for (const [name,value] of Object.entries(theme.windows)) this.host.style.setProperty(name,value)
        this.host.dataset.relief=race
      }
    } catch (error) {
      this.failed=true
      this.hide()
      this.clearShapes()
      this.renderer?.dispose()
      console.warn('HUD 三维层未能启用，保留旧版',error)
    }
  }
}
