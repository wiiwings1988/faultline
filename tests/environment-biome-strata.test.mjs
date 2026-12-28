import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import test from 'node:test'
import {Group,MeshStandardMaterial} from 'three'
import {beddingFor,findToe,ridgeAt} from '../src/presentation/stage/environment/storm/natural-strata.mjs'

const assets=registerHooks({
  load(url,ctx,next){
    if(url.endsWith('/emblems.webp'))return {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(url)}
    return next(url,ctx)
  }
})
const {StormProps}=await import('../src/presentation/stage/environment/storm/props.mjs')
assets.deregister()

const styles=['tree','jungle','badlands','volcanic','desert','glacier','twilight']
const size={width:768,height:512}
const heightAt=x=>Math.max(14,14+.44*(400-x))
const region={
  heightAt,flags:[],vents:[],layout:{id:'storm',starts:[],bays:[],ores:[]},
  fieldAt:(x,z)=>({bed:heightAt(x),water:0,walk:x>435,ramp:z>180&&z<196,
    rock:.93,grass:.45,flowX:1,flowZ:0}),
}
function fixture(t){
  const rockMaterial=new MeshStandardMaterial(),atlas=new MeshStandardMaterial()
  const ground={rockMaterial,uniforms:{terrainWet:{value:0},coastalSnow:{value:0}}}
  const props=new StormProps(new Group(),{region,size,ground})
  t.after(()=>{props.dispose();atlas.dispose();rockMaterial.dispose()})
  function block(){
    props.populate()
    return props.blocks.get('0,0')
  }
  return {props,block,rockMaterial,atlas}
}

test('manual natural palettes preserve vegetation and rock topology and use the selected material',t=>{
  const {props,block,rockMaterial,atlas}=fixture(t)
  const original=block()
  assert.ok(original.outcrops>0&&original.scree>0&&original.blades.length>0)
  const [cliff,loose]=original.rocks.children
  const positions=new Set()
  for(const style of styles){
    props.setBiome(style,atlas)
    const part=block()
    assert.equal(part.outcrops,original.outcrops)
    assert.equal(part.scree,original.scree)
    assert.equal(part.rocks.children.length,2)
    for(const [i,m] of part.rocks.children.entries()){
      assert.equal(m.material,atlas)
      assert.deepEqual(m.geometry.index.array,original.rocks.children[i].geometry.index.array)
      assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    }
    const p=part.rocks.children[0].geometry.attributes.position
    assert.notDeepEqual(p.array,cliff.geometry.attributes.position.array)
    positions.add(p.array.slice(0,1500).join(','))
    const gravel=part.rocks.children[1].geometry.attributes.position
    assert.notDeepEqual(gravel.array,loose.geometry.attributes.position.array)
    for(let j=1;j<gravel.count;j+=9){
      const x=gravel.getX(j)
      if(x!==loose.geometry.attributes.position.getX(j))assert.ok(gravel.getY(j)-heightAt(x)<=.601)
    }
    assert.equal(part.blades.length,original.blades.length)
    for(const [i,blade] of part.blades.entries()){
      assert.deepEqual(blade.g.attributes.plantRoot.array,original.blades[i].g.attributes.plantRoot.array)
    }
  }
  assert.equal(positions.size,styles.length)
  props.setBiome(null,rockMaterial)
  const restored=block()
  assert.equal(restored.rocks.children[0].material,rockMaterial)
  assert.deepEqual(restored.rocks.children[0].geometry.attributes.position.array,cliff.geometry.attributes.position.array)
})

test('bedding follows the local fall line, with no talus on a flat shelf',()=>{
  const profile=beddingFor('badlands')
  const ridge=ridgeAt(profile,heightAt,364,160,.3)
  const toe=findToe(ridge,heightAt,364,160,20)
  assert.equal(toe.x,400)
  assert.equal(toe.z,160)
  assert.equal(findToe(ridgeAt(profile,()=>14,364,160,.3),()=>14,364,160,20),null)
  for(const style of ['road','orbital','facility','original',null])assert.equal(beddingFor(style),null)
})

test('source cells and industrial geometry cannot inherit a manual rock profile or stale prepared block',t=>{
  const {props,block,rockMaterial,atlas}=fixture(t)
  props.setBiome('tree',atlas)
  const saved=props.buildBlock(0,0,1)
  props.prepared.set('0,0',saved)
  props.setBiome('desert',atlas)
  assert.equal(props.prepared.size,0)
  assert.notEqual(block(),saved)
  props.setSourceCover(()=>2)
  props.setBiome('jungle',atlas)
  assert.equal(props.bedding,null)
  props.setSourceCover(undefined)
  props.setIndustrial(true,heightAt)
  props.setBiome('volcanic',rockMaterial)
  assert.equal(props.bedding,null)
  assert.equal(props.industrial,true)
})
