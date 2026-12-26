// PLACEHOLDER_SC2: Auto-transpiled from StarCraft II TRaynor01 MapScript.galaxy
// Pure deterministic 20 Hz TypeScript coroutine module. Do not edit by hand.
// eslint-disable @typescript-eslint/no-explicit-any
import type { GalaxyMissionModule, GalaxyRuntimeHost } from '../galaxy-host.ts'

export const missionScript: GalaxyMissionModule = {
  id: 'TRaynor01',
  mount(rt: GalaxyRuntimeHost) {
    let gv_p1_USER: any = 0;
    let gv_p2_DOMINION_RED: any = 0;
    let gv_p3_RIKSVILLE_YELLOW: any = 0;
    let gv_p4_ACTORS_BLUE: any = 0;
    let gv_p5_RIKSVILLE_PUSHY: any = 0;
    let gv_gameOver: any = false;
    let gv_inCinematic: any = false;
    let gv_raynor: any = null;
    let gv_tutorialWindowclosed: any = false;
    let gv_dogmeat: any = null;
    let gv_crazyOldClarice: any = null;
    let gv_roadblockTransmission: any = 0;
    let gv_roadblockActor01: any = null;
    let gv_roadblockActor02: any = null;
    let gv_roadblockActor03: any = null;
    let gv_mutteringJohn: any = null;
    let gv_southieTarget: any = null;
    let gv_viking01: any = null;
    let gv_viking02: any = null;
    let gv_viking03: any = null;
    let gv_dropGroup: any = null;
    let gv_riksvilleTownSquareDominion: any = null;
    let gv_riksvilleTownSquareReavler: any = null;
    let gv_southieTransmission: any = 0;
    let gv_southieSpeaker: any = null;
    let gv_onTheMove: any = false;
    let gv_escapeJerks: any = null;
    let gv_escapeCivilians: any = null;
    let gv_escapeCivillansFinalOrderIssued: any = false;
    let gv_escapeRevealer: any = null;
    let gv_civMarchActor02: any = null;
    let gv_civMarchActor03: any = null;
    let gv_civMarchSpeaker01: any = null;
    let gv_civMarchSpeaker02: any = null;
    let gv_civMarchSpeaker03: any = null;
    let gv_compoundClear: any = false;
    let gv_dominionCompoundCivilian: any = null;
    let gv_dominionCompoundGuards: any = null;
    let gv_dominionCompoundRevealer: any = null;
    let gv_holoReticules: any = Array.from({length: (7) + 1}, () => null);
    let gv_holoPing: any = Array.from({length: (7) + 1}, () => 0);
    let gv_holoboards: any = Array.from({length: (7) + 1}, () => null);
    let gv_holoboardTransmission01: any = 0;
    let gv_holoboardTransmission02: any = 0;
    let gv_holoboardTransmission03: any = 0;
    let gv_holoboardTransmission04: any = 0;
    let gv_holoboardTransmission05: any = 0;
    let gv_holoboardTransmission06: any = 0;
    let gv_unitMovementTip: any = false;
    let gv_riksvillePopulation: any = 0;
    let gv_holoboardsDestroyed: any = 0;
    let gv_dominionMarinesKilled: any = 0;
    let gv_dominionMarinesTotal: any = 0;
    let gv_objectiveMainPing: any = 0;
    let gv_objectiveDestroyLogisticalHQ: any = 0;
    let gv_actorObjectiveMain: any = null;
    let gv_objectiveRaynorMustLIVE: any = 0;
    let gv_objectiveDestroyDominionHoloboards: any = 0;
    let gv_objectiveTaskDestroyDominionHoloboardsProgress: any = 0;
    let gv_objectiveTaskDestroyDominionHoloboardsTotal: any = 0;
    let gv_introActorBase01: any = null;
    let gv_introVik01: any = null;
    let gv_introVik02: any = null;
    let gv_introVik03: any = null;
    let gv_introMar01: any = null;
    let gv_introMar02: any = null;
    let gv_introMar03: any = null;
    let gv_introMar04: any = null;
    let gv_introDrop01: any = null;
    let gv_introDrop02: any = null;
    let gv_introCiv01: any = null;
    let gv_introCiv02: any = null;
    let gv_introCiv03: any = null;
    let gv_introCiv04: any = null;
    let gv_introCiv05: any = null;
    let gv_raynorsMarines: any = null;
    let gv_introDropship: any = null;
    let gv_introUnitCargoStart: any = null;
    let gv_introUnitCargoStartDrop: any = 0;
    let gv_introActorGroup: any = null;
    let gv_introCinematicCompleted: any = false;
    let gv_introCinHiddenUnitGroup: any = null;
    let gv_midCinematicCompleted: any = false;
    let gv_midHiddenUnitGroup: any = null;
    let gv_crowdSoundEmitter: any = null;
    let gv_victoryCinematicCompleted: any = false;
    let gv_victoryHiddenUnitGroup: any = null;
    let gt_Initialization: any = null;
    let gt_Init01Technology: any = null;
    let gt_Init02Players: any = null;
    let gt_Init03Units: any = null;
    let gt_Init04Music: any = null;
    let gt_Init05Environment: any = null;
    let gt_Init06Difficulties: any = null;
    let gt_Init07Help: any = null;
    let gt_StartGame: any = null;
    let gt_UnitMovementCheck: any = null;
    let gt_TutorialReviewQ: any = null;
    let gt_OpeningLineQ: any = null;
    let gt_RunDogmeatRUN: any = null;
    let gt_Dogmeatgo: any = null;
    let gt_GohomeDogmeat: any = null;
    let gt_CrazyOldLadyLineQ: any = null;
    let gt_CrazyOldLadyMove: any = null;
    let gt_CrazyOldLadyDespawn: any = null;
    let gt_RoadblockView: any = null;
    let gt_RoadblockAggroQ: any = null;
    let gt_RoadblockTransmissionKill: any = null;
    let gt_RoadblockAttacked: any = null;
    let gt_RoadblockCarcass: any = null;
    let gt_FirstHoloboardencounter: any = null;
    let gt_RaynorsaysKillHoloboardsQ: any = null;
    let gt_WhereisEveryoneQ: any = null;
    let gt_MutteringJohnQ: any = null;
    let gt_MutteringJohnDespawn: any = null;
    let gt_ThisisuglyQ: any = null;
    let gt_GhostTownEntranceCarcass: any = null;
    let gt_GhostTownExitCarcass1: any = null;
    let gt_GhostTownExitCarcass2: any = null;
    let gt_GhostTownExitCarcass3: any = null;
    let gt_GhostTownExitCarcass4: any = null;
    let gt_RiksvilleAutoSave01: any = null;
    let gt_RiksvilleTownSquareViewQ: any = null;
    let gt_RiksvilleTownSquareDropPods: any = null;
    let gt_RiksvilleTownSquareClear: any = null;
    let gt_RiksvilleTownSquareClearDialogueQ: any = null;
    let gt_RiksvilleTownSquareVikingRemove: any = null;
    let gt_RiksvilleTownRevealCheck: any = null;
    let gt_SouthieMarineaggroStatue: any = null;
    let gt_SouthieMarineaggroProximity: any = null;
    let gt_SouthieMarineattackQ: any = null;
    let gt_SouthieTransmissionKill: any = null;
    let gt_ThisisbadQ: any = null;
    let gt_EscapeView: any = null;
    let gt_EscapeDamage: any = null;
    let gt_EscapeClearQ: any = null;
    let gt_EscapeRevealCheck: any = null;
    let gt_EscapeRandomCheer: any = null;
    let gt_CivilianSpawnCrowd: any = null;
    let gt_CivilianMarchQ: any = null;
    let gt_Flyawaybirdie: any = null;
    let gt_FlyawaybirdieptIItheBirdening: any = null;
    let gt_DominionCompoundViewQ: any = null;
    let gt_DominionCompoundVikingland: any = null;
    let gt_DominionCompoundClear: any = null;
    let gt_DominionCompoundMove: any = null;
    let gt_DominionCompoundCheer: any = null;
    let gt_DominionCompoundWarningLights: any = null;
    let gt_DominionCivilianCompound: any = null;
    let gt_DominionCompoundReticleKiller: any = null;
    let gt_CreateReticule2: any = null;
    let gt_CreateReticule3: any = null;
    let gt_CreateReticule4: any = null;
    let gt_CreateReticule5: any = null;
    let gt_CreateReticule6: any = null;
    let gt_HoloReticuleKiller: any = null;
    let gt_HoloPingKiller: any = null;
    let gt_PlayHoloboard01Q: any = null;
    let gt_PlayHoloboard02Q: any = null;
    let gt_PlayHoloboard03Q: any = null;
    let gt_PlayHoloboard04Q: any = null;
    let gt_PlayHoloboard05Q: any = null;
    let gt_PlayHoloboard06Q: any = null;
    let gt_HoloboardStopSounds: any = null;
    let gt_TipStoryModeQ: any = null;
    let gt_TipThisisnotaherogameQ: any = null;
    let gt_TipUnitNewUnitMarinesQ: any = null;
    let gt_TipTutorialVideosQ: any = null;
    let gt_StatHoloboardsDestroyed: any = null;
    let gt_StatDominionMarinesKilled: any = null;
    let gt_Achievement5RaynorKillsNormal: any = null;
    let gt_VictoryTowerDestroyed: any = null;
    let gt_Victory: any = null;
    let gt_DefeatUnitsDead: any = null;
    let gt_DefeatRaynorDead: any = null;
    let gt_Defeat: any = null;
    let gt_VictoryCheat: any = null;
    let gt_DefeatCheat: any = null;
    let gt_ObjectiveDestroyLogisticalHQCreateQ: any = null;
    let gt_ObjectiveDestroyLogisticalHQComplete: any = null;
    let gt_ObjectiveRaynorMustSurviveCreateQ: any = null;
    let gt_ObjectiveRaynorSurviveComplete: any = null;
    let gt_ObjectiveDestroyDominionHoloboardsCreate: any = null;
    let gt_ObjectiveDestroyDominionHoloboardsComplete: any = null;
    let gt_ObjectiveDestroyDominionHoloboardsUpdate: any = null;
    let gt_BriefingQ: any = null;
    let gt_BriefingScene00: any = null;
    let gt_BriefingScene00Viking: any = null;
    let gt_BriefingScene01: any = null;
    let gt_BriefingScene02: any = null;
    let gt_IntroQ: any = null;
    let gt_IntroSetup: any = null;
    let gt_IntroCinematic: any = null;
    let gt_IntroCinematicEnd: any = null;
    let gt_IntroCleanupNoEscape: any = null;
    let gt_IntroCleanupEscape: any = null;
    let gt_IntroCargoUnload: any = null;
    let gt_IntroDropshipcleanup: any = null;
    let gt_MidBillboardQ: any = null;
    let gt_MidBillboardSetup: any = null;
    let gt_MidBillboardCinematic: any = null;
    let gt_MidBillboardCinematicEnd: any = null;
    let gt_MidBillboardCleanup: any = null;
    let gt_MidEscapeQ: any = null;
    let gt_MidEscapeSetup: any = null;
    let gt_MidEscapeCinematic: any = null;
    let gt_MidEscapeCinematicEnd: any = null;
    let gt_MidEscapeCleanup: any = null;
    let gt_VictoryQ: any = null;
    let gt_VictorySetup: any = null;
    let gt_VictoryCinematic: any = null;
    let gt_VictoryCinematicEnd: any = null;
    let gt_VictoryCleanup: any = null;
    let gt_VictoryRandomCheer: any = null;

    function InitLibs(): any {
      rt.fn.libNtve_InitLib();
      rt.fn.libLbty_InitLib();
      rt.fn.libCamp_InitLib();
    }
    function InitGlobals(): any {
      let init_i: any = 0;
      (gv_p1_USER = 1);
      (gv_p2_DOMINION_RED = 2);
      (gv_p3_RIKSVILLE_YELLOW = 3);
      (gv_p4_ACTORS_BLUE = 4);
      (gv_p5_RIKSVILLE_PUSHY = 5);
      (gv_gameOver = false);
      (gv_inCinematic = false);
      (gv_raynor = null);
      (gv_tutorialWindowclosed = false);
      (gv_dogmeat = null);
      (gv_crazyOldClarice = null);
      (gv_roadblockTransmission = rt.C.c_invalidTransmissionId);
      (gv_mutteringJohn = rt.fn.UnitFromId(645));
      (gv_southieTarget = null);
      (gv_viking01 = null);
      (gv_viking02 = null);
      (gv_viking03 = null);
      (gv_dropGroup = rt.fn.UnitGroupEmpty());
      (gv_riksvilleTownSquareDominion = rt.fn.UnitGroupEmpty());
      (gv_riksvilleTownSquareReavler = null);
      (gv_southieTransmission = rt.C.c_invalidTransmissionId);
      (gv_southieSpeaker = null);
      (gv_onTheMove = false);
      (gv_escapeJerks = rt.fn.UnitGroupEmpty());
      (gv_escapeCivilians = rt.fn.UnitGroupEmpty());
      (gv_escapeCivillansFinalOrderIssued = false);
      (gv_escapeRevealer = null);
      (gv_civMarchSpeaker01 = null);
      (gv_civMarchSpeaker02 = null);
      (gv_civMarchSpeaker03 = null);
      (gv_compoundClear = false);
      (gv_dominionCompoundCivilian = rt.fn.UnitGroupEmpty());
      (gv_dominionCompoundGuards = rt.fn.UnitGroupEmpty());
      (gv_dominionCompoundRevealer = null);
      (init_i = 0);
      let __guard_1 = 0;
      while ((init_i <= 6)) {
        if (++__guard_1 > 50000) break;
        (gv_holoReticules[init_i] = null);
        (init_i = (init_i + 1));
      }
      (init_i = 0);
      let __guard_2 = 0;
      while ((init_i <= 6)) {
        if (++__guard_2 > 50000) break;
        (gv_holoPing[init_i] = rt.C.c_invalidPingId);
        (init_i = (init_i + 1));
      }
      (init_i = 0);
      let __guard_3 = 0;
      while ((init_i <= 6)) {
        if (++__guard_3 > 50000) break;
        (gv_holoboards[init_i] = null);
        (init_i = (init_i + 1));
      }
      (gv_holoboardTransmission01 = rt.C.c_invalidTransmissionId);
      (gv_holoboardTransmission02 = rt.C.c_invalidTransmissionId);
      (gv_holoboardTransmission03 = rt.C.c_invalidTransmissionId);
      (gv_holoboardTransmission04 = rt.C.c_invalidTransmissionId);
      (gv_holoboardTransmission05 = rt.C.c_invalidTransmissionId);
      (gv_holoboardTransmission06 = rt.C.c_invalidTransmissionId);
      (gv_unitMovementTip = false);
      (gv_riksvillePopulation = 0);
      (gv_holoboardsDestroyed = 0);
      (gv_dominionMarinesKilled = 0);
      (gv_dominionMarinesTotal = 0);
      (gv_objectiveDestroyLogisticalHQ = rt.C.c_invalidObjectiveId);
      (gv_objectiveRaynorMustLIVE = rt.C.c_invalidObjectiveId);
      (gv_objectiveDestroyDominionHoloboards = rt.C.c_invalidObjectiveId);
      (gv_objectiveTaskDestroyDominionHoloboardsProgress = 0);
      (gv_objectiveTaskDestroyDominionHoloboardsTotal = 6);
      (gv_introVik01 = null);
      (gv_introVik02 = null);
      (gv_introVik03 = null);
      (gv_introMar01 = null);
      (gv_introMar02 = null);
      (gv_introMar03 = null);
      (gv_introMar04 = null);
      (gv_introDrop01 = null);
      (gv_introDrop02 = null);
      (gv_introCiv01 = null);
      (gv_introCiv02 = null);
      (gv_introCiv03 = null);
      (gv_introCiv04 = null);
      (gv_introCiv05 = null);
      (gv_raynorsMarines = rt.fn.UnitGroupEmpty());
      (gv_introDropship = null);
      (gv_introUnitCargoStart = rt.fn.UnitGroupEmpty());
      (gv_introUnitCargoStartDrop = 0);
      (gv_introActorGroup = rt.fn.UnitGroupEmpty());
      (gv_introCinematicCompleted = false);
      (gv_introCinHiddenUnitGroup = rt.fn.UnitGroupEmpty());
      (gv_midCinematicCompleted = false);
      (gv_midHiddenUnitGroup = rt.fn.UnitGroupEmpty());
      (gv_crowdSoundEmitter = null);
      (gv_victoryCinematicCompleted = false);
      (gv_victoryHiddenUnitGroup = rt.fn.UnitGroupEmpty());
    }
    function gf_SetCivviePropertiesforSpawnedunit(lp_uNIT: any): any {
      (gv_riksvillePopulation += 1);
      rt.fn.UnitSetState(lp_uNIT, rt.C.c_unitStateSelectable, false);
      rt.fn.UnitSetState(lp_uNIT, rt.C.c_unitStateTargetable, false);
    }
    function gf_OrderUnitToMoveThenTurnToTargetPointsFacing(lp_u: any, lp_targetPoint: any, lp_queue: any): any {
      rt.fn.UnitIssueOrder(lp_u, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), lp_targetPoint), lp_queue);
      rt.fn.UnitIssueOrder(lp_u, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.PointWithOffsetPolar(lp_targetPoint, 10.0, rt.fn.PointGetFacing(lp_targetPoint))), rt.C.c_orderQueueAddToEnd);
    }
    function* gt_Initialization_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_LoadCampaignData(1);
      (yield* rt.TriggerExecuteWait(gt_Init01Technology, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init02Players, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init03Units, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init04Music, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init05Environment, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init06Difficulties, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init07Help, true, true));
      rt.fn.libCamp_gf_RegisterFootageRecording(gt_BriefingQ);
      rt.fn.libCamp_gf_PurchaseStorymodeTech();
      rt.fn.TriggerExecute(gt_IntroQ, true, false);
      return true;
    }
    function gt_Initialization_Init(): any {
      (gt_Initialization = rt.fn.TriggerCreate("gt_Initialization_Func"));
      rt.fn.TriggerAddEventMapInit(gt_Initialization);
    }
    function* gt_Init01Technology_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_SetTechRestrictionsCallback(rt.fn.TriggerGetCurrent());
      return true;
    }
    function gt_Init01Technology_Init(): any {
      (gt_Init01Technology = rt.fn.TriggerCreate("gt_Init01Technology_Func"));
    }
    function* gt_Init02Players_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_SetAlliance(gv_p1_USER, gv_p2_DOMINION_RED, 5);
      rt.fn.libNtve_gf_SetAlliance(gv_p1_USER, gv_p3_RIKSVILLE_YELLOW, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_p1_USER, gv_p4_ACTORS_BLUE, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_p1_USER, gv_p5_RIKSVILLE_PUSHY, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_p2_DOMINION_RED, gv_p3_RIKSVILLE_YELLOW, 8);
      rt.fn.libNtve_gf_SetAlliance(gv_p2_DOMINION_RED, gv_p5_RIKSVILLE_PUSHY, 8);
      rt.fn.PlayerSetAlliance(gv_p3_RIKSVILLE_YELLOW, rt.C.c_allianceIdPushable, gv_p2_DOMINION_RED, true);
      rt.fn.libNtve_gf_SetAlliance(gv_p2_DOMINION_RED, gv_p4_ACTORS_BLUE, 8);
      rt.fn.libNtve_gf_SetAlliance(gv_p3_RIKSVILLE_YELLOW, gv_p4_ACTORS_BLUE, 8);
      rt.fn.PlayerSetAlliance(gv_p1_USER, rt.C.c_allianceIdPushable, gv_p5_RIKSVILLE_PUSHY, true);
      rt.fn.PlayerSetAlliance(gv_p3_RIKSVILLE_YELLOW, rt.C.c_allianceIdPushable, gv_p1_USER, true);
      rt.fn.PlayerSetState(gv_p2_DOMINION_RED, rt.C.c_playerStateFidgetingEnabled, false);
      rt.fn.PlayerSetState(gv_p4_ACTORS_BLUE, rt.C.c_playerStateFidgetingEnabled, false);
      rt.fn.PlayerSetState(gv_p3_RIKSVILLE_YELLOW, rt.C.c_playerStateDisplayInLeaderPanel, false);
      rt.fn.PlayerSetState(gv_p4_ACTORS_BLUE, rt.C.c_playerStateDisplayInLeaderPanel, false);
      return true;
    }
    function gt_Init02Players_Init(): any {
      (gt_Init02Players = rt.fn.TriggerCreate("gt_Init02Players_Func"));
    }
    function* gt_Init03Units_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto6F9A61B6_ae: any = 0;
      let auto6F9A61B6_ai: any = 0;
      let lv_iNT: any = 0;
      let lv_cowLoc: any = null;
      (lv_iNT = 0);
      (lv_cowLoc = null);
      if ((!runActions)) {
        return true;
      }
      (gv_dogmeat = rt.fn.UnitFromId(2661));
      (gv_riksvillePopulation += 1);
      rt.fn.UnitSetScale(gv_dogmeat, 75.0, 75.0, 75.0);
      (gv_crazyOldClarice = rt.fn.UnitFromId(43));
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(34), "CritterWanderLeashShort", rt.fn.UnitFromId(34), 1);
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitFromId(110), rt.C.c_unitPropLifeMax, 150.0);
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitFromId(110), rt.C.c_unitPropLifePercent, 100.0);
      rt.fn.UnitSetState(rt.fn.UnitFromId(1726), rt.C.c_unitStateTargetable, false);
      (gv_holoboards[1] = rt.fn.UnitFromId(1726));
      (gv_holoboards[2] = rt.fn.UnitFromId(24));
      (gv_holoboards[3] = rt.fn.UnitFromId(207));
      (gv_holoboards[4] = rt.fn.UnitFromId(32));
      (gv_holoboards[5] = rt.fn.UnitFromId(68));
      (gv_holoboards[6] = rt.fn.UnitFromId(2694));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p5_RIKSVILLE_PUSHY, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_4 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_4 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTargetable, false);
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateSelectable, false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_5 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_5 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTargetable, false);
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateSelectable, false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Civilian", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_6 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_6 > 50000) break;
        (gv_riksvillePopulation += 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("CivilianFemale", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_7 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_7 > 50000) break;
        (gv_riksvillePopulation += 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionFromId(59), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_8 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_8 > 50000) break;
        rt.fn.UnitGroupAdd(gv_riksvilleTownSquareDominion, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Firebat", gv_p2_DOMINION_RED, rt.fn.RegionFromId(59), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_9 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_9 > 50000) break;
        rt.fn.UnitGroupAdd(gv_riksvilleTownSquareDominion, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_10 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_10 > 50000) break;
        rt.fn.UnitGroupAdd(gv_escapeJerks, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupAdd(gv_escapeJerks, rt.fn.UnitFromId(331));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Civilian", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_11 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_11 > 50000) break;
        rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("CivilianFemale", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_12 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_12 > 50000) break;
        rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(331)), "Work", "Stand Work", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(331), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Civilian", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(12), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_13 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_13 > 50000) break;
        rt.fn.UnitGroupAdd(gv_dominionCompoundCivilian, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionFromId(92), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_14 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_14 > 50000) break;
        rt.fn.UnitGroupAdd(gv_dominionCompoundGuards, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupAdd(gv_dominionCompoundGuards, rt.fn.UnitFromId(2440));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_15 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_15 > 50000) break;
        rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "StatusSet MarinePortrait 7");
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (gv_dominionMarinesTotal = rt.fn.UnitGroupCount(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0), rt.C.c_unitCountAlive));
      (auto6F9A61B6_ae = 6);
      (auto6F9A61B6_ai = 1);
      (lv_iNT = 1);
      let __guard_16 = 0;
      while (((((auto6F9A61B6_ai >= 0) && (lv_iNT <= auto6F9A61B6_ae))) || (((auto6F9A61B6_ai <= 0) && (lv_iNT >= auto6F9A61B6_ae))))) {
        if (++__guard_16 > 50000) break;
        rt.fn.UnitSetInfoText(gv_holoboards[lv_iNT], rt.fn.StringExternal("Param/Value/BAF13DE0"), rt.fn.StringExternal("Param/Value/360B1B8E"), rt.fn.StringExternal("Param/Value/0F54A3ED"));
        rt.fn.UnitSetState(gv_holoboards[lv_iNT], rt.C.c_unitStateTooltipable, true);
        if (rt.eq(lv_iNT, auto6F9A61B6_ae)) {
          break;
        }
        (lv_iNT = (lv_iNT + auto6F9A61B6_ai));
      }
      rt.fn.UnitSetInfoText(rt.fn.UnitFromId(105), rt.fn.StringExternal("Param/Value/109B7653"), rt.fn.StringExternal("Param/Value/CB832CF1"), rt.fn.StringExternal("Param/Value/24A1B636"));
      rt.fn.UnitSetInfoText(rt.fn.UnitFromId(110), rt.fn.StringExternal("Param/Value/92F9BC44"), rt.fn.StringExternal("Param/Value/429E17C6"), rt.fn.StringExternal("Param/Value/29965F32"));
      rt.fn.UnitSetInfoText(rt.fn.UnitFromId(158), rt.fn.StringExternal("Param/Value/0EE513C6"), rt.fn.StringExternal("Param/Value/63EABF07"), rt.fn.StringExternal("Param/Value/CD777766"));
      return true;
    }
    function gt_Init03Units_Init(): any {
      (gt_Init03Units = rt.fn.TriggerCreate("gt_Init03Units_Func"));
    }
    function* gt_Init04Music_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.SoundtrackPause(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, true, false);
      rt.fn.SoundtrackDefault(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor01MusicMain", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny);
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor01MusicIntro", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      return true;
    }
    function gt_Init04Music_Init(): any {
      (gt_Init04Music = rt.fn.TriggerCreate("gt_Init04Music_Func"));
    }
    function* gt_Init05Environment_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.GameTimeOfDaySet("08:00:00");
      rt.fn.UISetFrameVisible(rt.fn.PlayerGroupAll(), rt.C.c_syncFrameTypeResourcePanel, false);
      rt.fn.UISetFrameVisible(rt.fn.PlayerGroupAll(), rt.C.c_syncFrameTypeSupply, false);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(57), rt.fn.RegionFromId(57), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(9), rt.fn.RegionFromId(64), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(30), rt.fn.RegionFromId(34), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(31), rt.fn.RegionFromId(40), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(33), rt.fn.RegionFromId(41), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(29), rt.fn.RegionFromId(42), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(50), rt.fn.RegionFromId(54), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(15), rt.fn.RegionFromId(16), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(86), rt.fn.RegionFromId(85), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(87), rt.fn.RegionFromId(90), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(88), rt.fn.RegionFromId(91), gv_p1_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(26), rt.fn.RegionFromId(18), gv_p1_USER);
      return true;
    }
    function gt_Init05Environment_Init(): any {
      (gt_Init05Environment = rt.fn.TriggerCreate("gt_Init05Environment_Func"));
    }
    function* gt_Init06Difficulties_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.PlayerDifficulty(gv_p1_USER), 1))) {
        rt.fn.PlayerModifyPropertyInt(gv_p2_DOMINION_RED, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
      } else {
      }
      rt.fn.TechTreeUpgradeAddLevel(gv_p2_DOMINION_RED, "TerranInfantryWeaponsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1));
      rt.fn.TechTreeUpgradeAddLevel(gv_p2_DOMINION_RED, "TerranInfantryArmorsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1));
      return true;
    }
    function gt_Init06Difficulties_Init(): any {
      (gt_Init06Difficulties = rt.fn.TriggerCreate("gt_Init06Difficulties_Func"));
    }
    function* gt_Init07Help_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/90B8B4D1"), rt.fn.StringExternal("Param/Value/900E35DD"), "Assets\\Textures\\btn-command-attack.dds", "Assets\\Textures\\video_tutorial_combat.ogv");
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/E32DC4BA"), rt.fn.StringExternal("Param/Value/FF5D68B7"), "Assets\\Textures\\ui_tutorial_cameraicon.dds", "Assets\\Textures\\video_tutorial_camera_control.ogv");
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/A9737948"), rt.fn.StringExternal("Param/Value/5601198E"), "Assets\\Textures\\btn-command-move.dds", "Assets\\Textures\\video_tutorial_movement.ogv");
      rt.fn.HelpPanelEnableTechTreeButton(rt.fn.PlayerGroupAll(), false);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Marine", false, gv_p1_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("VikingFighter", false, gv_p1_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Raynor01", false, gv_p1_USER);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Firebat", false, gv_p1_USER);
      } else {
      }
      return true;
    }
    function gt_Init07Help_Init(): any {
      (gt_Init07Help = rt.fn.TriggerCreate("gt_Init07Help_Func"));
    }
    function* gt_StartGame_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/B544795D"), null, rt.fn.PointFromId(505));
      rt.fn.TriggerEnable(gt_UnitMovementCheck, true);
      (yield* rt.TriggerExecuteWait(gt_ObjectiveDestroyLogisticalHQCreateQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_ObjectiveRaynorMustSurviveCreateQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_TutorialReviewQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_OpeningLineQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_TipUnitNewUnitMarinesQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_TipThisisnotaherogameQ, true, true));
      (yield* rt.TriggerExecuteWait(gt_TipStoryModeQ, true, true));
      return true;
    }
    function gt_StartGame_Init(): any {
      (gt_StartGame = rt.fn.TriggerCreate("gt_StartGame_Func"));
    }
    function* gt_UnitMovementCheck_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_unitMovementTip = true);
      return true;
    }
    function gt_UnitMovementCheck_Init(): any {
      (gt_UnitMovementCheck = rt.fn.TriggerCreate("gt_UnitMovementCheck_Func"));
      rt.fn.TriggerEnable(gt_UnitMovementCheck, false);
      rt.fn.TriggerAddEventUnitOrder(gt_UnitMovementCheck, null, rt.fn.AbilityCommand("move", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_UnitMovementCheck, null, rt.fn.AbilityCommand("attack", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_UnitMovementCheck, null, null);
    }
    function* gt_TutorialReviewQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(gv_gameOver, true))) {
        return true;
      } else {
        (yield* rt.gen.TriggerQueueEnter());
        if ((((rt.eq(gv_inCinematic, false)) && (rt.eq(gv_gameOver, false))) && ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))))) {
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
          rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
          (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Adjutant00019", 0), rt.C.c_transmissionDurationAdd, 1.0, true));
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
          if ((((rt.eq(gv_unitMovementTip, false)) && (rt.eq(gv_inCinematic, false))) && (rt.eq(gv_gameOver, false)))) {
            (yield* rt.gen.Wait(0.3, rt.C.c_timeGame));
            rt.fn.HelpPanelDisplayPage(rt.fn.PlayerGroupAll(), rt.C.c_helpPanelPageTutorials);
            (yield* rt.gen.Wait(0.3, rt.C.c_timeGame));
            (gv_tutorialWindowclosed = true);
          } else {
            rt.fn.TriggerExecute(gt_TipTutorialVideosQ, true, false);
          }
        } else {
          rt.fn.TriggerExecute(gt_TipTutorialVideosQ, true, false);
        }
        rt.fn.TriggerQueueExit();
      }
      return true;
    }
    function gt_TutorialReviewQ_Init(): any {
      (gt_TutorialReviewQ = rt.fn.TriggerCreate("gt_TutorialReviewQ_Func"));
    }
    function* gt_OpeningLineQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00030", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.ActorScopeKill(rt.fn.libNtve_gf_ActorScopeLastCreated());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_OpeningLineQ_Init(): any {
      (gt_OpeningLineQ = rt.fn.TriggerCreate("gt_OpeningLineQ_Func"));
    }
    function* gt_RunDogmeatRUN_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_dogmeat), true))))) {
          return false;
        }
        if ((!(((!rt.eq(rt.fn.EventUnit(), gv_dogmeat)))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Dog_Bark", (-1)), rt.fn.PlayerGroupAll(), gv_dogmeat, 0.0, 100.0, 0.0);
      rt.fn.UnitBehaviorAdd(gv_dogmeat, "Run", gv_dogmeat, 1);
      rt.fn.UnitIssueOrder(gv_dogmeat, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(632)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_dogmeat, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), gv_raynor), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(gt_Dogmeatgo, true);
      return true;
    }
    function gt_RunDogmeatRUN_Init(): any {
      (gt_RunDogmeatRUN = rt.fn.TriggerCreate("gt_RunDogmeatRUN_Func"));
      rt.fn.TriggerAddEventUnitRange(gt_RunDogmeatRUN, null, rt.fn.UnitFromId(2661), 3.0, true);
    }
    function* gt_Dogmeatgo_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!(((!rt.eq(rt.fn.EventUnit(), gv_dogmeat)))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_dogmeat), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Dog_Bark", (-1)), rt.fn.PlayerGroupAll(), gv_dogmeat, 0.0, 100.0, 0.0);
      rt.fn.UnitIssueOrder(gv_dogmeat, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(672)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_dogmeat, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), gv_raynor), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(gt_GohomeDogmeat, true);
      return true;
    }
    function gt_Dogmeatgo_Init(): any {
      (gt_Dogmeatgo = rt.fn.TriggerCreate("gt_Dogmeatgo_Func"));
      rt.fn.TriggerEnable(gt_Dogmeatgo, false);
      rt.fn.TriggerAddEventUnitRegion(gt_Dogmeatgo, null, rt.fn.RegionCircle(rt.fn.PointFromId(632), 3.0), true);
    }
    function* gt_GohomeDogmeat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
        if ((!(((!rt.eq(rt.fn.EventUnit(), gv_dogmeat)))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_dogmeat), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Dog_Bark", (-1)), rt.fn.PlayerGroupAll(), gv_dogmeat, 0.0, 100.0, 0.0);
      rt.fn.UnitIssueOrder(gv_dogmeat, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(2719)), rt.C.c_orderQueueReplace);
      return true;
    }
    function gt_GohomeDogmeat_Init(): any {
      (gt_GohomeDogmeat = rt.fn.TriggerCreate("gt_GohomeDogmeat_Func"));
      rt.fn.TriggerEnable(gt_GohomeDogmeat, false);
      rt.fn.TriggerAddEventUnitRegion(gt_GohomeDogmeat, null, rt.fn.RegionCircle(rt.fn.PointFromId(672), 3.0), true);
    }
    function* gt_CrazyOldLadyLineQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libNtve_gf_MakeUnitFacePoint(gv_crazyOldClarice, rt.fn.UnitGetPosition(rt.fn.EventUnit()), 0.3);
      rt.fn.libNtve_gf_AttachActorToUnit(gv_crazyOldClarice, "TalkIcon", "Origin");
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_crazyOldClarice), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/B94F2F10"), null, rt.fn.UnitGetPosition(gv_crazyOldClarice));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libNtve_gf_SendTransmissionSimple(rt.fn.TransmissionSourceFromModel(null), rt.C.c_invalidPortraitId, rt.fn.SoundLink("TRaynor01CivilianFemale500033", 0), 0.0, rt.C.c_transmissionDurationAdd, true));
      rt.fn.TriggerEnable(gt_CrazyOldLadyMove, true);
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_CrazyOldLadyLineQ_Init(): any {
      (gt_CrazyOldLadyLineQ = rt.fn.TriggerCreate("gt_CrazyOldLadyLineQ_Func"));
      rt.fn.TriggerAddEventUnitRange(gt_CrazyOldLadyLineQ, null, rt.fn.UnitFromId(43), 5.5, true);
    }
    function* gt_CrazyOldLadyMove_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.UnitIsAlive(gv_crazyOldClarice), true))) {
        rt.fn.UnitIssueOrder(gv_crazyOldClarice, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(899)), rt.C.c_orderQueueReplace);
      } else {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      }
      return true;
    }
    function gt_CrazyOldLadyMove_Init(): any {
      (gt_CrazyOldLadyMove = rt.fn.TriggerCreate("gt_CrazyOldLadyMove_Func"));
      rt.fn.TriggerEnable(gt_CrazyOldLadyMove, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_CrazyOldLadyMove, 5.0, rt.C.c_timeGame);
    }
    function* gt_CrazyOldLadyDespawn_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_crazyOldClarice))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_dogmeat), true))) {
        rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Dog_Howl", (-1)), rt.fn.PlayerGroupAll(), gv_dogmeat, 0.0, 100.0, 0.0);
        rt.fn.UnitBehaviorAdd(gv_dogmeat, "CritterWanderLeashShort", gv_dogmeat, 1);
      } else {
      }
      return true;
    }
    function gt_CrazyOldLadyDespawn_Init(): any {
      (gt_CrazyOldLadyDespawn = rt.fn.TriggerCreate("gt_CrazyOldLadyDespawn_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_CrazyOldLadyDespawn, null, rt.fn.PointFromId(899), 1.0, true);
    }
    function* gt_RoadblockView_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      if ((rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 1)), true))) {
        rt.fn.UnitSetInfoText(rt.fn.UnitFromId(59), rt.fn.StringExternal("Param/Value/56B31A08"), rt.fn.StringExternal("Param/Value/909DD693"), rt.fn.StringExternal("Param/Value/D2D2DBB1"));
        rt.fn.UnitSetInfoText(rt.fn.UnitFromId(238), rt.fn.StringExternal("Param/Value/2CC22D61"), rt.fn.StringExternal("Param/Value/9DDB8681"), rt.fn.StringExternal("Param/Value/9B978DD4"));
      } else {
      }
      if (((!rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 4)), true)))) {
        rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(59), "BriefingUnitSelectRedSmall", "Center");
        (gv_roadblockActor01 = rt.fn.libNtve_gf_ActorLastCreated());
        rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(238), "BriefingUnitSelectRedSmall", "Center");
        (gv_roadblockActor02 = rt.fn.libNtve_gf_ActorLastCreated());
        rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(2671), "BriefingUnitSelectRedSmall", "Center");
        (gv_roadblockActor03 = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      return true;
    }
    function gt_RoadblockView_Init(): any {
      (gt_RoadblockView = rt.fn.TriggerCreate("gt_RoadblockView_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_RoadblockView, null, rt.fn.RegionFromId(64), true);
    }
    function* gt_RoadblockAggroQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      if ((rt.eq(((rt.eq(rt.fn.PlayerDifficulty(1), 1) || rt.eq(rt.fn.PlayerDifficulty(1), 2))), true))) {
        rt.fn.CameraPan(gv_p1_USER, rt.fn.CameraInfoGetTarget(rt.fn.CameraInfoFromId(2604)), 1.5, (-1), 20, true);
      } else {
      }
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(rt.fn.UnitFromId(59)), false))) {
        return true;
      } else {
        rt.fn.libNtve_gf_AttachActorToUnit(rt.fn.UnitFromId(59), "TalkIcon", "Origin");
        rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/37058268"), null, rt.fn.UnitGetPosition(rt.fn.UnitFromId(59)));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01DominionMarine7Generic00027", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_roadblockTransmission = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RoadblockAggroQ_Init(): any {
      (gt_RoadblockAggroQ = rt.fn.TriggerCreate("gt_RoadblockAggroQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_RoadblockAggroQ, null, rt.fn.RegionFromId(52), true);
    }
    function* gt_RoadblockTransmissionKill_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(59)))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TransmissionClear(gv_roadblockTransmission);
      return true;
    }
    function gt_RoadblockTransmissionKill_Init(): any {
      (gt_RoadblockTransmissionKill = rt.fn.TriggerCreate("gt_RoadblockTransmissionKill_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_RoadblockTransmissionKill, null);
    }
    function* gt_RoadblockAttacked_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((((((rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(59))) || (rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(238)))) || (rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(2671)))) || (rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(2715)))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_KillModel(gv_roadblockActor01);
      rt.fn.libNtve_gf_KillModel(gv_roadblockActor02);
      rt.fn.libNtve_gf_KillModel(gv_roadblockActor03);
      return true;
    }
    function gt_RoadblockAttacked_Init(): any {
      (gt_RoadblockAttacked = rt.fn.TriggerCreate("gt_RoadblockAttacked_Func"));
      rt.fn.TriggerAddEventUnitDamaged(gt_RoadblockAttacked, null, rt.C.c_unitDamageTypeAny, rt.C.c_unitDamageEither, null);
    }
    function* gt_RoadblockCarcass_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(48), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_RoadblockCarcass_Init(): any {
      (gt_RoadblockCarcass = rt.fn.TriggerCreate("gt_RoadblockCarcass_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_RoadblockCarcass, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(48)), 5.0, true);
    }
    function* gt_FirstHoloboardencounter_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_MidBillboardQ, true, false);
      rt.fn.TriggerExecute(gt_RaynorsaysKillHoloboardsQ, true, false);
      return true;
    }
    function gt_FirstHoloboardencounter_Init(): any {
      (gt_FirstHoloboardencounter = rt.fn.TriggerCreate("gt_FirstHoloboardencounter_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_FirstHoloboardencounter, null, rt.fn.RegionFromId(13), true);
    }
    function* gt_RaynorsaysKillHoloboardsQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00029", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RaynorsaysKillHoloboardsQ_Init(): any {
      (gt_RaynorsaysKillHoloboardsQ = rt.fn.TriggerCreate("gt_RaynorsaysKillHoloboardsQ_Func"));
    }
    function* gt_WhereisEveryoneQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TransmissionClear(gv_holoboardTransmission01);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00037", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_WhereisEveryoneQ_Init(): any {
      (gt_WhereisEveryoneQ = rt.fn.TriggerCreate("gt_WhereisEveryoneQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_WhereisEveryoneQ, null, rt.fn.RegionFromId(8), true);
    }
    function* gt_MutteringJohnQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libNtve_gf_MakeUnitFacePoint(gv_mutteringJohn, rt.fn.UnitGetPosition(rt.fn.EventUnit()), 0.3);
      rt.fn.libNtve_gf_AttachActorToUnit(gv_mutteringJohn, "TalkIcon", "Origin");
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_mutteringJohn), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/A1835947"), null, rt.fn.UnitGetPosition(gv_mutteringJohn));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libNtve_gf_SendTransmissionSimple(rt.fn.TransmissionSourceFromModel(null), rt.C.c_invalidPortraitId, rt.fn.SoundLink("TRaynor01Civilian200049", 0), 0.0, rt.C.c_transmissionDurationAdd, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.UnitIssueOrder(gv_mutteringJohn, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("Beacon", 1), rt.fn.PointFromId(757)), rt.C.c_orderQueueReplace);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_MutteringJohnQ_Init(): any {
      (gt_MutteringJohnQ = rt.fn.TriggerCreate("gt_MutteringJohnQ_Func"));
      rt.fn.TriggerAddEventUnitRange(gt_MutteringJohnQ, null, rt.fn.UnitFromId(645), 5.0, true);
    }
    function* gt_MutteringJohnDespawn_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_mutteringJohn))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_MutteringJohnDespawn_Init(): any {
      (gt_MutteringJohnDespawn = rt.fn.TriggerCreate("gt_MutteringJohnDespawn_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_MutteringJohnDespawn, null, rt.fn.PointFromId(757), 1.0, true);
    }
    function* gt_ThisisuglyQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00038", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ThisisuglyQ_Init(): any {
      (gt_ThisisuglyQ = rt.fn.TriggerCreate("gt_ThisisuglyQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_ThisisuglyQ, null, rt.fn.RegionFromId(2), true);
    }
    function* gt_GhostTownEntranceCarcass_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(47), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_GhostTownEntranceCarcass_Init(): any {
      (gt_GhostTownEntranceCarcass = rt.fn.TriggerCreate("gt_GhostTownEntranceCarcass_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_GhostTownEntranceCarcass, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(47)), 5.0, true);
    }
    function* gt_GhostTownExitCarcass1_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(43), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_GhostTownExitCarcass1_Init(): any {
      (gt_GhostTownExitCarcass1 = rt.fn.TriggerCreate("gt_GhostTownExitCarcass1_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_GhostTownExitCarcass1, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(43)), 5.0, true);
    }
    function* gt_GhostTownExitCarcass2_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(44), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_GhostTownExitCarcass2_Init(): any {
      (gt_GhostTownExitCarcass2 = rt.fn.TriggerCreate("gt_GhostTownExitCarcass2_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_GhostTownExitCarcass2, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(44)), 5.0, true);
    }
    function* gt_GhostTownExitCarcass3_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(45), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_GhostTownExitCarcass3_Init(): any {
      (gt_GhostTownExitCarcass3 = rt.fn.TriggerCreate("gt_GhostTownExitCarcass3_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_GhostTownExitCarcass3, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(45)), 5.0, true);
    }
    function* gt_GhostTownExitCarcass4_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(46), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_GhostTownExitCarcass4_Init(): any {
      (gt_GhostTownExitCarcass4 = rt.fn.TriggerCreate("gt_GhostTownExitCarcass4_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_GhostTownExitCarcass4, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(46)), 5.0, true);
    }
    function* gt_RiksvilleAutoSave01_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libCamp_gf_CreateMissionAutosavePoint(rt.fn.StringExternal("Param/Value/B0E84317"));
      rt.fn.TriggerExecute(gt_RiksvilleTownSquareViewQ, true, false);
      return true;
    }
    function gt_RiksvilleAutoSave01_Init(): any {
      (gt_RiksvilleAutoSave01 = rt.fn.TriggerCreate("gt_RiksvilleAutoSave01_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_RiksvilleAutoSave01, null, rt.fn.RegionFromId(61), true);
    }
    function* gt_RiksvilleTownSquareViewQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.SoundPlay(rt.fn.SoundLink("TUIWarningPing", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Adjutant00010", (-1)), rt.C.c_transmissionDurationAdd, 0.0, false));
      rt.fn.VisRevealerCreate(gv_p1_USER, rt.fn.RegionFromId(59));
      (gv_riksvilleTownSquareReavler = rt.fn.VisRevealerLastCreated());
      rt.fn.CameraLockInput(gv_p1_USER, true);
      rt.fn.CameraPan(gv_p1_USER, rt.fn.PointFromId(165), 1.0, (-1), 20, false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.CameraLockInput(gv_p1_USER, false);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingFighter", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(134));
      (gv_viking01 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingFighter", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(111));
      (gv_viking02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingFighter", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(960));
      (gv_viking03 = rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(gv_viking01, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(171)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_viking02, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(172)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_viking03, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(959)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionFromId(35), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(953)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionFromId(39), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(2614)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionFromId(27), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(1949)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionFromId(38), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(2615)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupFilter("Firebat", rt.C.c_playerAny, gv_riksvilleTownSquareDominion, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_17 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_17 > 50000) break;
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(2177)), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.MinimapPing(rt.fn.PlayerGroupAll(), rt.fn.RegionGetCenter(rt.fn.RegionFromId(6)), 3.0, rt.fn.Color(100.00, 0.00, 0.00));
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/ED89FBB2"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(6)));
      (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00011", (-1)), rt.C.c_transmissionDurationAdd, 0.0, false));
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_RiksvilleTownSquareDropPods, true, false);
      (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor01MusicEventA", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RiksvilleTownSquareViewQ_Init(): any {
      (gt_RiksvilleTownSquareViewQ = rt.fn.TriggerCreate("gt_RiksvilleTownSquareViewQ_Func"));
    }
    function* gt_RiksvilleTownSquareDropPods_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      if ((((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.PointFromId(113), 10.0), rt.fn.CameraGetTarget(gv_p1_USER)), true)) && (rt.eq(gv_gameOver, false))) && (rt.eq(gv_inCinematic, false)))) {
        rt.fn.CameraShakeStart(gv_p1_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.02, 2.0, 100.0, 2.0);
      } else {
      }
      (yield* rt.gen.Wait(0.1, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(3, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(58));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitLastCreatedGroup(), gv_dropGroup);
      rt.fn.libCamp_gf_CreateDropPod(0, rt.fn.PointFromId(113), gv_dropGroup, false);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(3, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(89));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitLastCreatedGroup(), gv_dropGroup);
      rt.fn.libCamp_gf_CreateDropPod(0, rt.fn.PointFromId(1671), rt.fn.UnitLastCreatedGroup(), false);
      (yield* rt.gen.Wait(0.3, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(3, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(106));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitLastCreatedGroup(), gv_dropGroup);
      if ((rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 1)), true))) {
        rt.fn.UnitGroupLoopBegin(gv_dropGroup);
        let __guard_18 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_18 > 50000) break;
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringExternal("Param/Value/3F86456C"), rt.fn.StringExternal("Param/Value/4925FF9B"), rt.fn.StringExternal("Param/Value/6E1E2FF9"));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
      } else {
      }
      rt.fn.libCamp_gf_CreateDropPod(0, rt.fn.PointFromId(1672), rt.fn.UnitLastCreatedGroup(), true);
      rt.fn.UnitGroupIssueOrder(gv_dropGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(2177)), rt.C.c_orderQueueReplace);
      return true;
    }
    function gt_RiksvilleTownSquareDropPods_Init(): any {
      (gt_RiksvilleTownSquareDropPods = rt.fn.TriggerCreate("gt_RiksvilleTownSquareDropPods_Func"));
    }
    function* gt_RiksvilleTownSquareClear_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_sPEAKER: any = null;
      (lv_sPEAKER = null);
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(gv_riksvilleTownSquareDominion, rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.TriggerExecuteWait(gt_RiksvilleTownSquareClearDialogueQ, true, true));
      rt.fn.TriggerEnable(gt_PlayHoloboard02Q, true);
      rt.fn.TriggerEnable(gt_CreateReticule2, true);
      rt.fn.TriggerEnable(gt_CreateReticule3, true);
      rt.fn.TriggerEnable(gt_PlayHoloboard04Q, true);
      rt.fn.TriggerEnable(gt_CreateReticule4, true);
      rt.fn.TriggerEnable(gt_RiksvilleTownRevealCheck, true);
      return true;
    }
    function gt_RiksvilleTownSquareClear_Init(): any {
      (gt_RiksvilleTownSquareClear = rt.fn.TriggerCreate("gt_RiksvilleTownSquareClear_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_RiksvilleTownSquareClear, null);
    }
    function* gt_RiksvilleTownSquareClearDialogueQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_speaker: any = null;
      (lv_speaker = null);
      if ((!runActions)) {
        return true;
      }
      (lv_speaker = rt.fn.UnitGroupRandomUnit(gv_dropGroup, rt.C.c_unitCountAlive));
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/A3BF4F95"), null, lv_speaker);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(lv_speaker), true))) {
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        rt.fn.libNtve_gf_AttachActorToUnit(lv_speaker, "TalkIcon", "Origin");
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(lv_speaker, rt.fn.SoundLink("TRaynor03Marine500016", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      } else {
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RiksvilleTownSquareClearDialogueQ_Init(): any {
      (gt_RiksvilleTownSquareClearDialogueQ = rt.fn.TriggerCreate("gt_RiksvilleTownSquareClearDialogueQ_Func"));
    }
    function* gt_RiksvilleTownSquareVikingRemove_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((((rt.eq(gv_viking01, rt.fn.EventUnit())) || (rt.eq(gv_viking02, rt.fn.EventUnit()))) || (rt.eq(gv_viking03, rt.fn.EventUnit()))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_RiksvilleTownSquareVikingRemove_Init(): any {
      (gt_RiksvilleTownSquareVikingRemove = rt.fn.TriggerCreate("gt_RiksvilleTownSquareVikingRemove_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_RiksvilleTownSquareVikingRemove, null, rt.fn.RegionFromId(37), true);
    }
    function* gt_RiksvilleTownRevealCheck_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(6), rt.fn.UnitFilter(0, 0, 0, 0), 0), rt.C.c_unitCountAlive) <= 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.VisRevealerDestroy(gv_riksvilleTownSquareReavler);
      return true;
    }
    function gt_RiksvilleTownRevealCheck_Init(): any {
      (gt_RiksvilleTownRevealCheck = rt.fn.TriggerCreate("gt_RiksvilleTownRevealCheck_Func"));
      rt.fn.TriggerEnable(gt_RiksvilleTownRevealCheck, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_RiksvilleTownRevealCheck, 1.0, rt.C.c_timeGame);
    }
    function* gt_SouthieMarineaggroStatue_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_holoboards[3]))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_southieTarget = rt.fn.EventUnitTarget());
      rt.fn.TriggerExecute(gt_SouthieMarineattackQ, true, false);
      return true;
    }
    function gt_SouthieMarineaggroStatue_Init(): any {
      (gt_SouthieMarineaggroStatue = rt.fn.TriggerCreate("gt_SouthieMarineaggroStatue_Func"));
      rt.fn.TriggerAddEventUnitAttacked(gt_SouthieMarineaggroStatue, null);
    }
    function* gt_SouthieMarineaggroProximity_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_southieTarget = rt.fn.EventUnit());
      rt.fn.TriggerExecute(gt_SouthieMarineattackQ, true, false);
      return true;
    }
    function gt_SouthieMarineaggroProximity_Init(): any {
      (gt_SouthieMarineaggroProximity = rt.fn.TriggerCreate("gt_SouthieMarineaggroProximity_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_SouthieMarineaggroProximity, null, rt.fn.RegionFromId(11), true);
    }
    function* gt_SouthieMarineattackQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_mARINES: any = null;
      (lv_mARINES = rt.fn.UnitGroupEmpty());
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_p2_DOMINION_RED, rt.fn.RegionFromId(4), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_19 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_19 > 50000) break;
        rt.fn.UnitGroupAdd(lv_mARINES, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitGetPosition(gv_southieTarget)), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (gv_southieSpeaker = rt.fn.UnitGroupRandomUnit(lv_mARINES, rt.C.c_unitCountAlive));
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_southieSpeaker), true))) {
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        rt.fn.libNtve_gf_AttachActorToUnit(gv_southieSpeaker, "TalkIcon", "Origin");
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01DominionMarine700036", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_southieTransmission = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      } else {
      }
      rt.fn.TriggerQueueExit();
      rt.fn.TriggerEnable(gt_PlayHoloboard03Q, true);
      return true;
    }
    function gt_SouthieMarineattackQ_Init(): any {
      (gt_SouthieMarineattackQ = rt.fn.TriggerCreate("gt_SouthieMarineattackQ_Func"));
    }
    function* gt_SouthieTransmissionKill_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_southieSpeaker))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TransmissionClear(gv_southieTransmission);
      return true;
    }
    function gt_SouthieTransmissionKill_Init(): any {
      (gt_SouthieTransmissionKill = rt.fn.TriggerCreate("gt_SouthieTransmissionKill_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_SouthieTransmissionKill, null);
    }
    function* gt_ThisisbadQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_holoboards[4]))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/EE3C9CCF"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(19)));
      rt.fn.VisRevealArea(gv_p1_USER, rt.fn.RegionFromId(19), 7.0, true);
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      rt.fn.libNtve_gf_AttachActorToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00042", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ThisisbadQ_Init(): any {
      (gt_ThisisbadQ = rt.fn.TriggerCreate("gt_ThisisbadQ_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_ThisisbadQ, null);
    }
    function* gt_EscapeView_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.VisRevealerCreate(gv_p1_USER, rt.fn.RegionFromId(28));
      (gv_escapeRevealer = rt.fn.VisRevealerLastCreated());
      rt.fn.TriggerExecute(gt_HoloboardStopSounds, true, false);
      rt.fn.TriggerExecute(gt_MidEscapeQ, true, false);
      return true;
    }
    function gt_EscapeView_Init(): any {
      (gt_EscapeView = rt.fn.TriggerCreate("gt_EscapeView_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_EscapeView, null, rt.fn.RegionFromId(21), true);
    }
    function* gt_EscapeDamage_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupFilter("Marine", gv_p2_DOMINION_RED, gv_escapeJerks, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_20 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_20 > 50000) break;
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(905)), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(728)), rt.C.c_animNameDefault, "Fidget Inferior End", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(728)), rt.C.c_animNameDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(216)), rt.C.c_animNameDefault, "Fidget Inferior End", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(216)), rt.C.c_animNameDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1074)), rt.C.c_animNameDefault, "Fidget Inferior End", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1074)), rt.C.c_animNameDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(925)), rt.C.c_animNameDefault, "Fidget Inferior End", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(925)), rt.C.c_animNameDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(912)), rt.C.c_animNameDefault, "Fidget Inferior End", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(912)), rt.C.c_animNameDefault);
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(728), "Run", rt.fn.UnitFromId(728), 1);
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(216), "Run", rt.fn.UnitFromId(216), 1);
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(1074), "Run", rt.fn.UnitFromId(1074), 1);
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(925), "Run", rt.fn.UnitFromId(925), 1);
      rt.fn.UnitBehaviorAdd(rt.fn.UnitFromId(912), "Run", rt.fn.UnitFromId(912), 1);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      gf_OrderUnitToMoveThenTurnToTargetPointsFacing(rt.fn.UnitFromId(1074), rt.fn.PointFromId(1835), rt.C.c_orderQueueReplace);
      gf_OrderUnitToMoveThenTurnToTargetPointsFacing(rt.fn.UnitFromId(912), rt.fn.PointFromId(1836), rt.C.c_orderQueueReplace);
      return true;
    }
    function gt_EscapeDamage_Init(): any {
      (gt_EscapeDamage = rt.fn.TriggerCreate("gt_EscapeDamage_Func"));
      rt.fn.TriggerAddEventUnitDamaged(gt_EscapeDamage, rt.fn.UnitRefFromUnit(rt.fn.UnitFromId(1615)), rt.C.c_unitDamageTypeAny, rt.C.c_unitDamageEither, null);
      rt.fn.TriggerAddEventUnitDamaged(gt_EscapeDamage, rt.fn.UnitRefFromUnit(rt.fn.UnitFromId(1464)), rt.C.c_unitDamageTypeAny, rt.C.c_unitDamageEither, null);
    }
    function* gt_EscapeClearQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(gv_escapeJerks, rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(rt.fn.UnitFromId(331)), false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_21 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_21 > 50000) break;
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00044", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_AttachActorToUnit(rt.fn.UnitFromId(216), "TalkIcon", "Origin");
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/665F3043"), null, rt.fn.UnitFromId(216));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Civilian200048", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_AttachActorToUnit(rt.fn.UnitFromId(728), "TalkIcon", "Origin");
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/9E5EA8B9"), null, rt.fn.UnitFromId(728));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01CivilianFemale200050", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00051", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(gt_PlayHoloboard05Q, true);
      rt.fn.TriggerEnable(gt_CreateReticule5, true);
      rt.fn.TriggerEnable(gt_PlayHoloboard06Q, true);
      rt.fn.TriggerEnable(gt_CreateReticule6, true);
      rt.fn.TriggerEnable(gt_EscapeRevealCheck, true);
      return true;
    }
    function gt_EscapeClearQ_Init(): any {
      (gt_EscapeClearQ = rt.fn.TriggerCreate("gt_EscapeClearQ_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_EscapeClearQ, null);
    }
    function* gt_EscapeRevealCheck_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, 0, 0), 0), rt.C.c_unitCountAlive) <= 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.VisRevealerDestroy(gv_escapeRevealer);
      return true;
    }
    function gt_EscapeRevealCheck_Init(): any {
      (gt_EscapeRevealCheck = rt.fn.TriggerCreate("gt_EscapeRevealCheck_Func"));
      rt.fn.TriggerEnable(gt_EscapeRevealCheck, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_EscapeRevealCheck, 1.0, rt.C.c_timeGame);
    }
    function* gt_EscapeRandomCheer_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoE58CDC3B_val: any = 0;
      let lv_civillians: any = null;
      (lv_civillians = rt.fn.UnitGroupEmpty());
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      let __guard_22 = 0;
      while (true) {
        if (++__guard_22 > 50000) break;
        rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitGroup("CivilianFemale", rt.C.c_playerAny, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), lv_civillians);
        rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitGroup("Civilian", rt.C.c_playerAny, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), lv_civillians);
        if ((((rt.fn.UnitGroupCount(gv_escapeJerks, rt.C.c_unitCountAlive) <= 0)) && (rt.eq(gv_onTheMove, false)))) {
          rt.fn.UnitGroupLoopBegin(lv_civillians);
          let __guard_23 = 0;
          while ((!rt.fn.UnitGroupLoopDone())) {
            if (++__guard_23 > 50000) break;
            if (((rt.fn.RandomInt(1, 2) <= 1))) {
              (autoE58CDC3B_val = rt.fn.RandomInt(0, 2));
              if (rt.eq(autoE58CDC3B_val, 0)) {
                rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
                rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory");
              } else {
                if (rt.eq(autoE58CDC3B_val, 1)) {
                  rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
                  rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,01");
                } else {
                  if (rt.eq(autoE58CDC3B_val, 2)) {
                    rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
                    rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,02");
                  } else {
                  }
                }
              }
            } else {
            }
            rt.fn.UnitGroupLoopStep();
          }
          rt.fn.UnitGroupLoopEnd();
        } else {
        }
        (yield* rt.gen.Wait(rt.fn.RandomFixed(1.0, 3.0), rt.C.c_timeGame));
      }
      return true;
    }
    function gt_EscapeRandomCheer_Init(): any {
      (gt_EscapeRandomCheer = rt.fn.TriggerCreate("gt_EscapeRandomCheer_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_EscapeRandomCheer, rt.fn.UnitRefFromUnit(rt.fn.UnitFromId(68)));
    }
    function* gt_CivilianSpawnCrowd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_vis: any = null;
      (lv_vis = null);
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.VisRevealerCreate(gv_p1_USER, rt.fn.RegionFromId(80));
      (lv_vis = rt.fn.VisRevealerLastCreated());
      (gv_onTheMove = true);
      rt.fn.PlayerSetState(gv_p3_RIKSVILLE_YELLOW, rt.C.c_playerStateFidgetingEnabled, true);
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_24 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_24 > 50000) break;
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        rt.fn.UnitBehaviorRemove(rt.fn.UnitGroupLoopCurrent(), "Run", 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupIssueOrder(gv_escapeCivilians, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(94))), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(888));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 1, "male,01");
      (gv_civMarchSpeaker01 = rt.fn.UnitLastCreated());
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(918)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(888));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 2, "male,backpack,01");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(919)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(888));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 2, "male,backpack,02");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1152)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(888));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 3, "male,helmet,02");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1153)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(890));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 3, "male,helmet,03");
      (gv_civMarchSpeaker02 = rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(926)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(890));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 1, "male,helmet,01");
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(920)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_CivilianMarchQ, true, false);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(890));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 2, "male,helmet,02");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1155)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(890));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 1, "male,03");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1154)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(891));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 2, "male,helmet,03");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(927)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.PointFromId(891));
      rt.fn.libNtve_gf_UnitSetVariation(rt.fn.UnitLastCreated(), "Civilian", 1, "male,helmet,03");
      gf_SetCivviePropertiesforSpawnedunit(rt.fn.UnitLastCreated());
      (gv_civMarchSpeaker03 = rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1156)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitLastCreated()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_25 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_25 > 50000) break;
        rt.fn.libNtve_gf_ShareVisionofUnit(rt.fn.UnitGroupLoopCurrent(), true, gv_p1_USER);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(8.0, rt.C.c_timeGame));
      rt.fn.VisRevealerDestroy(lv_vis);
      return true;
    }
    function gt_CivilianSpawnCrowd_Init(): any {
      (gt_CivilianSpawnCrowd = rt.fn.TriggerCreate("gt_CivilianSpawnCrowd_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_CivilianSpawnCrowd, null, rt.fn.RegionFromId(93), true);
    }
    function* gt_CivilianMarchQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      rt.fn.libNtve_gf_AttachActorToUnit(gv_civMarchSpeaker01, "TalkIcon", "Origin");
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/2807169B"), null, gv_civMarchSpeaker01);
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Civilian4WhitewGoggles00005", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.libNtve_gf_AttachActorToUnit(gv_civMarchSpeaker02, "TalkIcon", "Origin");
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/0AA42C42"), null, gv_civMarchSpeaker02);
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Civilian700056", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.libNtve_gf_SetAlliance(gv_p3_RIKSVILLE_YELLOW, gv_p2_DOMINION_RED, 5);
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_26 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_26 > 50000) break;
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        rt.fn.UnitBehaviorAdd(rt.fn.UnitGroupLoopCurrent(), "CivilianEnableWeapon", rt.fn.UnitGroupLoopCurrent(), 1);
        rt.fn.UnitBehaviorAdd(rt.fn.UnitGroupLoopCurrent(), "Run", rt.fn.UnitGroupLoopCurrent(), 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_27 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_27 > 50000) break;
        rt.fn.libNtve_gf_MakeUnitInvulnerable(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      if ((rt.eq(gv_escapeCivillansFinalOrderIssued, false))) {
        if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[6]), true))) {
          rt.fn.UnitGroupIssueOrder(gv_escapeCivilians, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_holoboards[6]), rt.C.c_orderQueueAddToEnd);
        } else {
          rt.fn.UnitGroupIssueOrder(gv_escapeCivilians, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(5))), rt.C.c_orderQueueAddToEnd);
        }
      } else {
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_CivilianMarchQ_Init(): any {
      (gt_CivilianMarchQ = rt.fn.TriggerCreate("gt_CivilianMarchQ_Func"));
    }
    function* gt_Flyawaybirdie_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(49), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_Flyawaybirdie_Init(): any {
      (gt_Flyawaybirdie = rt.fn.TriggerCreate("gt_Flyawaybirdie_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_Flyawaybirdie, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(49)), 5.0, true);
    }
    function* gt_FlyawaybirdieptIItheBirdening_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(3), "AnimalCorpse", rt.C.c_animNameDefault, "Death", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      return true;
    }
    function gt_FlyawaybirdieptIItheBirdening_Init(): any {
      (gt_FlyawaybirdieptIItheBirdening = rt.fn.TriggerCreate("gt_FlyawaybirdieptIItheBirdening_Func"));
      rt.fn.TriggerAddEventUnitRangePoint(gt_FlyawaybirdieptIItheBirdening, null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(3)), 5.0, true);
    }
    function* gt_DominionCompoundViewQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.VisRevealerCreate(gv_p1_USER, rt.fn.RegionFromId(92));
      (gv_dominionCompoundRevealer = rt.fn.VisRevealerLastCreated());
      rt.fn.TriggerEnable(gt_DominionCompoundWarningLights, true);
      rt.fn.TriggerExecute(gt_DominionCivilianCompound, true, false);
      rt.fn.UnitGroupIssueOrder(gv_dominionCompoundGuards, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(82)), rt.C.c_orderQueueReplace);
      (gv_escapeCivillansFinalOrderIssued = true);
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_28 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_28 > 50000) break;
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(17))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/A8484597"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(92)));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01DominionOfficer100054", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_AttachActorToUnit(gv_civMarchSpeaker03, "TalkIcon", "Origin");
      rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/26D5D7A5"), null, gv_civMarchSpeaker03);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Civilian800061", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_DominionCompoundViewQ_Init(): any {
      (gt_DominionCompoundViewQ = rt.fn.TriggerCreate("gt_DominionCompoundViewQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_DominionCompoundViewQ, null, rt.fn.RegionFromId(14), true);
    }
    function* gt_DominionCompoundVikingland_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((((((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER)) && (rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p1_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true)))) || (((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p3_RIKSVILLE_YELLOW)) && (rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_p3_RIKSVILLE_YELLOW, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(41), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(350)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(41), rt.fn.Order(rt.fn.AbilityCommand("AssaultMode", 0)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(118), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(95)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(118), rt.fn.Order(rt.fn.AbilityCommand("AssaultMode", 0)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(189), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(205)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(189), rt.fn.Order(rt.fn.AbilityCommand("AssaultMode", 0)), rt.C.c_orderQueueAddToEnd);
      return true;
    }
    function gt_DominionCompoundVikingland_Init(): any {
      (gt_DominionCompoundVikingland = rt.fn.TriggerCreate("gt_DominionCompoundVikingland_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_DominionCompoundVikingland, null, rt.fn.RegionFromId(24), true);
    }
    function* gt_DominionCompoundClear_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(gv_dominionCompoundGuards, rt.C.c_unitCountAlive) <= 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_compoundClear = true);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionFromId(12), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_29 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_29 > 50000) break;
        rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitBehaviorAdd(rt.fn.UnitGroupLoopCurrent(), "CivilianEnableWeapon", rt.fn.UnitGroupLoopCurrent(), 1);
        if ((rt.eq(gv_escapeCivillansFinalOrderIssued, false))) {
          rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitFromId(105)), rt.C.c_orderQueueReplace);
        } else {
        }
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_DominionCompoundClear_Init(): any {
      (gt_DominionCompoundClear = rt.fn.TriggerCreate("gt_DominionCompoundClear_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_DominionCompoundClear, null);
    }
    function* gt_DominionCompoundMove_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p3_RIKSVILLE_YELLOW))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_DominionCompoundCheer, true, false);
      return true;
    }
    function gt_DominionCompoundMove_Init(): any {
      (gt_DominionCompoundMove = rt.fn.TriggerCreate("gt_DominionCompoundMove_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_DominionCompoundMove, null, rt.fn.RegionFromId(1), true);
    }
    function* gt_DominionCompoundCheer_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoDCFB51D0_val: any = 0;
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupFilterPlayer(gv_dominionCompoundCivilian, gv_p3_RIKSVILLE_YELLOW, 0));
      let __guard_30 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_30 > 50000) break;
        if (((rt.fn.RandomInt(1, 8) <= 4))) {
          (autoDCFB51D0_val = rt.fn.RandomInt(0, 2));
          if (rt.eq(autoDCFB51D0_val, 0)) {
            rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
            rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory");
          } else {
            if (rt.eq(autoDCFB51D0_val, 1)) {
              rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
              rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,01");
            } else {
              if (rt.eq(autoDCFB51D0_val, 2)) {
                rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
                rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,Fidget");
              } else {
              }
            }
          }
        } else {
          if (((rt.fn.RandomInt(1, 8) <= 4))) {
            rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 4), rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)))), rt.C.c_orderQueueAddToEnd);
          } else {
          }
        }
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(rt.fn.RandomFixed(4.0, 5.5), rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_DominionCompoundCheer, true, false);
      return true;
    }
    function gt_DominionCompoundCheer_Init(): any {
      (gt_DominionCompoundCheer = rt.fn.TriggerCreate("gt_DominionCompoundCheer_Func"));
    }
    function* gt_DominionCompoundWarningLights_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(92), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))) {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
        rt.fn.SoundPlay(rt.fn.SoundLink("UI_TerranKlaxonAlert", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
        rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(92), "BullhornLights", rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        (yield* rt.gen.SoundWait(rt.fn.SoundLastPlayed(), 0.0, rt.C.c_soundOffsetEnd));
        rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(92), "BullhornLights", rt.C.c_animNameDefault, "Stand", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        (yield* rt.gen.Wait(10.0, rt.C.c_timeReal));
        rt.fn.TriggerEnable(gt_DominionCompoundWarningLights, true);
      } else {
      }
      return true;
    }
    function gt_DominionCompoundWarningLights_Init(): any {
      (gt_DominionCompoundWarningLights = rt.fn.TriggerCreate("gt_DominionCompoundWarningLights_Func"));
      rt.fn.TriggerEnable(gt_DominionCompoundWarningLights, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_DominionCompoundWarningLights, 1.0, rt.C.c_timeGame);
    }
    function* gt_DominionCivilianCompound_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto182B399C_val: any = 0;
      let auto1DC2F67E_val: any = 0;
      let auto937DAFB3_val: any = 0;
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_compoundClear, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (auto182B399C_val = rt.fn.RandomInt(0, 2));
      if (rt.eq(auto182B399C_val, 0)) {
        (auto1DC2F67E_val = rt.fn.RandomInt(0, 2));
        if (rt.eq(auto1DC2F67E_val, 0)) {
          rt.fn.UnitIssueOrder(rt.fn.UnitFromId(10), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(23))), rt.C.c_orderQueueReplace);
        } else {
          if (rt.eq(auto1DC2F67E_val, 1)) {
            rt.fn.UnitIssueOrder(rt.fn.UnitFromId(628), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(23))), rt.C.c_orderQueueReplace);
          } else {
            if (rt.eq(auto1DC2F67E_val, 1)) {
              rt.fn.UnitIssueOrder(rt.fn.UnitFromId(323), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(23))), rt.C.c_orderQueueReplace);
            } else {
            }
          }
        }
      } else {
        if (rt.eq(auto182B399C_val, 1)) {
          (auto937DAFB3_val = rt.fn.RandomInt(0, 2));
          if (rt.eq(auto937DAFB3_val, 0)) {
            rt.fn.UnitIssueOrder(rt.fn.UnitFromId(719), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(60))), rt.C.c_orderQueueReplace);
          } else {
            if (rt.eq(auto937DAFB3_val, 1)) {
              rt.fn.UnitIssueOrder(rt.fn.UnitFromId(677), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(60))), rt.C.c_orderQueueReplace);
            } else {
              if (rt.eq(auto937DAFB3_val, 2)) {
                rt.fn.UnitIssueOrder(rt.fn.UnitFromId(277), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(60))), rt.C.c_orderQueueReplace);
              } else {
              }
            }
          }
        } else {
        }
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      (yield* rt.gen.Wait(rt.fn.RandomFixed(2.0, 5.0), rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_DominionCivilianCompound, true, false);
      return true;
    }
    function gt_DominionCivilianCompound_Init(): any {
      (gt_DominionCivilianCompound = rt.fn.TriggerCreate("gt_DominionCivilianCompound_Func"));
    }
    function* gt_DominionCompoundReticleKiller_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(158)))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitTarget()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_KillModel(gv_actorObjectiveMain);
      return true;
    }
    function gt_DominionCompoundReticleKiller_Init(): any {
      (gt_DominionCompoundReticleKiller = rt.fn.TriggerCreate("gt_DominionCompoundReticleKiller_Func"));
      rt.fn.TriggerAddEventUnitAttacked(gt_DominionCompoundReticleKiller, null);
    }
    function* gt_CreateReticule2_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(gv_holoReticules[2], null))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[2]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[2]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/725E333A"));
      (gv_holoPing[2] = rt.fn.PingLastCreated());
      rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[2], "BriefingUnitSelectRed", "Center");
      (gv_holoReticules[2] = rt.fn.libNtve_gf_ActorLastCreated());
      return true;
    }
    function gt_CreateReticule2_Init(): any {
      (gt_CreateReticule2 = rt.fn.TriggerCreate("gt_CreateReticule2_Func"));
      rt.fn.TriggerEnable(gt_CreateReticule2, false);
      rt.fn.TriggerAddEventUnitRange(gt_CreateReticule2, null, rt.fn.UnitFromId(24), 8.0, true);
    }
    function* gt_CreateReticule3_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(gv_holoReticules[3], null))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[3]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[3]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/026FC5EA"));
      (gv_holoPing[3] = rt.fn.PingLastCreated());
      rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[3], "BriefingUnitSelectRed", "Center");
      (gv_holoReticules[3] = rt.fn.libNtve_gf_ActorLastCreated());
      return true;
    }
    function gt_CreateReticule3_Init(): any {
      (gt_CreateReticule3 = rt.fn.TriggerCreate("gt_CreateReticule3_Func"));
      rt.fn.TriggerEnable(gt_CreateReticule3, false);
      rt.fn.TriggerAddEventUnitRange(gt_CreateReticule3, null, rt.fn.UnitFromId(207), 4.0, true);
    }
    function* gt_CreateReticule4_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(gv_holoReticules[4], null))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[4]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[4]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/60CEFB49"));
      (gv_holoPing[4] = rt.fn.PingLastCreated());
      rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[4], "BriefingUnitSelectRed", "Center");
      (gv_holoReticules[4] = rt.fn.libNtve_gf_ActorLastCreated());
      return true;
    }
    function gt_CreateReticule4_Init(): any {
      (gt_CreateReticule4 = rt.fn.TriggerCreate("gt_CreateReticule4_Func"));
      rt.fn.TriggerEnable(gt_CreateReticule4, false);
      rt.fn.TriggerAddEventUnitRange(gt_CreateReticule4, null, rt.fn.UnitFromId(32), 8.0, true);
    }
    function* gt_CreateReticule5_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(gv_holoReticules[5], null))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[5]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[5]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/CAC35025"));
      (gv_holoPing[5] = rt.fn.PingLastCreated());
      rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[5], "BriefingUnitSelectRed", "Center");
      (gv_holoReticules[5] = rt.fn.libNtve_gf_ActorLastCreated());
      return true;
    }
    function gt_CreateReticule5_Init(): any {
      (gt_CreateReticule5 = rt.fn.TriggerCreate("gt_CreateReticule5_Func"));
      rt.fn.TriggerEnable(gt_CreateReticule5, false);
      rt.fn.TriggerAddEventUnitRange(gt_CreateReticule5, null, rt.fn.UnitFromId(68), 8.0, true);
    }
    function* gt_CreateReticule6_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p1_USER))))) {
          return false;
        }
        if ((!((rt.eq(gv_holoReticules[6], null))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[6]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[6]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/D95646BF"));
      (gv_holoPing[6] = rt.fn.PingLastCreated());
      rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[6], "BriefingUnitSelectRed", "Center");
      (gv_holoReticules[6] = rt.fn.libNtve_gf_ActorLastCreated());
      return true;
    }
    function gt_CreateReticule6_Init(): any {
      (gt_CreateReticule6 = rt.fn.TriggerCreate("gt_CreateReticule6_Func"));
      rt.fn.TriggerEnable(gt_CreateReticule6, false);
      rt.fn.TriggerAddEventUnitRange(gt_CreateReticule6, null, rt.fn.UnitFromId(2694), 8.0, true);
    }
    function* gt_HoloReticuleKiller_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoF9DC6FF0_val: any = null;
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "MengskHologramBillboard"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (autoF9DC6FF0_val = rt.fn.EventUnit());
      if (rt.eq(autoF9DC6FF0_val, gv_holoboards[1])) {
        rt.fn.libNtve_gf_KillModel(gv_holoReticules[1]);
      } else {
        if (rt.eq(autoF9DC6FF0_val, gv_holoboards[2])) {
          rt.fn.libNtve_gf_KillModel(gv_holoReticules[2]);
        } else {
          if (rt.eq(autoF9DC6FF0_val, gv_holoboards[3])) {
            rt.fn.libNtve_gf_KillModel(gv_holoReticules[3]);
          } else {
            if (rt.eq(autoF9DC6FF0_val, gv_holoboards[4])) {
              rt.fn.libNtve_gf_KillModel(gv_holoReticules[4]);
            } else {
              if (rt.eq(autoF9DC6FF0_val, gv_holoboards[5])) {
                rt.fn.libNtve_gf_KillModel(gv_holoReticules[5]);
              } else {
                if (rt.eq(autoF9DC6FF0_val, gv_holoboards[6])) {
                  rt.fn.libNtve_gf_KillModel(gv_holoReticules[6]);
                } else {
                }
              }
            }
          }
        }
      }
      return true;
    }
    function gt_HoloReticuleKiller_Init(): any {
      (gt_HoloReticuleKiller = rt.fn.TriggerCreate("gt_HoloReticuleKiller_Func"));
      rt.fn.TriggerAddEventUnitAttacked(gt_HoloReticuleKiller, null);
    }
    function* gt_HoloPingKiller_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto63F728EE_val: any = null;
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "MengskHologramBillboard"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (auto63F728EE_val = rt.fn.EventUnit());
      if (rt.eq(auto63F728EE_val, gv_holoboards[1])) {
        rt.fn.PingDestroy(gv_holoPing[1]);
      } else {
        if (rt.eq(auto63F728EE_val, gv_holoboards[2])) {
          rt.fn.PingDestroy(gv_holoPing[2]);
        } else {
          if (rt.eq(auto63F728EE_val, gv_holoboards[3])) {
            rt.fn.PingDestroy(gv_holoPing[3]);
          } else {
            if (rt.eq(auto63F728EE_val, gv_holoboards[4])) {
              rt.fn.PingDestroy(gv_holoPing[4]);
            } else {
              if (rt.eq(auto63F728EE_val, gv_holoboards[5])) {
                rt.fn.PingDestroy(gv_holoPing[5]);
              } else {
                if (rt.eq(auto63F728EE_val, gv_holoboards[6])) {
                  rt.fn.PingDestroy(gv_holoPing[6]);
                } else {
                }
              }
            }
          }
        }
      }
      return true;
    }
    function gt_HoloPingKiller_Init(): any {
      (gt_HoloPingKiller = rt.fn.TriggerCreate("gt_HoloPingKiller_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_HoloPingKiller, null);
    }
    function* gt_PlayHoloboard01Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(13), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[1]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[1]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[1]), rt.C.c_animNameDefault, "Talk Five", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/4524782E"), null, gv_holoboards[1]);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00018", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission01 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[1]), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard01Q_Init(): any {
      (gt_PlayHoloboard01Q = rt.fn.TriggerCreate("gt_PlayHoloboard01Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard01Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard01Q, 3.0, rt.C.c_timeGame);
    }
    function* gt_PlayHoloboard02Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(6), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[2]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[2]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[2]), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/4590B606"), null, gv_holoboards[2]);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00012", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission02 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[2]), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard02Q_Init(): any {
      (gt_PlayHoloboard02Q = rt.fn.TriggerCreate("gt_PlayHoloboard02Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard02Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard02Q, 1.0, rt.C.c_timeGame);
    }
    function* gt_PlayHoloboard03Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_hOLOBOARD: any = null;
      (lv_hOLOBOARD = gv_holoboards[3]);
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_hOLOBOARD), 5.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(lv_hOLOBOARD), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[3]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_hOLOBOARD), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/3C66BAA3"), null, lv_hOLOBOARD);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00022", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission03 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_hOLOBOARD), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard03Q_Init(): any {
      (gt_PlayHoloboard03Q = rt.fn.TriggerCreate("gt_PlayHoloboard03Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard03Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard03Q, 1.0, rt.C.c_timeGame);
    }
    function* gt_PlayHoloboard04Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_hOLOBOARD: any = null;
      (lv_hOLOBOARD = gv_holoboards[4]);
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_hOLOBOARD), 8.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(lv_hOLOBOARD), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[4]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_hOLOBOARD), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/727226F7"), null, lv_hOLOBOARD);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00025", (-1)), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission04 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_hOLOBOARD), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard04Q_Init(): any {
      (gt_PlayHoloboard04Q = rt.fn.TriggerCreate("gt_PlayHoloboard04Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard04Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard04Q, 1.0, rt.C.c_timeGame);
    }
    function* gt_PlayHoloboard05Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[5]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[5]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[5]), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/FF937503"), null, gv_holoboards[5]);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00007", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission05 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[5]), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard05Q_Init(): any {
      (gt_PlayHoloboard05Q = rt.fn.TriggerCreate("gt_PlayHoloboard05Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard05Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard05Q, 3.0, rt.C.c_timeGame);
    }
    function* gt_PlayHoloboard06Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerQueueIsEmpty(), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(gv_holoboards[6]), 6.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[6]), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.UnitIsAlive(gv_holoboards[6]), true))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[6]), rt.C.c_animNameDefault, "Talk One", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/30E290C4"), null, gv_holoboards[6]);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00031", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
        (gv_holoboardTransmission06 = rt.fn.TransmissionLastSent());
        (yield* rt.gen.TransmissionWait(rt.fn.TransmissionLastSent(), 0.0));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[6]), rt.C.c_animNameDefault);
      } else {
      }
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      return true;
    }
    function gt_PlayHoloboard06Q_Init(): any {
      (gt_PlayHoloboard06Q = rt.fn.TriggerCreate("gt_PlayHoloboard06Q_Func"));
      rt.fn.TriggerEnable(gt_PlayHoloboard06Q, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayHoloboard06Q, 3.0, rt.C.c_timeGame);
    }
    function* gt_HoloboardStopSounds_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((((((((rt.eq(rt.fn.EventUnit(), gv_holoboards[1])) || (rt.eq(rt.fn.EventUnit(), gv_holoboards[2]))) || (rt.eq(rt.fn.EventUnit(), gv_holoboards[3]))) || (rt.eq(rt.fn.EventUnit(), gv_holoboards[4]))) || (rt.eq(rt.fn.EventUnit(), gv_holoboards[5]))) || (rt.eq(rt.fn.EventUnit(), gv_holoboards[6]))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TransmissionClear(gv_holoboardTransmission01);
      rt.fn.TransmissionClear(gv_holoboardTransmission02);
      rt.fn.TransmissionClear(gv_holoboardTransmission03);
      rt.fn.TransmissionClear(gv_holoboardTransmission04);
      rt.fn.TransmissionClear(gv_holoboardTransmission05);
      rt.fn.TransmissionClear(gv_holoboardTransmission06);
      return true;
    }
    function gt_HoloboardStopSounds_Init(): any {
      (gt_HoloboardStopSounds = rt.fn.TriggerCreate("gt_HoloboardStopSounds_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_HoloboardStopSounds, null);
    }
    function* gt_TipStoryModeQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateStorymodeTips();
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipStoryModeQ_Init(): any {
      (gt_TipStoryModeQ = rt.fn.TriggerCreate("gt_TipStoryModeQ_Func"));
    }
    function* gt_TipThisisnotaherogameQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor01_UniqueUnits", 0, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipThisisnotaherogameQ_Init(): any {
      (gt_TipThisisnotaherogameQ = rt.fn.TriggerCreate("gt_TipThisisnotaherogameQ_Func"));
    }
    function* gt_TipUnitNewUnitMarinesQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor01_Marines", 1, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipUnitNewUnitMarinesQ_Init(): any {
      (gt_TipUnitNewUnitMarinesQ = rt.fn.TriggerCreate("gt_TipUnitNewUnitMarinesQ_Func"));
    }
    function* gt_TipTutorialVideosQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.HelpPanelAddTip(rt.fn.PlayerGroupAll(), rt.fn.libNtve_gf_FormatTipTitle(rt.fn.StringExternal("Param/Value/47389DBA"), 0), rt.fn.StringExternal("Param/Value/A4DB4B84"), rt.fn.StringExternal("Param/Value/327C19BC"), "Assets\\Textures\\btn-tips-tutorial.dds");
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipTutorialVideosQ_Init(): any {
      (gt_TipTutorialVideosQ = rt.fn.TriggerCreate("gt_TipTutorialVideosQ_Func"));
    }
    function* gt_StatHoloboardsDestroyed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "MengskHologramBillboard"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_holoboardsDestroyed += 1);
      return true;
    }
    function gt_StatHoloboardsDestroyed_Init(): any {
      (gt_StatHoloboardsDestroyed = rt.fn.TriggerCreate("gt_StatHoloboardsDestroyed_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_StatHoloboardsDestroyed, null);
    }
    function* gt_StatDominionMarinesKilled_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Marine"))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_p2_DOMINION_RED))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_dominionMarinesKilled += 1);
      return true;
    }
    function gt_StatDominionMarinesKilled_Init(): any {
      (gt_StatDominionMarinesKilled = rt.fn.TriggerCreate("gt_StatDominionMarinesKilled_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_StatDominionMarinesKilled, null);
    }
    function* gt_Achievement5RaynorKillsNormal_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGetPropertyFixed(gv_raynor, rt.C.c_unitPropKills, rt.C.c_unitPropCurrent) >= 5.0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.AchievementAward(gv_p1_USER, "TRaynor01_2");
      return true;
    }
    function gt_Achievement5RaynorKillsNormal_Init(): any {
      (gt_Achievement5RaynorKillsNormal = rt.fn.TriggerCreate("gt_Achievement5RaynorKillsNormal_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_Achievement5RaynorKillsNormal, null);
    }
    function* gt_VictoryTowerDestroyed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_gameOver = true);
      rt.fn.libNtve_gf_ChangeUnitDamage(gv_raynor, 0, 1);
      rt.fn.CameraPan(gv_p1_USER, rt.fn.PointFromId(2439), 2.0, (-1), 20, false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_ObjectiveDestroyLogisticalHQComplete, true, false);
      (yield* rt.TriggerExecuteWait(gt_ObjectiveRaynorSurviveComplete, true, true));
      (yield* rt.gen.libCamp_gf_RunMissionVictorySequence(gt_VictoryQ));
      return true;
    }
    function gt_VictoryTowerDestroyed_Init(): any {
      (gt_VictoryTowerDestroyed = rt.fn.TriggerCreate("gt_VictoryTowerDestroyed_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_VictoryTowerDestroyed, rt.fn.UnitRefFromUnit(rt.fn.UnitFromId(158)));
    }
    function* gt_Victory_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_civvies: any = 0;
      (lv_civvies = 0);
      if ((!runActions)) {
        return true;
      }
      if ((((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveDestroyLogisticalHQ), rt.C.c_objectiveStateCompleted)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveDestroyDominionHoloboards), rt.C.c_objectiveStateCompleted))) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRaynorMustLIVE), rt.C.c_objectiveStateCompleted)))) {
        rt.fn.AchievementAward(gv_p1_USER, "TRaynor01_1");
      } else {
      }
      if (((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionPlayableMap(), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0)))) {
        rt.fn.AchievementAward(gv_p1_USER, "TRaynor01_3");
      } else {
      }
      (lv_civvies = ((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Civilian", rt.C.c_playerAny, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) + rt.fn.UnitGroupCount(rt.fn.UnitGroup("CivilianFemale", rt.C.c_playerAny, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive))));
      (lv_civvies += 15);
      (gv_riksvillePopulation += 14);
      rt.fn.VictoryPanelAddAchievement("TRaynor01_1");
      rt.fn.VictoryPanelAddAchievement("TRaynor01_2");
      rt.fn.VictoryPanelAddAchievement("TRaynor01_3");
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/305C1261"), (((rt.fn.IntToText(gv_dominionMarinesKilled) + rt.fn.StringExternal("Param/Value/21A5288A")) + rt.fn.IntToText(gv_dominionMarinesTotal))));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/2B86A39F"), (((rt.fn.IntToText(lv_civvies) + rt.fn.StringExternal("Param/Value/72BD619E")) + rt.fn.IntToText(gv_riksvillePopulation))));
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsLostCount");
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/3516E70A"), rt.fn.StringExternal("Param/Value/0D47C518"));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/37CFD1A9"), (((rt.fn.IntToText(gv_holoboardsDestroyed) + rt.fn.StringExternal("Param/Value/01D82F01")) + rt.fn.IntToText(gv_objectiveTaskDestroyDominionHoloboardsTotal))));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/E609FF5F"), (rt.fn.IntToText(rt.fn.libNtve_gf_UnitGetPropertyKills(gv_raynor, rt.C.c_unitPropCurrent))));
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_p1_USER, rt.C.c_gameOverVictory));
      return true;
    }
    function gt_Victory_Init(): any {
      (gt_Victory = rt.fn.TriggerCreate("gt_Victory_Func"));
    }
    function* gt_DefeatUnitsDead_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_p1_USER, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterPreventDefeat)), 0), 0), rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_gameOver = true);
      rt.fn.TriggerQueuePause(true);
      rt.fn.TriggerQueueClear(rt.C.c_triggerQueueRemove);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
      rt.fn.libCamp_gf_DisplayCampaignMessage(rt.fn.PlayerGroupAll(), 0, rt.fn.StringExternal("Param/Value/D32D77D7"), 0);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_Defeat, true, false);
      return true;
    }
    function gt_DefeatUnitsDead_Init(): any {
      (gt_DefeatUnitsDead = rt.fn.TriggerCreate("gt_DefeatUnitsDead_Func"));
      rt.fn.TriggerEnable(gt_DefeatUnitsDead, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_DefeatUnitsDead, 1.0, rt.C.c_timeGame);
    }
    function* gt_DefeatRaynorDead_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Raynor01"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_gameOver = true);
      rt.fn.TriggerQueuePause(true);
      rt.fn.TriggerQueueClear(rt.C.c_triggerQueueRemove);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
      rt.fn.libCamp_gf_DisplayCampaignMessage(rt.fn.PlayerGroupAll(), 0, rt.fn.StringExternal("Param/Value/F2DA38B3"), 0);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_Defeat, true, false);
      return true;
    }
    function gt_DefeatRaynorDead_Init(): any {
      (gt_DefeatRaynorDead = rt.fn.TriggerCreate("gt_DefeatRaynorDead_Func"));
      rt.fn.TriggerEnable(gt_DefeatRaynorDead, false);
      rt.fn.TriggerAddEventUnitDied(gt_DefeatRaynorDead, null);
    }
    function* gt_Defeat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_p1_USER, rt.C.c_gameOverDefeat));
      return true;
    }
    function gt_Defeat_Init(): any {
      (gt_Defeat = rt.fn.TriggerCreate("gt_Defeat_Func"));
    }
    function* gt_VictoryCheat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_gameOver = true);
      (yield* rt.gen.libCamp_gf_RunMissionVictorySequence(gt_Victory));
      return true;
    }
    function gt_VictoryCheat_Init(): any {
      (gt_VictoryCheat = rt.fn.TriggerCreate("gt_VictoryCheat_Func"));
      rt.fn.TriggerAddEventPlayerLeft(gt_VictoryCheat, rt.C.c_playerAny, rt.C.c_gameResultVictory);
    }
    function* gt_DefeatCheat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_gameOver = true);
      rt.fn.TriggerExecute(gt_Defeat, true, false);
      return true;
    }
    function gt_DefeatCheat_Init(): any {
      (gt_DefeatCheat = rt.fn.TriggerCreate("gt_DefeatCheat_Func"));
      rt.fn.TriggerAddEventPlayerLeft(gt_DefeatCheat, rt.C.c_playerAny, rt.C.c_gameResultDefeat);
    }
    function* gt_ObjectiveDestroyLogisticalHQCreateQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/803351AA"), rt.fn.StringExternal("Param/Value/35F6BD78"), rt.C.c_objectiveStateActive, true);
      (gv_objectiveDestroyLogisticalHQ = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(1, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/00F2558F"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(rt.fn.UnitFromId(158)), rt.fn.ColorWithAlpha(0.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      (gv_objectiveMainPing = rt.fn.PingLastCreated());
      rt.fn.PingSetTooltip(gv_objectiveMainPing, rt.fn.StringExternal("Param/Value/0496DEDF"));
      (gv_actorObjectiveMain = rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(158), "BriefingUnitSelectLargeRed", "Center"));
      rt.fn.VisRevealArea(gv_p1_USER, rt.fn.RegionFromId(36), 3.0, false);
      rt.fn.UIAlertPoint("Trigger", gv_p1_USER, rt.fn.StringExternal("Param/Value/C24BF20E"), null, rt.fn.UnitGetPosition(rt.fn.UnitFromId(158)));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ObjectiveDestroyLogisticalHQCreateQ_Init(): any {
      (gt_ObjectiveDestroyLogisticalHQCreateQ = rt.fn.TriggerCreate("gt_ObjectiveDestroyLogisticalHQCreateQ_Func"));
    }
    function* gt_ObjectiveDestroyLogisticalHQComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveDestroyLogisticalHQCreateQ, true, false);
      rt.fn.PingDestroy(gv_objectiveMainPing);
      rt.fn.libNtve_gf_KillModel(gv_actorObjectiveMain);
      rt.fn.ObjectiveSetState(gv_objectiveDestroyLogisticalHQ, rt.C.c_objectiveStateCompleted);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      return true;
    }
    function gt_ObjectiveDestroyLogisticalHQComplete_Init(): any {
      (gt_ObjectiveDestroyLogisticalHQComplete = rt.fn.TriggerCreate("gt_ObjectiveDestroyLogisticalHQComplete_Func"));
    }
    function* gt_ObjectiveRaynorMustSurviveCreateQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/36E48EA7"), rt.fn.StringExternal("Param/Value/410310C4"), rt.C.c_objectiveStateActive, true);
      (gv_objectiveRaynorMustLIVE = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(2, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/42D182FA"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ObjectiveRaynorMustSurviveCreateQ_Init(): any {
      (gt_ObjectiveRaynorMustSurviveCreateQ = rt.fn.TriggerCreate("gt_ObjectiveRaynorMustSurviveCreateQ_Func"));
    }
    function* gt_ObjectiveRaynorSurviveComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveRaynorMustSurviveCreateQ, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveRaynorMustLIVE, rt.C.c_objectiveStateCompleted);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      return true;
    }
    function gt_ObjectiveRaynorSurviveComplete_Init(): any {
      (gt_ObjectiveRaynorSurviveComplete = rt.fn.TriggerCreate("gt_ObjectiveRaynorSurviveComplete_Func"));
    }
    function* gt_ObjectiveDestroyDominionHoloboardsCreate_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/67FC761F"), rt.fn.StringExternal("Param/Value/9E29DE5C"), rt.C.c_objectiveStateActive, false);
      (gv_objectiveDestroyDominionHoloboards = rt.fn.ObjectiveLastCreated());
      rt.fn.ObjectiveSetName(gv_objectiveDestroyDominionHoloboards, (((((rt.fn.StringExternal("Param/Value/ECF1145A") + rt.fn.IntToText(gv_objectiveTaskDestroyDominionHoloboardsProgress)) + rt.fn.StringExternal("Param/Value/011154B4")) + rt.fn.IntToText(gv_objectiveTaskDestroyDominionHoloboardsTotal)) + rt.fn.StringExternal("Param/Value/05E1A1EB"))));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeGame));
      return true;
    }
    function gt_ObjectiveDestroyDominionHoloboardsCreate_Init(): any {
      (gt_ObjectiveDestroyDominionHoloboardsCreate = rt.fn.TriggerCreate("gt_ObjectiveDestroyDominionHoloboardsCreate_Func"));
    }
    function* gt_ObjectiveDestroyDominionHoloboardsComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveDestroyDominionHoloboardsCreate, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveDestroyDominionHoloboards, rt.C.c_objectiveStateCompleted);
      return true;
    }
    function gt_ObjectiveDestroyDominionHoloboardsComplete_Init(): any {
      (gt_ObjectiveDestroyDominionHoloboardsComplete = rt.fn.TriggerCreate("gt_ObjectiveDestroyDominionHoloboardsComplete_Func"));
    }
    function* gt_ObjectiveDestroyDominionHoloboardsUpdate_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "MengskHologramBillboard"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_ObjectiveDestroyDominionHoloboardsCreate, true, false);
      (gv_objectiveTaskDestroyDominionHoloboardsProgress += 1);
      rt.fn.ObjectiveSetName(gv_objectiveDestroyDominionHoloboards, (((((rt.fn.StringExternal("Param/Value/BE465878") + rt.fn.IntToText(gv_objectiveTaskDestroyDominionHoloboardsProgress)) + rt.fn.StringExternal("Param/Value/914BC647")) + rt.fn.IntToText(gv_objectiveTaskDestroyDominionHoloboardsTotal)) + rt.fn.StringExternal("Param/Value/13F1BF87"))));
      if ((rt.eq(gv_objectiveTaskDestroyDominionHoloboardsProgress, gv_objectiveTaskDestroyDominionHoloboardsTotal))) {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
        rt.fn.TriggerExecute(gt_ObjectiveDestroyDominionHoloboardsComplete, true, false);
      } else {
      }
      return true;
    }
    function gt_ObjectiveDestroyDominionHoloboardsUpdate_Init(): any {
      (gt_ObjectiveDestroyDominionHoloboardsUpdate = rt.fn.TriggerCreate("gt_ObjectiveDestroyDominionHoloboardsUpdate_Func"));
      rt.fn.TriggerAddEventUnitDamaged(gt_ObjectiveDestroyDominionHoloboardsUpdate, null, rt.C.c_unitDamageTypeAny, rt.C.c_unitDamageFatal, null);
    }
    function* gt_BriefingQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerStop(gt_StartGame);
      rt.fn.TriggerStop(gt_ObjectiveDestroyLogisticalHQCreateQ);
      rt.fn.TriggerStop(gt_IntroQ);
      rt.fn.TriggerQueueClear(rt.C.c_triggerQueueRemove);
      rt.fn.TriggerStop(gt_IntroCinematic);
      (yield* rt.gen.TriggerQueueEnter());
      (gv_inCinematic = true);
      (gv_gameOver = true);
      rt.fn.UnitPauseAll(true);
      rt.fn.AITimePause(true);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_31 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_31 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_32 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_32 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("CivilianFemale", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_33 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_33 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Civilian", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_34 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_34 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 0.0);
      rt.fn.CinematicFade(true, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      (yield* rt.TriggerExecuteWait(gt_BriefingScene00, true, true));
      (yield* rt.TriggerExecuteWait(gt_BriefingScene01, true, true));
      (yield* rt.TriggerExecuteWait(gt_BriefingScene02, true, true));
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_BriefingQ_Init(): any {
      (gt_BriefingQ = rt.fn.TriggerCreate("gt_BriefingQ_Func"));
    }
    function* gt_BriefingScene00_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitFromId(158), true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2263));
      (gv_introMar01 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2264));
      (gv_introMar02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2265));
      (gv_introMar03 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2266));
      (gv_introMar04 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingAssault", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2088));
      (gv_introVik01 = rt.fn.UnitLastCreated());
      rt.fn.UnitCreate(1, "TransportTruck", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2676), 45.0);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(2679)), rt.C.c_orderQueueReplace);
      rt.fn.UnitCreate(1, "TransportTruck", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2678), 45.0);
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(2680)), rt.C.c_orderQueueReplace);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(63), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(750), ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00006", (-1))) + 3.0)), (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor01_00");
      rt.fn.TriggerExecute(gt_BriefingScene00Viking, true, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingRaynor00006", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00006", (-1))), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingAdjutant00010", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(206), rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00010", (-1))), (-1), 10, true);
      (yield* rt.gen.Wait(((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00010", (-1))) - 3.0)), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingAdjutant00011", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(((1.0 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00011", (-1))))), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingRaynor00012", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(((1.0 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00012", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00006", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00010", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00011", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00012", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene00_Init(): any {
      (gt_BriefingScene00 = rt.fn.TriggerCreate("gt_BriefingScene00_Func"));
    }
    function* gt_BriefingScene00Viking_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(gv_introVik01, rt.fn.Order(rt.fn.AbilityCommand("FighterMode", 0)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(2.5, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(gv_introVik01, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(2091)), rt.C.c_orderQueueAddToEnd);
      return true;
    }
    function gt_BriefingScene00Viking_Init(): any {
      (gt_BriefingScene00Viking = rt.fn.TriggerCreate("gt_BriefingScene00Viking_Func"));
    }
    function* gt_BriefingScene01_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(1093));
      (gv_introCiv01 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(1230));
      (gv_introCiv02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(1233));
      (gv_introCiv03 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(1721));
      (gv_introCiv04 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(2254));
      (gv_introCiv05 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(2268));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(2269));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(2270));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingAssault", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(897));
      (gv_introVik02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(2256));
      (gv_introMar01 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(70));
      (gv_introMar02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(894));
      (gv_introMar03 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(895));
      (gv_introMar04 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "VikingAssault", 0, gv_p4_ACTORS_BLUE, rt.fn.PointFromId(613));
      (gv_introVik03 = rt.fn.UnitLastCreated());
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p4_ACTORS_BLUE, rt.fn.RegionFromId(22), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_35 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_35 > 50000) break;
        rt.fn.UnitSetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropMovementSpeed, 1.5);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p4_ACTORS_BLUE, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_36 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_36 > 50000) break;
        rt.fn.UnitSetTeamColorIndex(rt.fn.UnitGroupLoopCurrent(), 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitIssueOrder(gv_introVik02, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(614)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_introVik02, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(923)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_introMar01, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), gv_introVik02), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_introMar02, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), gv_introVik02), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_introMar03, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), gv_introVik02), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_introMar04, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), gv_introVik02), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_introVik03, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), gv_introVik02), rt.C.c_orderQueueReplace);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(831), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(1013), rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00013", (-1))), (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor01_01");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingAdjutant00013", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(gv_introCiv01, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), gv_introCiv02), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(gv_introCiv03, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), gv_introCiv04), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_introCiv03), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(gv_introCiv04, rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), gv_introCiv03), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00013", (-1))) - 5.0)), rt.C.c_timeGame));
      (yield* rt.gen.Wait(((0.5 * ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingAdjutant00013", (-1))) + 0.0)))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene01_Init(): any {
      (gt_BriefingScene01 = rt.fn.TriggerCreate("gt_BriefingScene01_Func"));
    }
    function* gt_BriefingScene02_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_crosshairUnit: any = null;
      (lv_crosshairUnit = null);
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitCreate(1, "Raven", 0, gv_p2_DOMINION_RED, rt.fn.PointFromId(2439), 225.0);
      (lv_crosshairUnit = rt.fn.UnitLastCreated());
      rt.fn.UnitSetState(lv_crosshairUnit, rt.C.c_unitStateHidden, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(2273), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(235), 6.0, (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor01_02");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingRaynor00014", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(((0.2 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00014", (-1))))), rt.C.c_timeReal));
      (gv_introActorBase01 = rt.fn.libNtve_gf_AttachModelToUnit(lv_crosshairUnit, "BriefingUnitSelectLargeRed", "Head"));
      (yield* rt.gen.Wait(((0.8 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00014", (-1))))), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor01BriefingRaynor00015", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(((1.0 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00015", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00014", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor01BriefingRaynor00015", (-1))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene02_Init(): any {
      (gt_BriefingScene02 = rt.fn.TriggerCreate("gt_BriefingScene02_Func"));
    }
    function* gt_IntroQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.TriggerExecuteWait(gt_IntroSetup, true, true));
      (yield* rt.TriggerExecuteWait(gt_IntroCinematic, true, true));
      (yield* rt.TriggerExecuteWait(gt_IntroCinematicEnd, true, true));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_IntroQ_Init(): any {
      (gt_IntroQ = rt.fn.TriggerCreate("gt_IntroQ_Func"));
    }
    function* gt_IntroSetup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (gv_inCinematic = true);
      rt.fn.CinematicFade(false, 0.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.UnitPauseAll(true);
      (gv_introCinHiddenUnitGroup = rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, 0), 0));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_37 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_37 > 50000) break;
        rt.fn.UnitGroupAdd(gv_introCinHiddenUnitGroup, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitLastCreatedGroup());
      let __guard_38 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_38 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_IntroSetup_Init(): any {
      (gt_IntroSetup = rt.fn.TriggerCreate("gt_IntroSetup_Func"));
    }
    function* gt_IntroCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.GameSetBackground(rt.C.c_backgroundFixed, "MarSaraSkyBox", 100.0);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(1660), 0.0, (-1), 10, true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "SpecialOpsDropship", 0, gv_p1_USER, rt.fn.PointFromId(379));
      (gv_introDropship = rt.fn.UnitLastCreated());
      rt.fn.UnitSetState(rt.fn.UnitLastCreated(), rt.C.c_unitStateTargetable, false);
      rt.fn.libNtve_gf_MakeUnitUncommandable(rt.fn.UnitLastCreated(), true);
      rt.fn.UnitCargoCreate(gv_introDropship, "Raynor01", 1);
      (gv_raynor = rt.fn.UnitCargoLastCreated());
      rt.fn.UnitGroupAdd(gv_introUnitCargoStart, rt.fn.UnitCargoLastCreated());
      rt.fn.UnitCargoCreate(gv_introDropship, "Marine", 5);
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitCargoLastCreatedGroup(), gv_introUnitCargoStart);
      if ((rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 1)), true))) {
        rt.fn.UnitGroupLoopBegin(gv_introUnitCargoStart);
        let __guard_39 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_39 > 50000) break;
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringExternal("Param/Value/CBC51A87"), rt.fn.StringExternal("Param/Value/CA8F65F6"), rt.fn.StringExternal("Param/Value/1022CCF4"));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
      } else {
      }
      rt.fn.UnitSetInfoText(gv_raynor, rt.fn.StringExternal("Param/Value/2AAFCC43"), rt.fn.StringExternal("Param/Value/21D320AE"), rt.fn.StringExternal("Param/Value/10C374F1"));
      rt.fn.UnitSetState(gv_raynor, rt.C.c_unitStateTooltipable, true);
      rt.fn.UnitIssueOrder(gv_introDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1037)), rt.C.c_orderQueueReplace);
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_introCinematicCompleted = false);
      rt.fn.CinematicFade(true, 2.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(976), 8.0, (-1), 10, true);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00028", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.UnitIssueOrder(gv_introDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("SpecOpsDropshipTransport", 2), rt.fn.PointFromId(1037)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_introDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1038)), rt.C.c_orderQueueAddToEnd);
      let __guard_40 = 0;
      while ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_introDropship), rt.C.c_unitCountAlive), 0))))) {
        if (++__guard_40 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (gv_introCinematicCompleted = true);
      return true;
    }
    function gt_IntroCinematic_Init(): any {
      (gt_IntroCinematic = rt.fn.TriggerCreate("gt_IntroCinematic_Func"));
    }
    function* gt_IntroCinematicEnd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(gv_introCinematicCompleted, true))) {
        (yield* rt.TriggerExecuteWait(gt_IntroCleanupNoEscape, true, true));
      } else {
        (lv_fadeDuration = 0.5);
        rt.fn.CinematicFade(false, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
        (yield* rt.TriggerExecuteWait(gt_IntroCleanupEscape, true, true));
      }
      return true;
    }
    function gt_IntroCinematicEnd_Init(): any {
      (gt_IntroCinematicEnd = rt.fn.TriggerCreate("gt_IntroCinematicEnd_Func"));
    }
    function* gt_IntroCleanupNoEscape_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(gv_introActorGroup);
      let __guard_41 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_41 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(gv_introCinHiddenUnitGroup);
      let __guard_42 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_42 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), true);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitPauseAll(false);
      rt.fn.GameTimeOfDayPause(false);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoDefault(), 0.0, (-1), 10, false);
      rt.fn.VisExploreArea(gv_p1_USER, rt.fn.RegionEntireMap(), false, false);
      rt.fn.VisExploreArea(gv_p1_USER, rt.fn.RegionFromId(32), true, false);
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), rt.C.c_transitionDurationDefault);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      (gv_inCinematic = false);
      rt.fn.TriggerExecute(gt_StartGame, true, false);
      rt.fn.TriggerEnable(gt_DefeatUnitsDead, true);
      rt.fn.TriggerEnable(gt_DefeatRaynorDead, true);
      return true;
    }
    function gt_IntroCleanupNoEscape_Init(): any {
      (gt_IntroCleanupNoEscape = rt.fn.TriggerCreate("gt_IntroCleanupNoEscape_Func"));
    }
    function* gt_IntroCleanupEscape_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupAdd(gv_introActorGroup, gv_introDropship);
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(gv_introUnitCargoStart, gv_introActorGroup);
      rt.fn.UnitGroupLoopBegin(gv_introActorGroup);
      let __guard_43 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_43 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p4_ACTORS_BLUE, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_44 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_44 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(gv_introCinHiddenUnitGroup);
      let __guard_45 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_45 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), true);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitPauseAll(false);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Raynor01", 0, gv_p1_USER, rt.fn.PointFromId(505));
      (gv_raynor = rt.fn.UnitLastCreated());
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(415));
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(581));
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(737));
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(885));
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_p1_USER, rt.fn.PointFromId(1020));
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.UnitLastCreated());
      if ((rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 1)), true))) {
        rt.fn.UnitGroupLoopBegin(gv_raynorsMarines);
        let __guard_46 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_46 > 50000) break;
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringExternal("Param/Value/C51D7FB8"), rt.fn.StringExternal("Param/Value/CD9D0B8C"), rt.fn.StringExternal("Param/Value/3F224B8F"));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        rt.fn.UnitSetInfoText(gv_raynor, rt.fn.StringExternal("Param/Value/5AAA9761"), rt.fn.StringExternal("Param/Value/4F85B255"), rt.fn.StringExternal("Param/Value/9A2B800E"));
        rt.fn.UnitSetState(gv_raynor, rt.C.c_unitStateTooltipable, true);
      } else {
      }
      rt.fn.GameTimeOfDayPause(false);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoDefault(), 0.0, (-1), 10, false);
      rt.fn.VisExploreArea(gv_p1_USER, rt.fn.RegionEntireMap(), false, false);
      rt.fn.VisExploreArea(gv_p1_USER, rt.fn.RegionFromId(32), true, false);
      if ((rt.eq(gv_introCinematicCompleted, true))) {
        (lv_fadeDuration = 1.5);
      } else {
        (lv_fadeDuration = 1.0);
      }
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), lv_fadeDuration);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      rt.fn.libNtve_gf_SwooshCamera(gv_p1_USER, (((rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance)) + 8.0)), rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance), rt.fn.CameraInfoGetTarget(rt.fn.CameraInfoFromId(976)), lv_fadeDuration);
      rt.fn.CinematicFade(true, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      (gv_inCinematic = false);
      rt.fn.TriggerExecute(gt_StartGame, true, false);
      rt.fn.TriggerEnable(gt_DefeatUnitsDead, true);
      rt.fn.TriggerEnable(gt_DefeatRaynorDead, true);
      return true;
    }
    function gt_IntroCleanupEscape_Init(): any {
      (gt_IntroCleanupEscape = rt.fn.TriggerCreate("gt_IntroCleanupEscape_Func"));
    }
    function* gt_IntroCargoUnload_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto4DB55145_val: any = 0;
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGroupHasUnit(gv_introUnitCargoStart, rt.fn.EventUnitCargo()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_introUnitCargoStartDrop += 1);
      rt.fn.UnitSetOwner(rt.fn.EventUnitCargo(), gv_p1_USER, true);
      rt.fn.UnitGroupAdd(gv_raynorsMarines, rt.fn.EventUnitCargo());
      (yield* rt.gen.Wait(0.2, rt.C.c_timeGame));
      (auto4DB55145_val = gv_introUnitCargoStartDrop);
      if (rt.eq(auto4DB55145_val, 1)) {
        rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(505)), rt.C.c_orderQueueReplace);
      } else {
        if (rt.eq(auto4DB55145_val, 2)) {
          rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(415)), rt.C.c_orderQueueReplace);
        } else {
          if (rt.eq(auto4DB55145_val, 3)) {
            rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(581)), rt.C.c_orderQueueReplace);
          } else {
            if (rt.eq(auto4DB55145_val, 4)) {
              rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(737)), rt.C.c_orderQueueReplace);
            } else {
              if (rt.eq(auto4DB55145_val, 5)) {
                rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(885)), rt.C.c_orderQueueReplace);
              } else {
                if (rt.eq(auto4DB55145_val, 6)) {
                  rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1020)), rt.C.c_orderQueueReplace);
                } else {
                }
              }
            }
          }
        }
      }
      return true;
    }
    function gt_IntroCargoUnload_Init(): any {
      (gt_IntroCargoUnload = rt.fn.TriggerCreate("gt_IntroCargoUnload_Func"));
      rt.fn.TriggerAddEventUnitCargo(gt_IntroCargoUnload, null, false);
    }
    function* gt_IntroDropshipcleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.EventUnit(), gv_introDropship))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_IntroDropshipcleanup_Init(): any {
      (gt_IntroDropshipcleanup = rt.fn.TriggerCreate("gt_IntroDropshipcleanup_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_IntroDropshipcleanup, null, rt.fn.RegionFromId(51), true);
    }
    function* gt_MidBillboardQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.TriggerExecuteWait(gt_MidBillboardSetup, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidBillboardCinematic, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidBillboardCinematicEnd, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidBillboardCleanup, true, true));
      (yield* rt.TriggerExecuteWait(gt_ObjectiveDestroyDominionHoloboardsCreate, true, true));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_MidBillboardQ_Init(): any {
      (gt_MidBillboardQ = rt.fn.TriggerCreate("gt_MidBillboardQ_Func"));
    }
    function* gt_MidBillboardSetup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (gv_inCinematic = true);
      rt.fn.CinematicFade(false, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 1.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.libNtve_gf_StoreUnitSelection(gv_p1_USER, 0);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(13), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_47 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_47 > 50000) break;
        rt.fn.libNtve_gf_MakeUnitFacePoint(rt.fn.UnitGroupLoopCurrent(), rt.fn.UnitGetPosition(gv_holoboards[1]), 0.0);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitPauseAll(true);
      (gv_midHiddenUnitGroup = rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, 0), 0));
      rt.fn.UnitGroupLoopBegin(gv_midHiddenUnitGroup);
      let __guard_48 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_48 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_ShowHideUnit(gv_holoboards[1], true);
      return true;
    }
    function gt_MidBillboardSetup_Init(): any {
      (gt_MidBillboardSetup = rt.fn.TriggerCreate("gt_MidBillboardSetup_Func"));
    }
    function* gt_MidBillboardCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(2322), 0.0, (-1), 10, true);
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_midCinematicCompleted = false);
      rt.fn.CinematicFade(true, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(2323), 16.0, (-1), 10, true);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Arcturus00013", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      (gv_holoboardTransmission01 = rt.fn.TransmissionLastSent());
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_holoboards[1]), rt.C.c_animNameDefault);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Adjutant00023", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      (gv_midCinematicCompleted = true);
      return true;
    }
    function gt_MidBillboardCinematic_Init(): any {
      (gt_MidBillboardCinematic = rt.fn.TriggerCreate("gt_MidBillboardCinematic_Func"));
    }
    function* gt_MidBillboardCinematicEnd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(gv_midCinematicCompleted, true))) {
        (lv_fadeDuration = 2.0);
      } else {
        (lv_fadeDuration = 0.5);
      }
      rt.fn.TransmissionClearAll();
      rt.fn.CinematicFade(false, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      return true;
    }
    function gt_MidBillboardCinematicEnd_Init(): any {
      (gt_MidBillboardCinematicEnd = rt.fn.TriggerCreate("gt_MidBillboardCinematicEnd_Func"));
    }
    function* gt_MidBillboardCleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(gv_midHiddenUnitGroup);
      let __guard_49 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_49 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), true);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitPauseAll(false);
      rt.fn.GameTimeOfDayPause(false);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, true);
      rt.fn.libNtve_gf_RestoreUnitSelection(gv_p1_USER);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(160), 0.0, (-1), 10, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoDefault(), 0.0, (-1), 10, false);
      rt.fn.UnitSetState(rt.fn.UnitFromId(1726), rt.C.c_unitStateTargetable, true);
      rt.fn.TriggerEnable(gt_PlayHoloboard01Q, true);
      if ((rt.eq(gv_holoReticules[1], null))) {
        rt.fn.libNtve_gf_AttachModelToUnit(gv_holoboards[1], "BriefingUnitSelectRed", "Center");
        (gv_holoReticules[1] = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.UnitGetPosition(gv_holoboards[1]), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      rt.fn.PingSetScale(rt.fn.PingLastCreated(), 0.75);
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/B463A129"));
      (gv_holoPing[1] = rt.fn.PingLastCreated());
      if ((rt.eq(gv_midCinematicCompleted, true))) {
        (lv_fadeDuration = 1.5);
      } else {
        (lv_fadeDuration = 1.0);
      }
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), lv_fadeDuration);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      rt.fn.CinematicFade(true, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      (gv_inCinematic = false);
      return true;
    }
    function gt_MidBillboardCleanup_Init(): any {
      (gt_MidBillboardCleanup = rt.fn.TriggerCreate("gt_MidBillboardCleanup_Func"));
    }
    function* gt_MidEscapeQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TransmissionClear(gv_holoboardTransmission01);
      rt.fn.TransmissionClear(gv_holoboardTransmission02);
      rt.fn.TransmissionClear(gv_holoboardTransmission03);
      rt.fn.TransmissionClear(gv_holoboardTransmission04);
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.TriggerExecuteWait(gt_MidEscapeSetup, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidEscapeCinematic, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidEscapeCinematicEnd, true, true));
      (yield* rt.TriggerExecuteWait(gt_MidEscapeCleanup, true, true));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_MidEscapeQ_Init(): any {
      (gt_MidEscapeQ = rt.fn.TriggerCreate("gt_MidEscapeQ_Func"));
    }
    function* gt_MidEscapeSetup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (gv_inCinematic = true);
      rt.fn.CinematicFade(false, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 1.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.CameraSave(gv_p1_USER);
      rt.fn.libNtve_gf_StoreUnitSelection(gv_p1_USER, 0);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.UnitPauseAll(true);
      rt.fn.PlayerSetState(gv_p3_RIKSVILLE_YELLOW, rt.C.c_playerStateFidgetingEnabled, false);
      (gv_midHiddenUnitGroup = rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, 0), 0));
      rt.fn.UnitGroupLoopBegin(gv_midHiddenUnitGroup);
      let __guard_50 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_50 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_51 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_51 > 50000) break;
        rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_52 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_52 > 50000) break;
        rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_MidEscapeSetup_Init(): any {
      (gt_MidEscapeSetup = rt.fn.TriggerCreate("gt_MidEscapeSetup_Func"));
    }
    function* gt_MidEscapeCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_cIVVIES: any = null;
      let lv_rUNNER: any = null;
      (lv_cIVVIES = rt.fn.UnitGroupEmpty());
      (lv_rUNNER = null);
      if ((!runActions)) {
        return true;
      }
      (lv_rUNNER = rt.fn.UnitFromId(909));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitGroup("Civilian", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), lv_cIVVIES);
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitGroup("CivilianFemale", gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionFromId(28), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), lv_cIVVIES);
      rt.fn.libNtve_gf_MakeUnitFacePoint(lv_rUNNER, rt.fn.UnitGetPosition(rt.fn.UnitFromId(331)), 0.0);
      rt.fn.UnitIssueOrder(lv_rUNNER, rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupRemove(lv_cIVVIES, lv_rUNNER);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(1684), 0.0, (-1), 10, true);
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_midCinematicCompleted = false);
      rt.fn.SoundPlayAtPoint(rt.fn.SoundLink("Emitter_CrowdSmallDiscussion", (-1)), rt.fn.PlayerGroupAll(), rt.fn.Point(41.0, 83.0), 0.0, 100.0, 0.0);
      (gv_crowdSoundEmitter = rt.fn.SoundLastPlayed());
      rt.fn.CinematicFade(true, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(1703), 15.0, (-1), 10, true);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00043", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor01MusicEventB", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.libNtve_gf_AttachActorToUnit(rt.fn.UnitFromId(1617), "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01DominionMarine100020", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_AttachActorToUnit(lv_rUNNER, "TalkIcon", "Origin");
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_rUNNER), rt.C.c_animNameDefault, "Talk 02", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01Civilian600026", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_rUNNER), rt.C.c_animNameDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_rUNNER), rt.C.c_animNameDefault, "Custom Ready End", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(5.5, rt.C.c_timeGame));
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(564), 4.0, (-1), 10, true);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01DominionMarine900046", 0), rt.C.c_transmissionDurationAdd, 0.0, false));
      (yield* rt.gen.Wait(2.5, rt.C.c_timeReal));
      rt.fn.SoundStop(gv_crowdSoundEmitter, true);
      rt.fn.SoundPlayAtPoint(rt.fn.SoundLink("Emitter_CrowdGasp", (-1)), rt.fn.PlayerGroupAll(), rt.fn.Point(41.0, 83.0), 0.0, 100.0, 0.0);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1615)), rt.C.c_animNameDefault, "Attack", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Marine_AttackLaunch", 6), rt.fn.PlayerGroupAll(), rt.fn.UnitFromId(1615), 10.0, 100.0, 0.0);
      rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(1615), "MarineAttackLaunch", "Weapon");
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1464)), rt.C.c_animNameDefault, "Attack", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Marine_AttackLaunch", 6), rt.fn.PlayerGroupAll(), rt.fn.UnitFromId(1464), 10.0, 100.0, 0.0);
      rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(1464), "MarineAttackLaunch", "Weapon");
      rt.fn.UnitGroupLoopBegin(lv_cIVVIES);
      let __guard_53 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_53 > 50000) break;
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Fidget Inferior Start", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Fidget Inferior", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00062", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      return true;
    }
    function gt_MidEscapeCinematic_Init(): any {
      (gt_MidEscapeCinematic = rt.fn.TriggerCreate("gt_MidEscapeCinematic_Func"));
    }
    function* gt_MidEscapeCinematicEnd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.TransmissionClearAll();
      if ((rt.eq(gv_midCinematicCompleted, true))) {
        (lv_fadeDuration = 2.0);
      } else {
        (lv_fadeDuration = 0.5);
      }
      rt.fn.CinematicFade(false, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      return true;
    }
    function gt_MidEscapeCinematicEnd_Init(): any {
      (gt_MidEscapeCinematicEnd = rt.fn.TriggerCreate("gt_MidEscapeCinematicEnd_Func"));
    }
    function* gt_MidEscapeCleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.UnitFromId(909));
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1613), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 4), rt.fn.UnitFromId(728)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupLoopBegin(gv_midHiddenUnitGroup);
      let __guard_54 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_54 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), true);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitPauseAll(false);
      rt.fn.GameTimeOfDayPause(false);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, true);
      rt.fn.libNtve_gf_RestoreUnitSelection(gv_p1_USER);
      rt.fn.CameraRestore(gv_p1_USER, 0.0, (-1), 10);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(728)), rt.C.c_animNameDefault, "Fidget Inferior", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(216)), rt.C.c_animNameDefault, "Fidget Inferior Start", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(216)), rt.C.c_animNameDefault, "Fidget Inferior", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1074)), rt.C.c_animNameDefault, "Fidget Equal", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(925)), rt.C.c_animNameDefault, "Fidget Inferior Start", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(925)), rt.C.c_animNameDefault, "Fidget Inferior", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(912)), rt.C.c_animNameDefault, "Fidget Equal", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      if ((rt.eq(gv_midCinematicCompleted, true))) {
        (lv_fadeDuration = 1.5);
      } else {
        (lv_fadeDuration = 1.0);
      }
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), lv_fadeDuration);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      rt.fn.CinematicFade(true, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      (gv_inCinematic = false);
      return true;
    }
    function gt_MidEscapeCleanup_Init(): any {
      (gt_MidEscapeCleanup = rt.fn.TriggerCreate("gt_MidEscapeCleanup_Func"));
    }
    function* gt_VictoryQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      (yield* rt.TriggerExecuteWait(gt_VictorySetup, true, true));
      (yield* rt.TriggerExecuteWait(gt_VictoryCinematic, true, true));
      (yield* rt.TriggerExecuteWait(gt_VictoryCinematicEnd, true, true));
      (yield* rt.TriggerExecuteWait(gt_VictoryCleanup, true, true));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_VictoryQ_Init(): any {
      (gt_VictoryQ = rt.fn.TriggerCreate("gt_VictoryQ_Func"));
    }
    function* gt_VictorySetup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_lv_UnitGroup: any = null;
      (lv_lv_UnitGroup = rt.fn.UnitGroupEmpty());
      if ((!runActions)) {
        return true;
      }
      (gv_inCinematic = true);
      rt.fn.CinematicFade(false, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 1.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UnitClearSelection(gv_p1_USER);
      rt.fn.PlayerSetState(gv_p1_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.UnitPauseAll(true);
      rt.fn.UnitKill(rt.fn.UnitFromId(158));
      rt.fn.PingDestroy(gv_objectiveMainPing);
      rt.fn.libNtve_gf_KillModel(gv_actorObjectiveMain);
      (lv_lv_UnitGroup = rt.fn.UnitGroup(null, gv_p1_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, 0), 0));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(lv_lv_UnitGroup, gv_victoryHiddenUnitGroup);
      (lv_lv_UnitGroup = rt.fn.UnitGroup(null, gv_p2_DOMINION_RED, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, 0), 0));
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(lv_lv_UnitGroup, gv_victoryHiddenUnitGroup);
      rt.fn.UnitGroupLoopBegin(gv_victoryHiddenUnitGroup);
      let __guard_55 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_55 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_ShowHideUnit(gv_raynor, true);
      rt.fn.libNtve_gf_PauseUnit(gv_raynor, false);
      return true;
    }
    function gt_VictorySetup_Init(): any {
      (gt_VictorySetup = rt.fn.TriggerCreate("gt_VictorySetup_Func"));
    }
    function* gt_VictoryCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto8C1614BF_n: any = 0;
      let auto8C1614BF_i: any = 0;
      let autoEE15E776_n: any = 0;
      let autoEE15E776_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.GameSetBackground(rt.C.c_backgroundFixed, "BraxisAlphaSkyBox", 100.0);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(576), 0.0, (-1), 10, true);
      rt.fn.UnitSetPosition(gv_raynor, rt.fn.PointFromId(2335), false);
      rt.fn.UnitSetFacing(gv_raynor, 225.0, 0.0);
      (auto8C1614BF_n = 8);
      (auto8C1614BF_i = 1);
      let __guard_56 = 0;
      while ((auto8C1614BF_i <= auto8C1614BF_n)) {
        if (++__guard_56 > 50000) break;
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Civilian", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(25)));
        rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
        (gv_riksvillePopulation += 1);
        (auto8C1614BF_i = (auto8C1614BF_i + 1));
      }
      (autoEE15E776_n = 7);
      (autoEE15E776_i = 1);
      let __guard_57 = 0;
      while ((autoEE15E776_i <= autoEE15E776_n)) {
        if (++__guard_57 > 50000) break;
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CivilianFemale", 0, gv_p3_RIKSVILLE_YELLOW, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(25)));
        rt.fn.UnitGroupAdd(gv_escapeCivilians, rt.fn.UnitLastCreated());
        (gv_riksvillePopulation += 1);
        (autoEE15E776_i = (autoEE15E776_i + 1));
      }
      rt.fn.CinematicFade(true, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("Emitter_CrowdSmallCheering", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor01MusicOutro", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.CameraApplyInfo(gv_p1_USER, rt.fn.CameraInfoFromId(138), 13.0, (-1), 10, true);
      rt.fn.TriggerExecute(gt_VictoryRandomCheer, true, false);
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_victoryCinematicCompleted = false);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor01CivilianFemale100053", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.UnitIssueOrder(gv_raynor, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(2721)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_AttachModelToUnit(gv_raynor, "TalkIcon", "Origin");
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(gv_raynor, rt.fn.SoundLink("TRaynor01Raynor00052", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libNtve_gf_KillModel(rt.fn.libNtve_gf_ActorLastCreated());
      (gv_victoryCinematicCompleted = true);
      return true;
    }
    function gt_VictoryCinematic_Init(): any {
      (gt_VictoryCinematic = rt.fn.TriggerCreate("gt_VictoryCinematic_Func"));
    }
    function* gt_VictoryCinematicEnd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      (lv_fadeDuration = 0.0);
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(gv_victoryCinematicCompleted, true))) {
        (lv_fadeDuration = 2.0);
      } else {
        (lv_fadeDuration = 0.5);
      }
      rt.fn.CinematicFade(false, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      (yield* rt.gen.Wait(lv_fadeDuration, rt.C.c_timeReal));
      return true;
    }
    function gt_VictoryCinematicEnd_Init(): any {
      (gt_VictoryCinematicEnd = rt.fn.TriggerCreate("gt_VictoryCinematicEnd_Func"));
    }
    function* gt_VictoryCleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitPauseAll(true);
      rt.fn.UnitGroupLoopBegin(gv_victoryHiddenUnitGroup);
      let __guard_58 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_58 > 50000) break;
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), true);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerExecute(gt_Victory, true, false);
      return true;
    }
    function gt_VictoryCleanup_Init(): any {
      (gt_VictoryCleanup = rt.fn.TriggerCreate("gt_VictoryCleanup_Func"));
    }
    function* gt_VictoryRandomCheer_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto1F2639CC_val: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(gv_escapeCivilians);
      let __guard_59 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_59 > 50000) break;
        rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupFilterPlayer(gv_escapeCivilians, gv_p3_RIKSVILLE_YELLOW, 0));
      let __guard_60 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_60 > 50000) break;
        if (((rt.fn.RandomInt(1, 4) <= 4))) {
          (auto1F2639CC_val = rt.fn.RandomInt(0, 2));
          if (rt.eq(auto1F2639CC_val, 0)) {
            rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
            rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory");
          } else {
            if (rt.eq(auto1F2639CC_val, 1)) {
              rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
              rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,01");
            } else {
              if (rt.eq(auto1F2639CC_val, 2)) {
                rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
                rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "AnimGroupApply Stand,Victory,Fidget");
              } else {
              }
            }
          }
        } else {
        }
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_VictoryRandomCheer_Init(): any {
      (gt_VictoryRandomCheer = rt.fn.TriggerCreate("gt_VictoryRandomCheer_Func"));
    }
    function InitTriggers(): any {
      gt_Initialization_Init();
      gt_Init01Technology_Init();
      gt_Init02Players_Init();
      gt_Init03Units_Init();
      gt_Init04Music_Init();
      gt_Init05Environment_Init();
      gt_Init06Difficulties_Init();
      gt_Init07Help_Init();
      gt_StartGame_Init();
      gt_UnitMovementCheck_Init();
      gt_TutorialReviewQ_Init();
      gt_OpeningLineQ_Init();
      gt_RunDogmeatRUN_Init();
      gt_Dogmeatgo_Init();
      gt_GohomeDogmeat_Init();
      gt_CrazyOldLadyLineQ_Init();
      gt_CrazyOldLadyMove_Init();
      gt_CrazyOldLadyDespawn_Init();
      gt_RoadblockView_Init();
      gt_RoadblockAggroQ_Init();
      gt_RoadblockTransmissionKill_Init();
      gt_RoadblockAttacked_Init();
      gt_RoadblockCarcass_Init();
      gt_FirstHoloboardencounter_Init();
      gt_RaynorsaysKillHoloboardsQ_Init();
      gt_WhereisEveryoneQ_Init();
      gt_MutteringJohnQ_Init();
      gt_MutteringJohnDespawn_Init();
      gt_ThisisuglyQ_Init();
      gt_GhostTownEntranceCarcass_Init();
      gt_GhostTownExitCarcass1_Init();
      gt_GhostTownExitCarcass2_Init();
      gt_GhostTownExitCarcass3_Init();
      gt_GhostTownExitCarcass4_Init();
      gt_RiksvilleAutoSave01_Init();
      gt_RiksvilleTownSquareViewQ_Init();
      gt_RiksvilleTownSquareDropPods_Init();
      gt_RiksvilleTownSquareClear_Init();
      gt_RiksvilleTownSquareClearDialogueQ_Init();
      gt_RiksvilleTownSquareVikingRemove_Init();
      gt_RiksvilleTownRevealCheck_Init();
      gt_SouthieMarineaggroStatue_Init();
      gt_SouthieMarineaggroProximity_Init();
      gt_SouthieMarineattackQ_Init();
      gt_SouthieTransmissionKill_Init();
      gt_ThisisbadQ_Init();
      gt_EscapeView_Init();
      gt_EscapeDamage_Init();
      gt_EscapeClearQ_Init();
      gt_EscapeRevealCheck_Init();
      gt_EscapeRandomCheer_Init();
      gt_CivilianSpawnCrowd_Init();
      gt_CivilianMarchQ_Init();
      gt_Flyawaybirdie_Init();
      gt_FlyawaybirdieptIItheBirdening_Init();
      gt_DominionCompoundViewQ_Init();
      gt_DominionCompoundVikingland_Init();
      gt_DominionCompoundClear_Init();
      gt_DominionCompoundMove_Init();
      gt_DominionCompoundCheer_Init();
      gt_DominionCompoundWarningLights_Init();
      gt_DominionCivilianCompound_Init();
      gt_DominionCompoundReticleKiller_Init();
      gt_CreateReticule2_Init();
      gt_CreateReticule3_Init();
      gt_CreateReticule4_Init();
      gt_CreateReticule5_Init();
      gt_CreateReticule6_Init();
      gt_HoloReticuleKiller_Init();
      gt_HoloPingKiller_Init();
      gt_PlayHoloboard01Q_Init();
      gt_PlayHoloboard02Q_Init();
      gt_PlayHoloboard03Q_Init();
      gt_PlayHoloboard04Q_Init();
      gt_PlayHoloboard05Q_Init();
      gt_PlayHoloboard06Q_Init();
      gt_HoloboardStopSounds_Init();
      gt_TipStoryModeQ_Init();
      gt_TipThisisnotaherogameQ_Init();
      gt_TipUnitNewUnitMarinesQ_Init();
      gt_TipTutorialVideosQ_Init();
      gt_StatHoloboardsDestroyed_Init();
      gt_StatDominionMarinesKilled_Init();
      gt_Achievement5RaynorKillsNormal_Init();
      gt_VictoryTowerDestroyed_Init();
      gt_Victory_Init();
      gt_DefeatUnitsDead_Init();
      gt_DefeatRaynorDead_Init();
      gt_Defeat_Init();
      gt_VictoryCheat_Init();
      gt_DefeatCheat_Init();
      gt_ObjectiveDestroyLogisticalHQCreateQ_Init();
      gt_ObjectiveDestroyLogisticalHQComplete_Init();
      gt_ObjectiveRaynorMustSurviveCreateQ_Init();
      gt_ObjectiveRaynorSurviveComplete_Init();
      gt_ObjectiveDestroyDominionHoloboardsCreate_Init();
      gt_ObjectiveDestroyDominionHoloboardsComplete_Init();
      gt_ObjectiveDestroyDominionHoloboardsUpdate_Init();
      gt_BriefingQ_Init();
      gt_BriefingScene00_Init();
      gt_BriefingScene00Viking_Init();
      gt_BriefingScene01_Init();
      gt_BriefingScene02_Init();
      gt_IntroQ_Init();
      gt_IntroSetup_Init();
      gt_IntroCinematic_Init();
      gt_IntroCinematicEnd_Init();
      gt_IntroCleanupNoEscape_Init();
      gt_IntroCleanupEscape_Init();
      gt_IntroCargoUnload_Init();
      gt_IntroDropshipcleanup_Init();
      gt_MidBillboardQ_Init();
      gt_MidBillboardSetup_Init();
      gt_MidBillboardCinematic_Init();
      gt_MidBillboardCinematicEnd_Init();
      gt_MidBillboardCleanup_Init();
      gt_MidEscapeQ_Init();
      gt_MidEscapeSetup_Init();
      gt_MidEscapeCinematic_Init();
      gt_MidEscapeCinematicEnd_Init();
      gt_MidEscapeCleanup_Init();
      gt_VictoryQ_Init();
      gt_VictorySetup_Init();
      gt_VictoryCinematic_Init();
      gt_VictoryCinematicEnd_Init();
      gt_VictoryCleanup_Init();
      gt_VictoryRandomCheer_Init();
    }
    function InitMap(): any {
      InitLibs();
      InitGlobals();
      InitTriggers();
    }

    const triggerHandlers: Record<string, (testConds: boolean, runActions: boolean) => Generator<any, any, any>> = {
      'gt_Achievement5RaynorKillsNormal_Func': gt_Achievement5RaynorKillsNormal_Func,
      'gt_BriefingQ_Func': gt_BriefingQ_Func,
      'gt_BriefingScene00Viking_Func': gt_BriefingScene00Viking_Func,
      'gt_BriefingScene00_Func': gt_BriefingScene00_Func,
      'gt_BriefingScene01_Func': gt_BriefingScene01_Func,
      'gt_BriefingScene02_Func': gt_BriefingScene02_Func,
      'gt_CivilianMarchQ_Func': gt_CivilianMarchQ_Func,
      'gt_CivilianSpawnCrowd_Func': gt_CivilianSpawnCrowd_Func,
      'gt_CrazyOldLadyDespawn_Func': gt_CrazyOldLadyDespawn_Func,
      'gt_CrazyOldLadyLineQ_Func': gt_CrazyOldLadyLineQ_Func,
      'gt_CrazyOldLadyMove_Func': gt_CrazyOldLadyMove_Func,
      'gt_CreateReticule2_Func': gt_CreateReticule2_Func,
      'gt_CreateReticule3_Func': gt_CreateReticule3_Func,
      'gt_CreateReticule4_Func': gt_CreateReticule4_Func,
      'gt_CreateReticule5_Func': gt_CreateReticule5_Func,
      'gt_CreateReticule6_Func': gt_CreateReticule6_Func,
      'gt_DefeatCheat_Func': gt_DefeatCheat_Func,
      'gt_DefeatRaynorDead_Func': gt_DefeatRaynorDead_Func,
      'gt_DefeatUnitsDead_Func': gt_DefeatUnitsDead_Func,
      'gt_Defeat_Func': gt_Defeat_Func,
      'gt_Dogmeatgo_Func': gt_Dogmeatgo_Func,
      'gt_DominionCivilianCompound_Func': gt_DominionCivilianCompound_Func,
      'gt_DominionCompoundCheer_Func': gt_DominionCompoundCheer_Func,
      'gt_DominionCompoundClear_Func': gt_DominionCompoundClear_Func,
      'gt_DominionCompoundMove_Func': gt_DominionCompoundMove_Func,
      'gt_DominionCompoundReticleKiller_Func': gt_DominionCompoundReticleKiller_Func,
      'gt_DominionCompoundViewQ_Func': gt_DominionCompoundViewQ_Func,
      'gt_DominionCompoundVikingland_Func': gt_DominionCompoundVikingland_Func,
      'gt_DominionCompoundWarningLights_Func': gt_DominionCompoundWarningLights_Func,
      'gt_EscapeClearQ_Func': gt_EscapeClearQ_Func,
      'gt_EscapeDamage_Func': gt_EscapeDamage_Func,
      'gt_EscapeRandomCheer_Func': gt_EscapeRandomCheer_Func,
      'gt_EscapeRevealCheck_Func': gt_EscapeRevealCheck_Func,
      'gt_EscapeView_Func': gt_EscapeView_Func,
      'gt_FirstHoloboardencounter_Func': gt_FirstHoloboardencounter_Func,
      'gt_Flyawaybirdie_Func': gt_Flyawaybirdie_Func,
      'gt_FlyawaybirdieptIItheBirdening_Func': gt_FlyawaybirdieptIItheBirdening_Func,
      'gt_GhostTownEntranceCarcass_Func': gt_GhostTownEntranceCarcass_Func,
      'gt_GhostTownExitCarcass1_Func': gt_GhostTownExitCarcass1_Func,
      'gt_GhostTownExitCarcass2_Func': gt_GhostTownExitCarcass2_Func,
      'gt_GhostTownExitCarcass3_Func': gt_GhostTownExitCarcass3_Func,
      'gt_GhostTownExitCarcass4_Func': gt_GhostTownExitCarcass4_Func,
      'gt_GohomeDogmeat_Func': gt_GohomeDogmeat_Func,
      'gt_HoloPingKiller_Func': gt_HoloPingKiller_Func,
      'gt_HoloReticuleKiller_Func': gt_HoloReticuleKiller_Func,
      'gt_HoloboardStopSounds_Func': gt_HoloboardStopSounds_Func,
      'gt_Init01Technology_Func': gt_Init01Technology_Func,
      'gt_Init02Players_Func': gt_Init02Players_Func,
      'gt_Init03Units_Func': gt_Init03Units_Func,
      'gt_Init04Music_Func': gt_Init04Music_Func,
      'gt_Init05Environment_Func': gt_Init05Environment_Func,
      'gt_Init06Difficulties_Func': gt_Init06Difficulties_Func,
      'gt_Init07Help_Func': gt_Init07Help_Func,
      'gt_Initialization_Func': gt_Initialization_Func,
      'gt_IntroCargoUnload_Func': gt_IntroCargoUnload_Func,
      'gt_IntroCinematicEnd_Func': gt_IntroCinematicEnd_Func,
      'gt_IntroCinematic_Func': gt_IntroCinematic_Func,
      'gt_IntroCleanupEscape_Func': gt_IntroCleanupEscape_Func,
      'gt_IntroCleanupNoEscape_Func': gt_IntroCleanupNoEscape_Func,
      'gt_IntroDropshipcleanup_Func': gt_IntroDropshipcleanup_Func,
      'gt_IntroQ_Func': gt_IntroQ_Func,
      'gt_IntroSetup_Func': gt_IntroSetup_Func,
      'gt_MidBillboardCinematicEnd_Func': gt_MidBillboardCinematicEnd_Func,
      'gt_MidBillboardCinematic_Func': gt_MidBillboardCinematic_Func,
      'gt_MidBillboardCleanup_Func': gt_MidBillboardCleanup_Func,
      'gt_MidBillboardQ_Func': gt_MidBillboardQ_Func,
      'gt_MidBillboardSetup_Func': gt_MidBillboardSetup_Func,
      'gt_MidEscapeCinematicEnd_Func': gt_MidEscapeCinematicEnd_Func,
      'gt_MidEscapeCinematic_Func': gt_MidEscapeCinematic_Func,
      'gt_MidEscapeCleanup_Func': gt_MidEscapeCleanup_Func,
      'gt_MidEscapeQ_Func': gt_MidEscapeQ_Func,
      'gt_MidEscapeSetup_Func': gt_MidEscapeSetup_Func,
      'gt_MutteringJohnDespawn_Func': gt_MutteringJohnDespawn_Func,
      'gt_MutteringJohnQ_Func': gt_MutteringJohnQ_Func,
      'gt_ObjectiveDestroyDominionHoloboardsComplete_Func': gt_ObjectiveDestroyDominionHoloboardsComplete_Func,
      'gt_ObjectiveDestroyDominionHoloboardsCreate_Func': gt_ObjectiveDestroyDominionHoloboardsCreate_Func,
      'gt_ObjectiveDestroyDominionHoloboardsUpdate_Func': gt_ObjectiveDestroyDominionHoloboardsUpdate_Func,
      'gt_ObjectiveDestroyLogisticalHQComplete_Func': gt_ObjectiveDestroyLogisticalHQComplete_Func,
      'gt_ObjectiveDestroyLogisticalHQCreateQ_Func': gt_ObjectiveDestroyLogisticalHQCreateQ_Func,
      'gt_ObjectiveRaynorMustSurviveCreateQ_Func': gt_ObjectiveRaynorMustSurviveCreateQ_Func,
      'gt_ObjectiveRaynorSurviveComplete_Func': gt_ObjectiveRaynorSurviveComplete_Func,
      'gt_OpeningLineQ_Func': gt_OpeningLineQ_Func,
      'gt_PlayHoloboard01Q_Func': gt_PlayHoloboard01Q_Func,
      'gt_PlayHoloboard02Q_Func': gt_PlayHoloboard02Q_Func,
      'gt_PlayHoloboard03Q_Func': gt_PlayHoloboard03Q_Func,
      'gt_PlayHoloboard04Q_Func': gt_PlayHoloboard04Q_Func,
      'gt_PlayHoloboard05Q_Func': gt_PlayHoloboard05Q_Func,
      'gt_PlayHoloboard06Q_Func': gt_PlayHoloboard06Q_Func,
      'gt_RaynorsaysKillHoloboardsQ_Func': gt_RaynorsaysKillHoloboardsQ_Func,
      'gt_RiksvilleAutoSave01_Func': gt_RiksvilleAutoSave01_Func,
      'gt_RiksvilleTownRevealCheck_Func': gt_RiksvilleTownRevealCheck_Func,
      'gt_RiksvilleTownSquareClearDialogueQ_Func': gt_RiksvilleTownSquareClearDialogueQ_Func,
      'gt_RiksvilleTownSquareClear_Func': gt_RiksvilleTownSquareClear_Func,
      'gt_RiksvilleTownSquareDropPods_Func': gt_RiksvilleTownSquareDropPods_Func,
      'gt_RiksvilleTownSquareViewQ_Func': gt_RiksvilleTownSquareViewQ_Func,
      'gt_RiksvilleTownSquareVikingRemove_Func': gt_RiksvilleTownSquareVikingRemove_Func,
      'gt_RoadblockAggroQ_Func': gt_RoadblockAggroQ_Func,
      'gt_RoadblockAttacked_Func': gt_RoadblockAttacked_Func,
      'gt_RoadblockCarcass_Func': gt_RoadblockCarcass_Func,
      'gt_RoadblockTransmissionKill_Func': gt_RoadblockTransmissionKill_Func,
      'gt_RoadblockView_Func': gt_RoadblockView_Func,
      'gt_RunDogmeatRUN_Func': gt_RunDogmeatRUN_Func,
      'gt_SouthieMarineaggroProximity_Func': gt_SouthieMarineaggroProximity_Func,
      'gt_SouthieMarineaggroStatue_Func': gt_SouthieMarineaggroStatue_Func,
      'gt_SouthieMarineattackQ_Func': gt_SouthieMarineattackQ_Func,
      'gt_SouthieTransmissionKill_Func': gt_SouthieTransmissionKill_Func,
      'gt_StartGame_Func': gt_StartGame_Func,
      'gt_StatDominionMarinesKilled_Func': gt_StatDominionMarinesKilled_Func,
      'gt_StatHoloboardsDestroyed_Func': gt_StatHoloboardsDestroyed_Func,
      'gt_ThisisbadQ_Func': gt_ThisisbadQ_Func,
      'gt_ThisisuglyQ_Func': gt_ThisisuglyQ_Func,
      'gt_TipStoryModeQ_Func': gt_TipStoryModeQ_Func,
      'gt_TipThisisnotaherogameQ_Func': gt_TipThisisnotaherogameQ_Func,
      'gt_TipTutorialVideosQ_Func': gt_TipTutorialVideosQ_Func,
      'gt_TipUnitNewUnitMarinesQ_Func': gt_TipUnitNewUnitMarinesQ_Func,
      'gt_TutorialReviewQ_Func': gt_TutorialReviewQ_Func,
      'gt_UnitMovementCheck_Func': gt_UnitMovementCheck_Func,
      'gt_VictoryCheat_Func': gt_VictoryCheat_Func,
      'gt_VictoryCinematicEnd_Func': gt_VictoryCinematicEnd_Func,
      'gt_VictoryCinematic_Func': gt_VictoryCinematic_Func,
      'gt_VictoryCleanup_Func': gt_VictoryCleanup_Func,
      'gt_VictoryQ_Func': gt_VictoryQ_Func,
      'gt_VictoryRandomCheer_Func': gt_VictoryRandomCheer_Func,
      'gt_VictorySetup_Func': gt_VictorySetup_Func,
      'gt_VictoryTowerDestroyed_Func': gt_VictoryTowerDestroyed_Func,
      'gt_Victory_Func': gt_Victory_Func,
      'gt_WhereisEveryoneQ_Func': gt_WhereisEveryoneQ_Func,
    }
    rt.registerHandlers(triggerHandlers)
    return {
      initMap() { InitMap() },
    }
  },
}
