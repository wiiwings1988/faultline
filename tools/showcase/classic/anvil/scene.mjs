import {camera,sample} from './model.mjs'
// Formation spacing clears the fully extended ram. All clips are in-place.
export const spacing=[8.5,7.1]
export function actor(s,i){
 const {field,phase,clip}=s
 return {
   x:field?(i%4-1.5)*spacing[0]:0,
   z:field?(Math.floor(i/4)-1)*spacing[1]:0,
   t:(phase+i*.381966)%1,
   clip
 }
}
export function shot(s,w,h){
 const {field,angle,elevation,zoom,compact,fit=1}=s
 const aspect=w/h,ratio=Math.abs(Math.sin(angle))
 const projected=33.7*ratio+21.2*Math.abs(Math.cos(angle))
 const baseHeight=(9.10+1.32*Math.sin(elevation)**2)/fit
 const limit=compact?11.15:12.15
 // Fixed framing across clips avoids a jump when the inspection cycle advances.
 const formationHeight=Math.max(34.8,(projected*Math.sin(elevation)+5.5*Math.cos(elevation))*1.39)/fit
 const height=(field?Math.max(45/aspect,formationHeight):Math.max(limit/aspect,baseHeight))/zoom
 const center=field?[.25,2.35,0]:[.55,2.52,.16]
 return camera(angle,elevation,center,height*aspect,height,[compact||field?0:.07,compact?.008:.034],field)
}

export function sampleActor(model,pose,s,i){
 const a=actor(s,i)
 let weight=1
 if(s.transition){
   const p=Math.min(1,s.transition.age/.12)
   weight=p*p*(3-2*p)
   sample(model,pose,s.transition.clip,(i*.381966)%1,a.x,a.z)
 }
 return sample(model,pose,a.clip,a.t,a.x,a.z,0,weight)
}
