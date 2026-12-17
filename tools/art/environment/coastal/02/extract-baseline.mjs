import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const source=new URL('../../../../../experiments/environment-03/review/r3/Faultline-Environment-03.html',import.meta.url)
const output=new URL('../../../../../assets/environment/coastal/02/',import.meta.url)
const html=await readFile(source,'utf8'),line=html.split('\n').find(s=>s.startsWith('const reviewTextures='))
if(!line)throw Error('Missing original 03.3 material atlas')
const data=JSON.parse(line.slice('const reviewTextures='.length).replace(/;$/,'')),records=[]
await mkdir(output,{recursive:true})
for(const [name,file]of [['land','land-source.png'],['apron','apron-source.jpg']]){
 const bytes=Buffer.from(data[name].split(',')[1],'base64')
 await writeFile(new URL(file,output),bytes)
 records.push({file,sourceKey:name,sha256:createHash('sha256').update(bytes).digest('hex')})
}
await writeFile(new URL('provenance.json',output),JSON.stringify({source:'experiments/environment-03/review/r3/Faultline-Environment-03.html',sourceSha256:createHash('sha256').update(html).digest('hex'),operation:'Exact base64 asset extraction; no resizing, cropping or recolouring',files:records},null,2)+'\n')
console.log('Extracted original 03.3 land and apron assets')
