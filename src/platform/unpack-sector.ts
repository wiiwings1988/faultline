// Independent TypeScript decoder. Fixed DCL code lengths follow the format
// documented in zlib/contrib/blast (Mark Adler). This is an altered version.
/* blast.h -- interface for blast.c
  Copyright (C) 2003, 2012, 2013 Mark Adler
  version 1.3, 24 Aug 2013

  This software is provided 'as-is', without any express or implied
  warranty.  In no event will the author be held liable for any damages
  arising from the use of this software.

  Permission is granted to anyone to use this software for any purpose,
  including commercial applications, and to alter it and redistribute it
  freely, subject to the following restrictions:
  1. The origin of this software must not be misrepresented; you must not
     claim that you wrote the original software. If you use this software
     in a product, an acknowledgment in the product documentation would be
     appreciated but is not required.
  2. Altered source versions must be plainly marked as such, and must not be
     misrepresented as being the original software.
  3. This notice may not be removed or altered from any source distribution.
  Mark Adler    madler@alumni.caltech.edu
 */

import {bzipSector} from './bzip-sector.ts'

type Tree=Array<Map<number,number>>
function alphabet(lengths:string):Tree{
  const tree:Tree=[]
  let word=0
  for(let n=1;n<=13;n++){
    word*=2
    const row=tree[n]=new Map<number,number>()
    for(let i=0;i<lengths.length;i++)if(parseInt(lengths[i],16)===n)row.set(word++,i)
  }
  return tree
}
const literal=alphabet('bcccccccc87cc7ccccccccccccdccccc4a8caca87789767876777787788cb79bc676657886b967667b66679899b8b9c8c566656665b756556a55558788abbcccddddddddddddddddddddddddddddddddddddddddddddddddccccccccccccccccccccccccccccccccccccccccccccccccdcdddcdddcddddcdddcccddddddddddd')
const lengthTree=alphabet('2333444555566677')
const distanceTree=alphabet('2445555666666666666666777777777777777777777777778888888888888888')

function explode(bytes:Uint8Array,expected:number){
  const mode=bytes[0],windowBits=bytes[1]
  if(bytes.length<3||mode>1||windowBits<4||windowBits>6)throw Error('PKWARE 数据头无效')
  const out=new Uint8Array(expected)
  let bit=16,position=0
  function take(n:number){
    if(bit+n>bytes.length*8)throw Error('PKWARE 数据提前结束')
    const p=bit>>3,b=bit&7
    bit+=n
    return ((bytes[p]|(bytes[p+1]<<8))>>>b)&((1<<n)-1)
  }
  function read(tree:Tree){
    let word=0
    for(let i=1;i<tree.length;i++){
      word=word*2+1-take(1)
      const symbol=tree[i].get(word)
      if(symbol!==undefined)return symbol
    }
    throw Error('无效的 PKWARE 前缀码')
  }
  for(;;){
    if(!take(1)){
      if(position>=expected)throw Error('文字数据超出扇区长度')
      out[position++]=mode?read(literal):take(8)
      continue
    }
    const symbol=read(lengthTree),extra=Math.max(0,symbol-7)
    const count=(symbol<8?[3,2,4,5,6,7,8,9][symbol]:8+(1<<extra))+take(extra)
    if(count===519)break
    const n=count===2?2:windowBits,distance=(read(distanceTree)<<n)+take(n)+1
    if(distance>position||position+count>expected)throw Error('无效的 PKWARE 重复段')
    for(let j=0;j<count;j++){out[position]=out[position-distance];position++}
  }
  if(position!==expected)throw Error('PKWARE 解压长度不符')
  return out
}

export async function inflateBounded(bytes:Uint8Array,expected:number){
  const stream=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('deflate'))
  const reader=stream.getReader(),out=new Uint8Array(expected)
  let total=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(value.length>expected-total){await reader.cancel();throw Error('解压数据超过声明长度')}
    out.set(value,total)
    total+=value.length
  }
  if(total!==expected)throw Error('压缩数据长度与目录不一致')
  return out
}

export async function unpackSector(data:Uint8Array,expected:number,flags:number):Promise<Uint8Array>{
  if(data.length===expected)return data
  if(!data.length||data.length>expected)throw Error('无效的地图扇区长度')
  if(flags&0x100)return explode(data,expected)
  if(flags&0x200){
    const method=data[0],payload=data.subarray(1)
    if(method===2)return inflateBounded(payload,expected)
    if(method===8)return explode(payload,expected)
    if(method===16)return bzipSector(payload,expected)
    throw Error('暂不支持地图压缩方式 0x'+method.toString(16))
  }
  throw Error('地图扇区数据不完整')
}
