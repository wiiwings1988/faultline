// The sea mesh and rain contacts must agree on height at the same scene time.
export const oceanWaveShader=`
float oceanWaveHeight(vec2 p,vec3 wind,float time){
 vec2 d=wind.xy;float f=max(.16,wind.z);
 return (1.+f*.5)*sin(dot(p,d)*.038-time*(1.6+f*.6))+.7*sin(dot(p,vec2(-d.y,d.x))*.067-time*1.1);
}
`
