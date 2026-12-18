// Apply to the assembled helmet after its common AO pass, while the artist
// materials are still separate. Export folds the result into the pilot batch.
const {abs,sin,exp}=Math
const bell=(x,s)=>exp(-(x*x)/(s*s))
function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
function skin(x,y){
  const a=abs(x)
  const underBrow=bell(a-41,29)*bell(y-13-.13*(a-40),13)
  const cheek=bell(a-56,24)*bell(y+16,15)
  const cheekFold=bell(a-29+.53*(y+31),5)*bell(y+48,24)
  const furrow=bell(a-9-.16*(y-35),3)*bell(y-39,17)
  const nose=bell(a,24)*bell(y+28,13)
  const temple=smooth(67,104,a)
  const hairline=smooth(58,105,y+23*temple)
  const beard=smooth(-56,-106,y-42*temple-9*bell(a-55,17))
  const moustache=bell(y+49+.27*a,10)*smooth(45,32,a)
  const grain=sin(x*19.16+y*37.63)*sin(y*43.08-x*16.49)
  const stubble=Math.max(beard,moustache)*(.68+.22*grain)
  const warmth=nose*.76+cheek*.65
  const value=(1-.69*underBrow-.22*cheekFold-.19*furrow-.21*bell(y+37,4)*bell(a,26))
    *(1-.37*hairline)*(1-.27*temple)*(1+.028*grain)
  return [
    value*(1-.86*stubble)*(1+.08*warmth),
    value*(1-.74*stubble)*(1-.14*warmth),
    value*(1-.57*stubble)*(1-.15*warmth)
  ]
}

export function paintPilot(head){
  for(const part of head.children){
    const name=part.material?.name
    if(name!=='PilotSkin'&&name!=='PilotHair'&&name!=='PilotLocks')continue
    const {position,color}=part.geometry.attributes
    for(let i=0;i<position.count;i++){
      const x=position.getX(i)*1000, y=position.getY(i)*1000
      const ao=color.getX(i)
      if(name==='PilotSkin'){
        const [r,g,b]=skin(x,y)
        color.setXYZ(i,ao*r,ao*g,ao*b)
      }else{
        const v=ao*(.77+.24*sin(x*.37-y*.19)+.17*sin(y*.51+x*.61))
        color.setXYZ(i,v,v,v)
      }
    }
  }
}
