// PLACEHOLDER_WC3. The local build populates this module from .work/wc3.
// No binary data or local paths are stored in source, or sent over lockstep.
export const wc3Icons: Readonly<Record<string, string>> = {}
export const wc3TavernPortraits: Readonly<Record<string, string>> = {}
// PLACEHOLDER_SC2. Only supplied by the local crossover build.
export const tavernReaver: Readonly<{portrait:string, modelPack:string, voicePack:string}> | undefined = undefined
export const tavernRigs: Readonly<Record<string,string>> = {}
export const wc3Wires: Readonly<Record<string, string>> = {}
export const wc3ModelPacks: Readonly<Record<string, string>> = {}
export const wc3CommandPacks: Readonly<Record<string, string>> = {}
export const wc3PortraitPacks: Readonly<Record<string, string>> = {}
export type CombatSoundRoutes = {
  weapons: Readonly<Record<string,{launch?:string,impact?:string}>>
  spells: Readonly<Record<string,{cast?:string,hit?:string,end?:string}>>
}
export const wc3SoundRoutes: CombatSoundRoutes | undefined = undefined
export const wc3FactionCues: Readonly<Record<string,Readonly<Record<string,string>>>> = {}
export const wc3WeaponPack: string | undefined = undefined
export const wc3VoicePacks: Readonly<Record<string, string>> = {}
