// PLACEHOLDER_SC2 / PLACEHOLDER_WC3. Replaced only by the local asset build.
export const orderWaypointPacks:Readonly<Record<string,string>>={}
export type Channel = readonly (readonly [number,number,number,number])[]
type Sprite = {rect:[number,number,number,number], width:number}
export const wcWaypointMinimap:undefined|{
  url:string, duration:number, core:Sprite, echo:Sprite & {alpha:Channel,scale:Channel}
}=undefined
export const scWaypointMinimap:undefined|{
  url:string, width:number, length:number, fade:number, colors:Record<string,number[]>
}=undefined
