import {camera} from './model.mjs'
export const spacing=[7.76,5.70]
export function actor(s,i){
 const {field,phase,clip,classic}=s
 return {
   x:field?(i%4-1.5)*spacing[0]:0,
   z:field?(Math.floor(i/4)-1)*spacing[1]:0,
   t:(phase+i*.381966)%1,
   clip:classic&&clip===2?3:clip
 }
}
export function shot(s,w,h){
 const {field,angle,elevation,zoom,compact,clip}=s
 const aspect=w/h,ratio=Math.abs(Math.sin(angle))
 const projected=30.7*ratio+17.2*Math.abs(Math.cos(angle))
 const strike=clip===2
 const baseHeight=strike?8.55+1.20*ratio+.62*Math.sin(elevation):7.20+.88*ratio+.87*Math.sin(elevation)
 const limit=strike?(compact?11:12.4):(compact?8.85:10.9)
 const height=(field?Math.max(39/aspect,Math.max(31.2,(projected*Math.sin(elevation)+4.1*Math.cos(elevation))*1.32)):Math.max(limit/aspect,baseHeight))/zoom
 const center=field?[0,1.35,0]:strike?[.27,1.88,0]:[-.12,1.71,0]
 return camera(angle,elevation,center,height*aspect,height,[compact||field?0:.055,compact?.018:.04],field)
}
