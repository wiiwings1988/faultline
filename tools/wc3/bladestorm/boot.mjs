// One local, pinned bake. No untrusted packs, external services or plug-ins.
export async function boot(packet) {
  const {manifest,boot,modules}=packet
  const decode=s=>Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0))
  const raw=decode(packet.pkb)
  const signature=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('')
  if(signature!=='ab388405eb1df037d26d097b9fecd3e616c50621c9d8c132994c69b298c30bee' ||
      signature!==manifest.sha256)throw Error('Unexpected BladeStorm bytes')
  const urls=new Map()
  try {
    await Promise.all(Object.entries(modules).map(async ([name,value])=>{
      const stream=new Blob([decode(value)]).stream().pipeThrough(new DecompressionStream('gzip'))
      const data=await new Response(stream).arrayBuffer()
      urls.set(name,URL.createObjectURL(new Blob([data],{type:name.endsWith('.js')?'text/javascript':'application/wasm'})))
    }))
    const {dotnet}=await import(urls.get('dotnet.js'))
    const runtime=await dotnet.withConfig(boot).withResourceLoader((_type,name)=>{
      if(!urls.has(name))throw Error('Missing local runtime component: '+name)
      return urls.get(name)
    }).create()
    const api=(await runtime.getAssemblyExports(boot.mainAssemblyName)).BladeStormBridge
    const summary=api.Open(raw)
    const [counts,...layers]=summary.split('\n')
    const textures=await Promise.all(layers.map(async line=>{
      const [path,mode,blend,nx,ny,flip]=line.split('|')
      if(!packet.textures[path])throw Error('Missing local texture: '+path)
      const image=new Image()
      image.src='data:image/png;base64,'+packet.textures[path]
      await image.decode()
      return {path,mode,blend,nx:Number(nx),ny:Number(ny),flip:flip==='1',image}
    }))
    return {textures,summary,signature,manifest,counts:counts.split('|').map(Number),
      reset(seed){api.Reset(seed)},
      step(enabled,x=0,y=0,z=0,yaw=0){
        const result=api.Step(enabled,x,y,z,yaw)
        return new Float32Array(result.buffer,result.byteOffset,result.byteLength/4)
      }}
  } finally {
    for(const url of urls.values())URL.revokeObjectURL(url)
  }
}
