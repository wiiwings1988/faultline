import * as shader from './shaders.mjs'
import {newPose,sample} from './model.mjs'
import {actor,shot,spacing} from './scene.mjs'

export function makeRenderer(gl,models){
 const g=gl,T=g.TEXTURE_2D,F=g.FRAMEBUFFER
 function program(vs,fs){
   const p=g.createProgram()
   for(const [kind,source] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
     const s=g.createShader(kind)
     g.shaderSource(s,source);g.compileShader(s)
     if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s))
     g.attachShader(p,s)
   }
   g.linkProgram(p)
   if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p))
   const cache=new Map()
   const loc=name=>{if(!cache.has(name))cache.set(name,g.getUniformLocation(p,name));return cache.get(name)}
   return ()=>{g.useProgram(p);return loc}
 }
 const cast=program(shader.meshVert,shader.shadowFrag), body=program(shader.meshVert,shader.meshFrag),
       stage=program(shader.quadVert,shader.groundFrag), compose=program(shader.quadVert,shader.postFrag)
 const meshes=models.map(m=>{
   const vao=g.createVertexArray();g.bindVertexArray(vao)
   g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,m.vertices,g.STATIC_DRAW)
   g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,m.indices,g.STATIC_DRAW)
   let offset=0
   ;[3,3,3,2,2].forEach((n,i)=>{
     g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,52,offset);offset+=4*n
   })
   return vao
 })
 const quad=g.createVertexArray(), shadowSize=1536
 function tex(linear=false,repeat=false){
   const t=g.createTexture();g.bindTexture(T,t)
   g.texParameteri(T,g.TEXTURE_MIN_FILTER,linear?g.LINEAR:g.NEAREST)
   g.texParameteri(T,g.TEXTURE_MAG_FILTER,linear?g.LINEAR:g.NEAREST)
   for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(T,k,repeat?g.REPEAT:g.CLAMP_TO_EDGE)
   return t
 }
 const noise=tex(true,true), map=new Uint8Array(256*256)
 let seed=0x891338
 for(let i=0;i<map.length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;map[i]=seed&255}
 g.texImage2D(T,0,g.R8,256,256,0,g.RED,g.UNSIGNED_BYTE,map)
 const shadow=tex(), color=tex(true), depth=tex(),shadowFbo=g.createFramebuffer(),sceneFbo=g.createFramebuffer()
 function target(fbo,z,w,h,albedo){
   g.bindFramebuffer(F,fbo)
   g.bindTexture(T,z)
   g.texImage2D(T,0,g.DEPTH_COMPONENT24,w,h,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null)
   g.framebufferTexture2D(F,g.DEPTH_ATTACHMENT,T,z,0)
   if(albedo){
     g.bindTexture(T,albedo)
     g.texImage2D(T,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null)
     g.framebufferTexture2D(F,g.COLOR_ATTACHMENT0,T,albedo,0)
   }else{g.drawBuffers([g.NONE]);g.readBuffer(g.NONE)}
   if(g.checkFramebufferStatus(F)!==g.FRAMEBUFFER_COMPLETE)throw Error('Render target incomplete')
 }
 target(shadowFbo,shadow,shadowSize,shadowSize)
 let W=0,H=0
 const bind=(loc,name,i,texture)=>{
   g.uniform1i(loc(name),i)
   g.activeTexture(g.TEXTURE0+i);g.bindTexture(T,texture)
 }
 const poses=Array.from({length:12},()=>newPose(models[0]))

 function draw(options){
   const {angle,elevation,zoom,field,clip,phase,time,stride,compact}=options
   const w=g.drawingBufferWidth,h=g.drawingBufferHeight
   if(w!==W||h!==H){W=w;H=h;target(sceneFbo,depth,w,h,color)}
   const view=shot(options,w,h),height=view.height
   const id=+field,m=models[0],count=field?12:1
   for(let i=0;i<count;i++){
     const a=actor(options,i)
     sample(m,poses[i],a.clip,a.t,a.x,a.z)
   }
   const instances=(loc,projection)=>{
     g.bindVertexArray(meshes[0]);g.uniformMatrix4fv(loc('proj'),false,projection)
     for(let i=0;i<count;i++){
       if(projection===view.matrix){
         const {t}=actor(options,i)
         const m=options.effects&&clip===2&&!options.classic?Math.max(0,Math.min((t-.19)/.18,1,(.63-t)/.11)):0
         g.uniform1f(loc('flare'),m*m)
       }
       g.uniformMatrix4fv(loc('pose[0]'),false,poses[i].matrices)
       g.drawElements(g.TRIANGLES,m.indices.length,g.UNSIGNED_INT,0)
     }
   }
   const common=(loc)=>{
     g.uniformMatrix4fv(loc('sun'),false,view.sun)
     g.uniformMatrix3fv(loc('basis'),false,view.basis)
     g.uniform1f(loc('field'),id)
     bind(loc,'shadows',0,shadow);bind(loc,'noiseMap',1,noise)
   }
   g.bindFramebuffer(F,shadowFbo);g.viewport(0,0,shadowSize,shadowSize)
   g.enable(g.DEPTH_TEST);g.clear(g.DEPTH_BUFFER_BIT)
   instances(cast(),view.sun)
   g.bindFramebuffer(F,sceneFbo);g.viewport(0,0,w,h);g.clear(g.DEPTH_BUFFER_BIT)
   g.disable(g.DEPTH_TEST);g.bindVertexArray(quad)
   let loc=stage();common(loc)
   g.uniform4f(loc('framing'),view.width,view.height,...view.shift)
   g.uniform3f(loc('center'),...view.center)
   g.uniform2f(loc('unitGrid'),...spacing)
   g.uniform1f(loc('stride'),stride)
   g.drawArrays(g.TRIANGLES,0,3)
   g.enable(g.DEPTH_TEST);loc=body();common(loc)
   g.uniform1f(loc('time'),time)
   instances(loc,view.matrix)
   g.disable(g.DEPTH_TEST);g.bindVertexArray(quad)
   g.bindFramebuffer(F,null);loc=compose()
   bind(loc,'scene',0,color);bind(loc,'depth',1,depth)
   g.uniform2f(loc('pixel'),1/w,1/h)
   g.uniform1f(loc('scale'),height/(2*h*view.bound))
   g.uniform1f(loc('field'),id)
   g.drawArrays(g.TRIANGLES,0,3)
   return view
 }
 return draw
}
