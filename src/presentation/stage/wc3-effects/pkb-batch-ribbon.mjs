// Consecutive points for one emitter/renderer, never between instances.
// Scripted beams follow spawn order. Free trails run from newest to oldest.
const STRIDE=14,MAX_POINTS=4096
const lerp=(a,b,t)=>a+(b-a)*t

export class PkbRibbon {
  points=new Float32Array(MAX_POINTS*STRIDE)
  order=new Uint32Array(MAX_POINTS)
  n=0
  info=null
  compare=(i,j)=>{
    const f=this.points
    return f[i+12]-f[j+12] || (this.scripted ? f[i+13]-f[j+13] || f[i+10]-f[j+10] :
      f[i+9]-f[j+9] || f[j+10]-f[i+10] || f[j+13]-f[i+13])
  }

  add(store,info,f,i,x,y,z,scale) {
    if(this.n===MAX_POINTS){store.dropped++;return false}
    const k=this.n*STRIDE,a=this.points
    if(this.n===0){
      this.info=info
      this.scripted=info.hasU??(f[i+9]!==-1)
    }
    if(!Number.isFinite(f[i+9]))this.scripted=false
    a[k]=x;a[k+1]=y;a[k+2]=z;a[k+3]=Math.abs(f[i+5]*scale)
    a[k+4]=f[i+14];a[k+5]=f[i+15];a[k+6]=f[i+16];a[k+7]=f[i+17]
    a[k+8]=f[i+9];a[k+9]=f[i+19];a[k+10]=f[i+1];a[k+11]=Math.floor(f[i+18])
    a[k+12]=f[i+8];a[k+13]=f[i+7]
    this.order[this.n++]=k
    return true
  }

  // Both vertices at a joined edge have identical coordinates even when
  // adjacent strip segments use different atlas tiles.
  edge(store,k,i,j,t,u,v0,v1,reverse) {
    const a=this.points
    const x=lerp(a[i],a[j],t),y=lerp(a[i+1],a[j+1],t),z=lerp(a[i+2],a[j+2],t)
    const r=lerp(a[i+4],a[j+4],t),g=lerp(a[i+5],a[j+5],t)
    const b=lerp(a[i+6],a[j+6],t),alpha=lerp(a[i+7],a[j+7],t)
    const nx=lerp(a[i+10],a[j+10],t),ny=lerp(a[i+12],a[j+12],t),nz=lerp(a[i+13],a[j+13],t)
    store.vertex(reverse?k+9:k,x-nx,y-ny,z-nz,u,v0,r,g,b,alpha)
    store.vertex(reverse?k:k+9,x+nx,y+ny,z+nz,u,v1,r,g,b,alpha)
  }

  strip(store,first,last) {
    const a=this.points,order=this.order,info=this.info
    const look=store.look
    // Project the local tangent into the camera plane. The ordering keys
    // are dead after sorting, so reuse their slots for the three offsets.
    for(let n=first;n<=last;n++){
      const i=order[n],prev=order[Math.max(n-1,first)],next=order[Math.min(n+1,last)]
      const dx=a[next]-a[prev],dy=a[next+1]-a[prev+1],dz=a[next+2]-a[prev+2]
      let x=dy*look.z-dz*look.y,y=dz*look.x-dx*look.z,z=dx*look.y-dy*look.x
      const len=Math.sqrt(x*x+y*y+z*z)
      if(len>1e-7){
        const scale=a[i+3]/len
        x*=scale;y*=scale;z*=scale
      }else{
        const side=store.cameraRight
        x=side.x*a[i+3];y=side.y*a[i+3];z=side.z*a[i+3]
      }
      a[i+10]=x;a[i+12]=y;a[i+13]=z
      if(!this.scripted)a[i+8]=(n-first)/(last-first)
    }
    for(let n=first;n<last;n++){
      const i=order[n],j=order[n+1]
      if(a[i]===a[j] && a[i+1]===a[j+1] && a[i+2]===a[j+2])continue
      let frame=a[i+11]%info.cells
      if(frame<0)frame+=info.cells
      const x=info.x+frame%info.nx*info.du
      const v=info.y+Math.floor(frame/info.nx)*info.dv
      // An atlas cannot use RepeatWrapping. Split exactly at integral U,
      // including backward motion across zero, to stay inside one cell.
      const u=a[i+8],du=a[j+8]-u
      let t0=0
      let tile=du<0?Math.ceil(u)-1:Math.floor(u)
      const sign=du<0?-1:1
      do {
        const t1=du===0 ? 1 : Math.min(1,(tile+(du<0?0:1)-u)/du)
        if(!(t1>t0)){store.invalid++;break}
        const k=store.reserve(info.group,(a[i]+a[j])*.5,(a[i+1]+a[j+1])*.5,(a[i+2]+a[j+2])*.5)
        if(k<0)break
        // The standard two triangles use corners [A-,A+,B+,B-].
        this.edge(store,k,i,j,t0,x+(u+du*t0-tile)*info.width,v,v+info.height,false)
        this.edge(store,k+18,i,j,t1,x+(u+du*t1-tile)*info.width,v,v+info.height,true)
        tile+=sign
        t0=t1
      }while(t0<1)
    }
  }

  flush(store) {
    const count=this.n
    this.n=0
    if(count<2)return
    const order=this.order.subarray(0,count)
    order.sort(this.compare)
    const a=this.points
    for(let start=0;start<count;){
      let n=start+1
      while(n<count && a[order[n]+12]===a[order[start]+12])n++
      if(n>start+1)this.strip(store,start,n-1)
      start=n
    }
  }
}
