import {existsSync} from 'node:fs'

// The legacy combat assertions inspect a real WebGL2 drawing buffer.
// A single-process SwiftShader renderer can spend longer compiling this
// battlefield than the entire smoke budget on Apple Silicon.
export function launchBattleBrowser(chromium,options={}) {
  const desktop=process.platform==='darwin'&&existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  const config=desktop
    ? {channel:'chrome',headless:true,args:['--enable-gpu']}
    : {args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}
  return chromium.launch({...config,...options})
}
