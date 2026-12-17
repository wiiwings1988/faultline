// Independent reader for standard, non-randomized BZh streams in MPQ sectors.
// Format references: https://github.com/dsnet/compress/blob/master/doc/bzip2-format.pdf
// and https://recursiveai.org/onearchive/docs/bzip2-decoder/
class Bits {
  private data:Uint8Array
  private position=0
  constructor(data:Uint8Array){this.data=data}
  // All fields in the stream are big-endian, even when crossing a byte.
  take(n:number){
    const p=this.position
    if(p+n>this.data.length*8)throw Error('BZip2 扇区提前结束')
    this.position+=n
    if(n===1)return (this.data[p>>>3]>>>(7-(p&7)))&1
    let value=0
    for(let i=p;i<p+n;i++)value=value*2+((this.data[i>>>3]>>>(7-(i&7)))&1)
    return value
  }
  end(){
    const left=this.data.length*8-this.position
    if(left>7||this.take(left)!==0)throw Error('BZip2 扇区结尾异常')
  }
}

function moveFront(list:number[],i:number){
  const value=list[i]
  for(;i>0;i--)list[i]=list[i-1]
  list[0]=value
  return value
}

// Canonical codes with the same length form one contiguous interval.
function readTable(bits:Bits,size:number){
  const rows:number[][]=Array.from({length:21},()=>[])
  let length=bits.take(5)
  for(let symbol=0;symbol<size;symbol++){
    let adjustments=0
    while(true){
      if(length<1||length>20||adjustments>40)throw Error('BZip2 码长无效')
      if(!bits.take(1))break
      length+=bits.take(1)?-1:1
      adjustments++
    }
    rows[length].push(symbol)
  }
  const first=new Uint32Array(21)
  for(let n=1;n<=20;n++){
    first[n]=2*(first[n-1]+rows[n-1].length)
    if(first[n]+rows[n].length>2**n)throw Error('BZip2 编码表发生冲突')
  }
  return ()=>{
    let code=0
    for(let n=1;n<=20;n++){
      code=code*2+bits.take(1)
      const i=code-first[n]
      if(i>=0&&i<rows[n].length)return rows[n][i]
    }
    throw Error('BZip2 前缀码无效')
  }
}

function lastColumn(bits:Bits,column:Uint8Array){
  const bytes:number[]=[],bands=bits.take(16)
  for(let band=0;band<16;band++)if(bands&(0x8000>>>band)){
    for(let j=0;j<16;j++)if(bits.take(1))bytes.push(band*16+j)
  }
  const groups=bits.take(3),count=bits.take(15)
  if(!bytes.length||groups<2||groups>6||!count||count>18002)throw Error('BZip2 编码表数量异常')
  const order=Array.from({length:groups},(_,i)=>i),selectors=new Uint8Array(count)
  for(let i=0;i<count;i++){
    let rank=0
    while(bits.take(1))if(++rank>=groups)throw Error('BZip2 表索引越界')
    selectors[i]=moveFront(order,rank)
  }
  const tables=order.map(()=>readTable(bits,bytes.length+2))
  let n=0,weight=1
  for(const selector of selectors){
    const next=tables[selector]
    for(let j=0;j<50;j++){
      const symbol=next()
      if(symbol===bytes.length+1)return n
      if(symbol<2){
        // RUNA/RUNB encode the run as successive digits worth 1 or 2,
        // starting with the least significant digit, across selector changes.
        const end=n+(symbol+1)*weight
        if(end>column.length)throw Error('BZip2 重复段超过块长度')
        column.fill(bytes[0],n,end)
        n=end
        weight*=2
      }else{
        if(n>=column.length)throw Error('BZip2 数据块过长')
        column[n++]=moveFront(bytes,symbol-1)
        weight=1
      }
    }
  }
  throw Error('BZip2 数据块缺少结束符')
}

const crcTable=Uint32Array.from({length:256},(_,byte)=>{
  let crc=byte<<24
  for(let i=0;i<8;i++)crc=(crc<<1)^(crc<0?0x04c11db7:0)
  return crc
})

export function bzipSector(data:Uint8Array,expected:number):Uint8Array{
  if(!Number.isSafeInteger(expected)||expected<0||expected>16*1024*1024)throw Error('BZip2 解压长度超出限制')
  const bits=new Bits(data)
  if(bits.take(24)!==0x425a68)throw Error('地图扇区缺少 BZip2 数据头')
  const level=bits.take(8)-48
  if(level<1||level>9)throw Error('BZip2 块大小无效')
  // At most one extra count byte is stored per four plain bytes.
  const capacity=Math.min(level*100000,expected+Math.floor(expected/4))
  const column=new Uint8Array(capacity),next=new Uint32Array(capacity)
  const out=new Uint8Array(expected),starts=new Uint32Array(257)
  let position=0,combined=0,blocks=0
  while(true){
    const tag=bits.take(48),check=bits.take(32)
    if(tag===0x177245385090){
      if(check!==combined||position!==expected)throw Error('BZip2 扇区校验或长度不符')
      bits.end()
      return out
    }
    if(tag!==0x314159265359||position===expected||++blocks>1024)throw Error('BZip2 数据块异常')
    if(bits.take(1))throw Error('暂不支持旧式随机化 BZip2 数据块')
    let row=bits.take(24)
    const n=lastColumn(bits,column)
    if(row>=n)throw Error('BZip2 原始行号越界')
    // A stable counting sort recovers the BWT row permutation.
    starts.fill(0)
    for(let i=0;i<n;i++)starts[column[i]+1]++
    for(let i=1;i<starts.length;i++)starts[i]+=starts[i-1]
    for(let i=0;i<n;i++)next[starts[column[i]]++]=i
    const begin=position
    let last=-1,run=0
    for(let i=0;i<n;i++){
      row=next[row]
      const value=column[row]
      if(run===4){
        if(value>expected-position)throw Error('BZip2 重复段超过扇区长度')
        out.fill(last,position,position+value)
        position+=value
        run=0
      }else{
        if(position>=expected)throw Error('BZip2 输出超过扇区长度')
        out[position++]=value
        run=value===last?run+1:1
        last=value
      }
    }
    if(run===4)throw Error('BZip2 重复段缺少长度')
    let crc=0xffffffff
    for(let i=begin;i<position;i++)crc=(crc<<8)^crcTable[(crc>>>24)^out[i]]
    if((~crc>>>0)!==check)throw Error('BZip2 数据块校验失败')
    combined=(((combined<<1)|(combined>>>31))^check)>>>0
  }
}
