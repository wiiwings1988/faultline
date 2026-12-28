// PLACEHOLDER_WC3 / PLACEHOLDER_SC2. The same print is used on the
// turntable canvas and the brass cabinet's existing Three.js texture.
import {wc3Icons} from '../../../models/wc3/assets.ts'
import raynor from '../../../../../assets/placeholder-sc2/terran/ui/camp_raynor.webp'
import kerrigan from '../../../../../assets/placeholder-sc2/terran/ui/camp_kerrigan.webp'
import artanis from '../../../../../assets/placeholder-sc2/terran/ui/camp_artanis.webp'
import gunner from '../../../../../assets/placeholder-sc2/terran/ui/race_art_terran.webp'
import phoenix from '../../../../../assets/placeholder-sc2/terran/ui/race_art_protoss.webp'
import marine from '../../../../../assets/placeholder-sc2/hud-portraits/stills/marine.webp'
import templar from '../../../../../assets/placeholder-sc2/hud-portraits/stills/hightemplar.webp'
import zergling from '../../../../../assets/placeholder-sc2/hud-portraits/stills/zergling.webp'
import zealot from '../../../../../assets/placeholder-sc2/hud-portraits/stills/zealot.webp'
import eagle from '../../../../../assets/ui/v19/crest-terran.webp'

// The square is specified by its centre in the source image and size
// relative to the shorter side. Frame eyes above the turntable spindle.
type Print = [paper:string, art:string, x?:number, y?:number, size?:number]
const prints: Record<string,Print> = {
  tavern:           ['#942f1c',wc3Icons.Npbm],
  rumble:           ['#1c6072',wc3Icons.Obla],
  dimlights:        ['#71427f',wc3Icons.Udea],
  scribblin:        ['#99721f',templar,.49,.55,.98],
  terranupthenight: ['#247663',raynor,.39,.30,.59],
  zergshotgunyou:   ['#a63055',kerrigan,.41,.33,.66],
  sweethomealabama: ['#99703e',wc3Icons.Hmkg,.5,.55,.84],
  freebird:         ['#44588d',phoenix,.50,.47,.94],
  rawpower:         ['#aa3821',zergling,.51,.54,.98],
  suspiciousminds:  ['#6c3585',wc3Icons.Edem],
  americantrilogy:  ['#246954',artanis,.35,.43,.85],
  sand:             ['#91531e',gunner,.39,.44,.88],
  comradeship:      ['#894425',wc3Icons.Hpal],
  bloodelftheme:    ['#8b2837',wc3Icons.Hblm],
  grove:            ['#336548',wc3Icons.Ekee],
  keep:             ['#2d507d',wc3Icons.Hamg],
  clear:            ['#166077',eagle,.5,.5,1],
  rain:             ['#564077',marine,.51,.34,.97],
  snow:             ['#538297',zealot,.5,.44,.98],
  wind:             ['#568546',wc3Icons.Ofar],
}

const artwork = new Map<string,HTMLImageElement>()
const mounted = new WeakMap<HTMLCanvasElement,string>()

export function printRecordLabel(canvas:HTMLCanvasElement, id:string, diameter:number, refresh?:()=>void) {
  const [paper,art,x=.5,y=.51,size=.86]=prints[id]??prints.tavern
  const src=art || eagle
  mounted.set(canvas,id)
  let image=artwork.get(src)
  if(!image){
    image=new Image()
    image.src=src
    artwork.set(src,image)
  }

  function paint(picture?:HTMLImageElement) {
    // Rapid skips can finish image decoding out of order. Ejected discs
    // keep their original print, but the cabinet reuses a single canvas.
    if(mounted.get(canvas)!==id)return
    const c=canvas.getContext('2d')
    if(!c)return
    const scale=diameter/256
    c.save()
    c.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2)
    const circle=(radius:number,fill:string|CanvasGradient)=>{
      c.beginPath()
      c.arc(0,0,radius,0,Math.PI*2)
      c.fillStyle=fill
      c.fill()
    }
    const foil=c.createLinearGradient(-76,-98,76,98)
    foil.addColorStop(0,'#ba793b')
    foil.addColorStop(.3,'#ffe3a1')
    foil.addColorStop(.59,'#c8843c')
    foil.addColorStop(1,'#ffda82')
    circle(128,'#180e09')
    circle(125,foil)
    circle(120,paper)
    circle(111,foil)
    circle(108,'#100e12')
    c.save()
    circle(105,paper)
    c.clip()
    if(picture){
      const w=picture.naturalWidth,h=picture.naturalHeight
      const side=Math.min(w,h)*(art?size:1)
      const ox=Math.max(0,Math.min(w-side,(art?x:.5)*w-side/2))
      const oy=Math.max(0,Math.min(h-side,(art?y:.5)*h-side/2))
      c.imageSmoothingQuality='high'
      c.drawImage(picture,ox,oy,side,side,-105,-105,210,210)
    }
    const edge=c.createRadialGradient(0,0,66,0,0,106)
    edge.addColorStop(0,'#150b0500')
    edge.addColorStop(1,'#150b0580')
    circle(105,edge)
    c.restore()
    // Keep the spindle small enough to read the portrait at normal UI size.
    circle(10,'#190f0a')
    circle(8,foil)
    circle(4,'#151317')
    c.restore()
    refresh?.()
  }
  if(image.complete && image.naturalWidth)paint(image)
  else {
    paint()
    image.addEventListener('load',()=>paint(image),{once:true})
  }
}
