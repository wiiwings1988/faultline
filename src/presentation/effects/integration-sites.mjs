// The seven-faction tree is the only consumer of the WC and crossover
// manifests. No dependency on the main checkout or offline scan products.
import {SC_HERO_FACILITIES} from '../../units/sc-hero-catalog.ts'
import {swarmCrystalSites} from './swarm-crystal-sites.mjs'
import {wcForts} from './wc-forts.mjs'
import {wcGroves} from './wc-groves.mjs'

export const integrationSites={...swarmCrystalSites,...wcForts,...wcGroves}
for(const facility of Object.values(SC_HERO_FACILITIES)){
  const prototype=swarmCrystalSites[facility.prototype]
  if(prototype)integrationSites[facility.id]=prototype
}
