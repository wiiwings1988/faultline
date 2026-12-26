import {buildOceanMaterial} from '../coastal/materials.mjs'
import {createWindUniforms, updateWindUniforms} from '../weather/wind-shader.mjs'

export class StormRiver {
  constructor(shoreMask, wind, size) {
    this.wind = wind
    this.air = createWindUniforms()
    const {material, uniforms} = buildOceanMaterial(shoreMask, {
      stormRiver: true,
      air: this.air,
      size,
    })
    this.uniforms = uniforms
    this.material = material
  }
  update(time, groundUniforms) {
    updateWindUniforms(this.air, this.wind, time)
    const u = this.uniforms
    u.coastalWind.value.copy(this.air.envWind.value)
    u.coastalTime.value = time
    u.coastalWet.value = groundUniforms.terrainWet.value
    u.coastalSnow.value = groundUniforms.coastalSnow.value
    // Reset both channels on a theme switch. The intake and the other
    // water blocks share these exact uniform nodes.
    u.industrialStrength.value = groundUniforms.industrialStrength?.value ?? 0
    u.industrialRain.value = groundUniforms.industrialRain?.value ?? 0
  }
  dispose() {this.material.dispose()}
}
