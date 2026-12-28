import {Texture} from 'three'

// The browser loader normally registers a blob URL, fetches it back, then
// revokes it for every embedded GLB image. The same bytes are already here.
// Intercept only the parser belonging to this SC field load. Leave external
// images, KTX, sampler assignment and the mip-to-HD upgrade path to Three.
export function embeddedImages(parser) {
  const plugin={name:'FieldEmbeddedBitmap'}
  if(typeof createImageBitmap!=='function'||!parser.sourceCache||
     typeof parser.loadImageSource!=='function')return plugin
  const standard=parser.loadImageSource
  parser.loadImageSource=function(index,loader){
    const src=this.json.images[index]
    if(loader?.isImageBitmapLoader!==true||src?.bufferView==null||
       !/^image\/(webp|png|jpeg|avif)$/i.test(src.mimeType))return standard.call(this,index,loader)
    const cached=this.sourceCache[index]
    if(cached)return cached.then(tex=>tex.clone())
    const load=this.getDependency('bufferView',src.bufferView).then(bytes=>
      createImageBitmap(new Blob([bytes],{type:src.mimeType}),{
        ...loader.options,colorSpaceConversion:'none',
      })).then(bitmap=>{
        const tex=new Texture(bitmap)
        tex.needsUpdate=true
        if(src.extras&&typeof src.extras==='object')Object.assign(tex.userData,src.extras)
        tex.userData.mimeType=src.mimeType
        return tex
      }).catch(error=>{
        // Retain the normal loader's error handling and avoid a promise cycle.
        if(this.sourceCache[index]===load)delete this.sourceCache[index]
        console.warn('Embedded bitmap decode failed, retrying with GLTFLoader',error)
        return standard.call(this,index,loader)
      })
    return this.sourceCache[index]=load
  }
  return plugin
}
