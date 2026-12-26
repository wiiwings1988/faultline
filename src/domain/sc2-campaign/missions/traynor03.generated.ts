// PLACEHOLDER_SC2: Auto-transpiled from StarCraft II TRaynor03 MapScript.galaxy
// Pure deterministic 20 Hz TypeScript coroutine module. Do not edit by hand.
// eslint-disable @typescript-eslint/no-explicit-any
import type { GalaxyMissionModule, GalaxyRuntimeHost } from '../galaxy-host.ts'

export const missionScript: GalaxyMissionModule = {
  id: 'TRaynor03',
  mount(rt: GalaxyRuntimeHost) {
    let lib1_InitLib_completed: any = false;
    let gv_sURVIVETIME: any = 20.0;
    let gv_pLAYER01_USER: any = 0;
    let gv_pLAYER02_ZERG: any = 0;
    let gv_pLAYER03_ZERG: any = 0;
    let gv_pLAYER04_ZERG: any = 0;
    let gv_pLAYER05_ZERG_NOAI: any = 0;
    let gv_pLAYER06_REBELS: any = 0;
    let gv_pLAYER07_HYPERION: any = 0;
    let gv_pLAYER08_TAUREN: any = 0;
    let gv_pLAYER09_COLONISTS: any = 0;
    let gv_zergPlayers: any = null;
    let gv_gameOver: any = false;
    let gv_inCinematic: any = false;
    let gv_nydusWormP02: any = null;
    let gv_nydusWormP03: any = null;
    let gv_nydusWormP04: any = null;
    let gv_dropPodExpansion1: any = null;
    let gv_dropPodExpansion2: any = null;
    let gv_dropPodExpansion3: any = null;
    let gv_dropPodExpansion4: any = null;
    let gv_bullhornLightsGroup: any = null;
    let gv_bunkerBridgeWestPing: any = null;
    let gv_bunkerBridgeEastPing: any = null;
    let gv_bunkerBaseWestPing: any = null;
    let gv_bunkerBaseEastPing: any = null;
    let gv_bunkerBridgeWest: any = null;
    let gv_bunkerBridgeEast: any = null;
    let gv_bunkerBaseWest: any = null;
    let gv_bunkerBaseEast: any = null;
    let gv_bunkerBaseWestTextTag: any = 0;
    let gv_bunkerBaseEastTextTag: any = 0;
    let gv_bunkerBridgeEastTextTag: any = 0;
    let gv_bunkerBridgeWestTextTag: any = 0;
    let gv_bunkerBridgeEastACTIVE: any = false;
    let gv_bunkerBridgeWestACTIVE: any = false;
    let gv_bunkerBaseEastACTIVE: any = false;
    let gv_bunkerBaseWestACTIVE: any = false;
    let gv_rebelMarines01: any = null;
    let gv_rebelMarines02: any = null;
    let gv_rebelMarines03: any = null;
    let gv_rebelMarinesPing1: any = 0;
    let gv_rebelMarinesPing2: any = 0;
    let gv_rebelMarinesPing3: any = 0;
    let gv_rebelMarinesFound01: any = false;
    let gv_rebelMarinesFound02: any = false;
    let gv_rebelMarinesFound03: any = false;
    let gv_rebelMarinesBeacon01: any = null;
    let gv_rebelMarinesBeacon02: any = null;
    let gv_rebelMarinesBeacon03: any = null;
    let gv_zergFirstAttackWaveTimer: any = null;
    let gv_tenMinuteWarning: any = null;
    let gv_fiveMinuteWarning: any = null;
    let gv_twoMinuteWarning: any = null;
    let gv_oneMinuteWarning: any = null;
    let gv_evacuationTimer: any = null;
    let gv_evacuationTimerWindow: any = 0;
    let gv_inCombatIndicator: any = 0;
    let gv_hatcheriesDestroyed: any = 0;
    let gv_rebelFightersRescued: any = 0;
    let gv_structuresLostAndSalvaged: any = 0;
    let gv_hatcheryAchievementUnlocked: any = false;
    let gv_objectiveHoldOut: any = 0;
    let gv_objectiveRescue: any = 0;
    let gv_pingActorBunkerEast: any = null;
    let gv_pingActorBunkerWest: any = null;
    let gv_victoryHyperion: any = null;
    let gv_victoryCinematicCompleted: any = false;
    let gv_victoryRemovedUnitGroup: any = null;
    let gt_Initialization: any = null;
    let gt_Init01Technology: any = null;
    let gt_Init02Players: any = null;
    let gt_Init03Units: any = null;
    let gt_Init04Music: any = null;
    let gt_Init05Environment: any = null;
    let gt_Init06Difficulties: any = null;
    let gt_Init07Help: any = null;
    let gt_IntroSequence: any = null;
    let gt_StartGame: any = null;
    let gt_BurrowAmbushGlobalTrigger: any = null;
    let gt_AlertFirstZergWave: any = null;
    let gt_AlertZergAttackingBullhornLights: any = null;
    let gt_StartDropPodTimers: any = null;
    let gt_ZergDropPodExpansion1: any = null;
    let gt_ZergDropPodExpansion2: any = null;
    let gt_ZergDropPodExpansion3: any = null;
    let gt_ZergDropPodExpansion4: any = null;
    let gt_SpineCrawlerIncursion1: any = null;
    let gt_SpineCrawlerIncursion2: any = null;
    let gt_SpineCrawlerIncursion3: any = null;
    let gt_SalvageBunkersDisableRetreatTransmission: any = null;
    let gt_TransitiontoDawn: any = null;
    let gt_TaurenMarineSighted: any = null;
    let gt_TaurenOuthouseLaunch: any = null;
    let gt_CreateBunkerPingsandTooltips: any = null;
    let gt_ShowBunkerTextTags: any = null;
    let gt_RemoveBunkerTextTags: any = null;
    let gt_RemoveBunkerTextTagSalvagedorDead: any = null;
    let gt_CreateUnitTooltips: any = null;
    let gt_NewStructureBuilt: any = null;
    let gt_StrandedRebelMarinesTiming: any = null;
    let gt_RebelMarines01Intro: any = null;
    let gt_RebelMarines02Intro: any = null;
    let gt_RebelMarines03Intro: any = null;
    let gt_RebelMarines01Rescued: any = null;
    let gt_RebelMarines02Rescued: any = null;
    let gt_RebelMarines03Rescued: any = null;
    let gt_RebelMarines01Dead: any = null;
    let gt_RebelMarines02Dead: any = null;
    let gt_RebelMarines03Dead: any = null;
    let gt_StartTimers: any = null;
    let gt_StartAI: any = null;
    let gt_StartFirstZergWaveSpecial: any = null;
    let gt_AttackWavesRedZergP02: any = null;
    let gt_AttackWavesTealZergP03: any = null;
    let gt_AttackWavesPurpleZergP04: any = null;
    let gt_AIResearchHard: any = null;
    let gt_AIResearchInsane: any = null;
    let gt_ZergP02EarlyNydusWave: any = null;
    let gt_ZergP04EarlyNydusWave: any = null;
    let gt_ZergP02LateNydusWave: any = null;
    let gt_ZergP04LateNydusWave: any = null;
    let gt_ZergP02EndGameNydusWorms: any = null;
    let gt_ZergP03EndGameNydusWorms: any = null;
    let gt_ZergP04EndGameNydusWorms: any = null;
    let gt_ReviveP02NydusWorm: any = null;
    let gt_ReviveP04NydusWorm: any = null;
    let gt_AIGiveMinerals: any = null;
    let gt_AIGiveGas: any = null;
    let gt_PlayerIsInCombat: any = null;
    let gt_PlayerIsInCombatIndicatorDiminish: any = null;
    let gt_TransmissionCallForRetreatQ: any = null;
    let gt_TransmissionFirstZergWaveIncomingQ: any = null;
    let gt_TransmissionTychusIncomingAirUnitsQ: any = null;
    let gt_TransmissionRebelMarines01MaydayQ: any = null;
    let gt_TransmissionRebelMarines02MaydayQ: any = null;
    let gt_TransmissionRebelMarines03MaydayQ: any = null;
    let gt_TransmissionRebelMarines01RescuedQ: any = null;
    let gt_TransmissionRebelMarines02RescuedQ: any = null;
    let gt_TransmissionRebelMarines03RescuedQ: any = null;
    let gt_Transmission10MinuteWarningQ: any = null;
    let gt_Transmission5MinuteWarningQ: any = null;
    let gt_TransmissionLastMinuteQ: any = null;
    let gt_TipStoryModeQ: any = null;
    let gt_TipBunkerQ: any = null;
    let gt_TipReactorQ: any = null;
    let gt_TipEngineeringBayQ: any = null;
    let gt_TipMissileTurretQ: any = null;
    let gt_TipRepairQ: any = null;
    let gt_Achievement4HatcheriesDestroyed: any = null;
    let gt_VictoryHoldOutCompleted: any = null;
    let gt_Victory: any = null;
    let gt_DefeatBaseDead: any = null;
    let gt_Defeat: any = null;
    let gt_VictoryCheat: any = null;
    let gt_DefeatCheat: any = null;
    let gt_ObjectiveHoldOutCreateQ: any = null;
    let gt_ObjectiveHoldOutComplete: any = null;
    let gt_ObjectiveRescueCreateQ: any = null;
    let gt_ObjectiveRescueComplete: any = null;
    let gt_ObjectiveRescueFailed: any = null;
    let gt_BriefingQ: any = null;
    let gt_BriefingScene01: any = null;
    let gt_BriefingScene02: any = null;
    let gt_BriefingScene03: any = null;
    let gt_BriefingZergSpawn: any = null;
    let gt_BriefingDropPodsDrones: any = null;
    let gt_BriefingDropPodsZerglings: any = null;
    let gt_BriefingCleanUpZerg: any = null;
    let gt_BriefingPingScene: any = null;
    let gt_BriefingPingCleanup: any = null;
    let gt_VictoryQ: any = null;
    let gt_VictorySetup: any = null;
    let gt_VictoryCinematic: any = null;
    let gt_VictoryCinematicEnd: any = null;
    let gt_VictoryCleanup: any = null;
    let gt_VictoryDropPods: any = null;
    let gt_VictoryBridgeZerg: any = null;
    let gt_VictoryMutas: any = null;
    let gt_VictoryNydusSpawn01: any = null;
    let gt_VictoryNydusSpawn02: any = null;
    let gt_VictoryNydusSpawn03: any = null;
    let gt_VictoryNydusSpawn04: any = null;
    let gt_VictoryNydusSpawn05: any = null;
    let gt_VictoryNydusSpawn06: any = null;

    function lib1_InitLibraries(): any {
      rt.fn.libNtve_InitVariables();
    }
    function lib1_gf_RandomPointInCircle(lp_circle: any): any {
      let lv_radius: any = 0;
      (lv_radius = ((rt.fn.AbsF(((rt.fn.PointGetX(rt.fn.RegionGetBoundsMax(lp_circle)) - rt.fn.PointGetX(rt.fn.RegionGetBoundsMin(lp_circle))))) / 2.0)));
      return rt.fn.PointWithOffsetPolar(rt.fn.RegionGetCenter(lp_circle), rt.fn.RandomFixed(0.0, lv_radius), rt.fn.libNtve_gf_RandomAngle());
    }
    function lib1_InitLib(): any {
      if (lib1_InitLib_completed) {
        return;
      }
      (lib1_InitLib_completed = true);
      lib1_InitLibraries();
    }
    function InitLibs(): any {
      rt.fn.libNtve_InitLib();
      rt.fn.libLbty_InitLib();
      rt.fn.libCamp_InitLib();
      lib1_InitLib();
    }
    function InitGlobals(): any {
      (gv_pLAYER01_USER = 1);
      (gv_pLAYER02_ZERG = 2);
      (gv_pLAYER03_ZERG = 3);
      (gv_pLAYER04_ZERG = 4);
      (gv_pLAYER05_ZERG_NOAI = 5);
      (gv_pLAYER06_REBELS = 6);
      (gv_pLAYER07_HYPERION = 7);
      (gv_pLAYER08_TAUREN = 8);
      (gv_pLAYER09_COLONISTS = 9);
      (gv_zergPlayers = rt.fn.PlayerGroupEmpty());
      (gv_dropPodExpansion1 = rt.fn.TimerCreate());
      (gv_dropPodExpansion2 = rt.fn.TimerCreate());
      (gv_dropPodExpansion3 = rt.fn.TimerCreate());
      (gv_dropPodExpansion4 = rt.fn.TimerCreate());
      (gv_bullhornLightsGroup = rt.fn.UnitGroupEmpty());
      (gv_bunkerBaseWestTextTag = rt.C.c_textTagNone);
      (gv_bunkerBaseEastTextTag = rt.C.c_textTagNone);
      (gv_bunkerBridgeEastTextTag = rt.C.c_textTagNone);
      (gv_bunkerBridgeWestTextTag = rt.C.c_textTagNone);
      (gv_rebelMarines01 = rt.fn.UnitGroupEmpty());
      (gv_rebelMarines02 = rt.fn.UnitGroupEmpty());
      (gv_rebelMarines03 = rt.fn.UnitGroupEmpty());
      (gv_rebelMarinesPing1 = rt.C.c_invalidPingId);
      (gv_rebelMarinesPing2 = rt.C.c_invalidPingId);
      (gv_rebelMarinesPing3 = rt.C.c_invalidPingId);
      (gv_rebelMarinesBeacon01 = rt.fn.UnitFromId(1160));
      (gv_rebelMarinesBeacon02 = rt.fn.UnitFromId(1113));
      (gv_rebelMarinesBeacon03 = rt.fn.UnitFromId(856));
      (gv_zergFirstAttackWaveTimer = rt.fn.TimerCreate());
      (gv_tenMinuteWarning = rt.fn.TimerCreate());
      (gv_fiveMinuteWarning = rt.fn.TimerCreate());
      (gv_twoMinuteWarning = rt.fn.TimerCreate());
      (gv_oneMinuteWarning = rt.fn.TimerCreate());
      (gv_evacuationTimer = rt.fn.TimerCreate());
      (gv_evacuationTimerWindow = rt.C.c_timerWindowNone);
      (gv_objectiveHoldOut = rt.C.c_invalidObjectiveId);
      (gv_objectiveRescue = rt.C.c_invalidObjectiveId);
      (gv_victoryRemovedUnitGroup = rt.fn.UnitGroupEmpty());
    }
    function* gf_DropPodExpansionZergling(lp_quantity: any, lp_zergSpawnPoint: any, lp_dropPodLandingPoint: any, lp_waveTarget: any): Generator<any, any, any> {
      let lv_lastGroup: any = null;
      (lv_lastGroup = rt.fn.UnitGroupEmpty());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(lp_quantity, "Zergling", 0, gv_pLAYER05_ZERG_NOAI, lp_zergSpawnPoint);
      (lv_lastGroup = rt.fn.UnitLastCreatedGroup());
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, lp_dropPodLandingPoint, rt.fn.UnitLastCreatedGroup(), true);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CreepTumor", rt.C.c_unitCreateConstruct, gv_pLAYER04_ZERG, lp_dropPodLandingPoint);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.AISetGroupSuicide(lv_lastGroup, true);
    }
    function* gf_DropPodExpansionTumorOnly(lp_dropPodLandingPoint: any): Generator<any, any, any> {
      let lv_lastGroup: any = null;
      (lv_lastGroup = rt.fn.UnitGroupEmpty());
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) {
        if (((rt.fn.libNtve_gf_RandomPercent() >= 75.0))) {
          rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 2, 4), "Zergling", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(257));
        } else {
          rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), "Hydralisk", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(257));
          rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 2), "Zergling", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(257));
        }
        (lv_lastGroup = rt.fn.UnitLastCreatedGroup());
      } else {
      }
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, lp_dropPodLandingPoint, lv_lastGroup, true);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CreepTumor", rt.C.c_unitCreateConstruct, gv_pLAYER04_ZERG, lp_dropPodLandingPoint);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.AISetGroupSuicide(lv_lastGroup, true);
    }
    function* gf_FirstZergWaveAttackP03(lp_quantity: any, lp_waitTime: any, lp_unitType: any): Generator<any, any, any> {
      let lv_lastGroup: any = null;
      (lv_lastGroup = rt.fn.UnitGroupEmpty());
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_nydusWormP03), rt.C.c_animNameDefault, "Spell", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Unload", (-1)), rt.fn.PlayerGroupAll(), gv_nydusWormP03, 0.0, 100.0, 0.0);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(lp_quantity, lp_unitType, 0, gv_pLAYER03_ZERG, rt.fn.UnitGetPosition(gv_nydusWormP03));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      (yield* rt.gen.Wait(lp_waitTime, rt.C.c_timeGame));
    }
    function* gf_SpawnNydusUnitsP02West(lp_qty: any, lp_unitType: any, lp_player: any, lp_nydus: any, lp_delay: any): Generator<any, any, any> {
      if (((rt.eq(gv_gameOver, false)) && (rt.eq(rt.fn.UnitIsAlive(lp_nydus), true)))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lp_nydus), rt.C.c_animNameDefault, "Spell", 0, rt.C.c_animTimeDefault);
        rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Unload", (-1)), rt.fn.PlayerGroupAll(), lp_nydus, 0.0, 100.0, 0.0);
        rt.fn.UnitCreate(lp_qty, lp_unitType, 0, lp_player, rt.fn.UnitGetPosition(lp_nydus), rt.fn.libNtve_gf_RandomAngle());
        rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
        (yield* rt.gen.Wait(lp_delay, rt.C.c_timeAI));
      } else {
      }
    }
    function* gf_SpawnNydusUnitsP04East(lp_qty: any, lp_unitType: any, lp_player: any, lp_nydus: any, lp_delay: any): Generator<any, any, any> {
      if (((rt.eq(gv_gameOver, false)) && (rt.eq(rt.fn.UnitIsAlive(lp_nydus), true)))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lp_nydus), rt.C.c_animNameDefault, "Spell", 0, rt.C.c_animTimeDefault);
        rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Unload", (-1)), rt.fn.PlayerGroupAll(), lp_nydus, 0.0, 100.0, 0.0);
        rt.fn.UnitCreate(lp_qty, lp_unitType, 0, lp_player, rt.fn.UnitGetPosition(lp_nydus), rt.fn.libNtve_gf_RandomAngle());
        rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
        (yield* rt.gen.Wait(lp_delay, rt.C.c_timeAI));
      } else {
      }
    }
    function gf_PlayerIsInCombat(lp_player: any): any {
      if (((gv_inCombatIndicator > 0))) {
        return true;
      } else {
        return false;
      }
    }
    function* gf_BriefingZerg1Behavior(lp_quantity: any, lp_unitType: any, lp_waitTime: any): Generator<any, any, any> {
      let lv_lastGroup: any = null;
      (lv_lastGroup = rt.fn.UnitGroupEmpty());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(lp_quantity, lp_unitType, 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(67));
      (lv_lastGroup = rt.fn.UnitLastCreatedGroup());
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(81)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(114)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(162)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(209)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupClear(lv_lastGroup);
      (yield* rt.gen.Wait(lp_waitTime, rt.C.c_timeGame));
    }
    function* gf_BriefingZerg2Behavior(lp_quantity: any, lp_unitType: any, lp_waitTime: any): Generator<any, any, any> {
      let lv_lastGroup: any = null;
      (lv_lastGroup = rt.fn.UnitGroupEmpty());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(lp_quantity, lp_unitType, 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(76));
      (lv_lastGroup = rt.fn.UnitLastCreatedGroup());
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(243)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(242)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupIssueOrder(lv_lastGroup, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(240)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupClear(lv_lastGroup);
      (yield* rt.gen.Wait(lp_waitTime, rt.C.c_timeGame));
    }
    function* gf_VictoryCineSpawnNydusUnits(lp_qty: any, lp_unitType: any, lp_player: any, lp_nydus: any, lp_delay: any): Generator<any, any, any> {
      if (((rt.eq(rt.fn.UnitIsAlive(lp_nydus), true)) && (rt.eq(gv_victoryCinematicCompleted, false)))) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lp_nydus), rt.C.c_animNameDefault, "Spell", 0, rt.C.c_animTimeDefault);
        rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Unload", (-1)), rt.fn.PlayerGroupAll(), lp_nydus, 0.0, 100.0, 0.0);
        rt.fn.UnitCreate(lp_qty, lp_unitType, 0, lp_player, rt.fn.UnitGetPosition(lp_nydus), rt.fn.libNtve_gf_RandomAngle());
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(363)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(lp_delay, rt.C.c_timeGame));
      } else {
      }
    }
    function* gt_Initialization_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_LoadCampaignData(rt.C.libCamp_ge_MapID_MapTRaynor03);
      (yield* rt.TriggerExecuteWait(gt_Init01Technology, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init02Players, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init03Units, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init04Music, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init05Environment, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init06Difficulties, true, true));
      (yield* rt.TriggerExecuteWait(gt_Init07Help, true, true));
      rt.fn.libCamp_gf_RegisterFootageRecording(gt_BriefingQ);
      rt.fn.libCamp_gf_PurchaseStorymodeTech();
      rt.fn.TriggerExecute(gt_IntroSequence, true, false);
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
      rt.fn.libCamp_gf_EnableCampaignTechUnit(true, rt.C.libCamp_ge_StoryTechGroup_StoryTechGroupxxxReactor, gv_pLAYER01_USER);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        rt.fn.TechTreeAbilityAllow(gv_pLAYER01_USER, rt.fn.AbilityCommand("TerranBuild", 4), false);
        rt.fn.TechTreeAbilityAllow(gv_pLAYER01_USER, rt.fn.AbilityCommand("TerranBuild", 5), false);
      } else {
        rt.fn.TechTreeAbilityAllow(gv_pLAYER01_USER, rt.fn.AbilityCommand("TerranBuild", 5), true);
      }
      rt.fn.TechTreeAbilityAllow(gv_pLAYER01_USER, rt.fn.AbilityCommand("TerranBuild", 6), true);
      rt.fn.TechTreeAbilityAllow(gv_pLAYER01_USER, rt.fn.AbilityCommand("BarracksReactorMorph", 0), true);
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "Burrow", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      return true;
    }
    function gt_Init01Technology_Init(): any {
      (gt_Init01Technology = rt.fn.TriggerCreate("gt_Init01Technology_Func"));
    }
    function* gt_Init02Players_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER02_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER07_HYPERION, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVision);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_NeutralWithSharedVision);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER02_ZERG, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER03_ZERG, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER03_ZERG, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER03_ZERG, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER03_ZERG, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER03_ZERG, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER04_ZERG, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_AllyWithSharedVisionAndPushable);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER04_ZERG, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER04_ZERG, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER04_ZERG, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER05_ZERG_NOAI, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER05_ZERG_NOAI, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER05_ZERG_NOAI, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER06_REBELS, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_NeutralWithSharedVision);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER02_ZERG, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER06_REBELS, rt.C.libNtve_ge_AllianceSetting_NeutralWithSharedVision);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER08_TAUREN, rt.C.libNtve_ge_AllianceSetting_Neutral);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER09_COLONISTS, rt.C.libNtve_ge_AllianceSetting_NeutralWithSharedVision);
      rt.fn.PlayerGroupAdd(gv_zergPlayers, gv_pLAYER02_ZERG);
      rt.fn.PlayerGroupAdd(gv_zergPlayers, gv_pLAYER03_ZERG);
      rt.fn.PlayerGroupAdd(gv_zergPlayers, gv_pLAYER04_ZERG);
      rt.fn.PlayerGroupAdd(gv_zergPlayers, gv_pLAYER05_ZERG_NOAI);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER01_USER, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 400);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER01_USER, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 100);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER02_ZERG, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER02_ZERG, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER03_ZERG, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER03_ZERG, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER04_ZERG, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER04_ZERG, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER05_ZERG_NOAI, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER05_ZERG_NOAI, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerSetColorIndex(gv_pLAYER03_ZERG, 4, true);
      rt.fn.PlayerSetColorIndex(gv_pLAYER04_ZERG, 4, true);
      rt.fn.PlayerSetState(gv_pLAYER05_ZERG_NOAI, rt.C.c_playerStateDisplayInLeaderPanel, false);
      rt.fn.PlayerSetState(gv_pLAYER06_REBELS, rt.C.c_playerStateDisplayInLeaderPanel, false);
      rt.fn.PlayerSetState(gv_pLAYER07_HYPERION, rt.C.c_playerStateDisplayInLeaderPanel, false);
      rt.fn.PlayerSetState(gv_pLAYER08_TAUREN, rt.C.c_playerStateDisplayInLeaderPanel, false);
      rt.fn.PlayerSetState(gv_pLAYER09_COLONISTS, rt.C.c_playerStateDisplayInLeaderPanel, false);
      return true;
    }
    function gt_Init02Players_Init(): any {
      (gt_Init02Players = rt.fn.TriggerCreate("gt_Init02Players_Func"));
    }
    function* gt_Init03Units_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (gv_bunkerBridgeWest = rt.fn.UnitFromId(298));
      (gv_bunkerBridgeEast = rt.fn.UnitFromId(291));
      (gv_bunkerBaseEast = rt.fn.UnitFromId(4));
      (gv_bunkerBaseWest = rt.fn.UnitFromId(13));
      rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(258), "ArtifactPiece1", "Hardpoint");
      rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitFromId(258), "Signal ArtifactLoaded");
      rt.fn.UnitSetState(rt.fn.UnitFromId(258), rt.C.c_unitStateTargetable, false);
      rt.fn.libNtve_gf_MakeUnitInvulnerable(rt.fn.UnitFromId(258), true);
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitFromId(795), rt.C.c_unitPropLifePercent, 85.0);
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitFromId(796), rt.C.c_unitPropLifePercent, 89.0);
      rt.fn.UnitSetState(rt.fn.UnitFromId(795), rt.C.c_unitStateTargetable, false);
      rt.fn.UnitSetState(rt.fn.UnitFromId(796), rt.C.c_unitStateTargetable, false);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(788), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitSetState(rt.fn.UnitFromId(788), rt.C.c_unitStateTargetable, false);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("DestructibleBullhornLights", gv_pLAYER09_COLONISTS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitGroupAdd(gv_bullhornLightsGroup, rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("CruiserBike", rt.C.c_playerAny, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Fidget", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("TerranBuggy", rt.C.c_playerAny, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Fidget", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitSetInfoText(gv_rebelMarinesBeacon01, rt.fn.StringExternal("Param/Value/D0B3E765"), rt.fn.StringToText(""), rt.fn.StringToText(""));
      rt.fn.UnitSetInfoText(gv_rebelMarinesBeacon02, rt.fn.StringExternal("Param/Value/71995348"), rt.fn.StringToText(""), rt.fn.StringToText(""));
      rt.fn.UnitSetInfoText(gv_rebelMarinesBeacon03, rt.fn.StringExternal("Param/Value/C5438079"), rt.fn.StringToText(""), rt.fn.StringToText(""));
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/DC706388"), 18, rt.fn.UnitGetPosition(gv_bunkerBridgeEast), 2.5, false, false, rt.fn.PlayerGroupAll());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      (gv_bunkerBridgeEastTextTag = rt.fn.TextTagLastCreated());
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/DD630F5C"), 18, rt.fn.UnitGetPosition(gv_bunkerBridgeWest), 2.5, false, false, rt.fn.PlayerGroupAll());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      (gv_bunkerBridgeWestTextTag = rt.fn.TextTagLastCreated());
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/24851E7E"), 18, rt.fn.UnitGetPosition(gv_bunkerBaseEast), 2.5, false, false, rt.fn.PlayerGroupAll());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      (gv_bunkerBaseEastTextTag = rt.fn.TextTagLastCreated());
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/43FACC21"), 18, rt.fn.UnitGetPosition(gv_bunkerBaseWest), 2.5, false, false, rt.fn.PlayerGroupAll());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      (gv_bunkerBaseWestTextTag = rt.fn.TextTagLastCreated());
      return true;
    }
    function gt_Init03Units_Init(): any {
      (gt_Init03Units = rt.fn.TriggerCreate("gt_Init03Units_Func"));
    }
    function* gt_Init04Music_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.SoundtrackDefault(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicMain", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny);
      return true;
    }
    function gt_Init04Music_Init(): any {
      (gt_Init04Music = rt.fn.TriggerCreate("gt_Init04Music_Func"));
    }
    function* gt_Init05Environment_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.GameSetToDLighting("MarSaraCampaignNight");
      rt.fn.GameTimeOfDaySet("18:00:00");
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.GameTimeOfDaySetLength(140.0);
      rt.fn.VisRevealerCreate(gv_pLAYER01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(rt.fn.UnitFromId(258)), 6.0));
      rt.fn.VisRevealerCreate(gv_pLAYER01_USER, rt.fn.RegionFromId(15));
      rt.fn.VisRevealerCreate(gv_pLAYER01_USER, rt.fn.RegionFromId(18));
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(65), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(65), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(65), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(66), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(66), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(66), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(67), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(67), false);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(67), false);
      return true;
    }
    function gt_Init05Environment_Init(): any {
      (gt_Init05Environment = rt.fn.TriggerCreate("gt_Init05Environment_Func"));
    }
    function* gt_Init06Difficulties_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.PlayerDifficulty(gv_pLAYER01_USER), 1))) {
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER02_ZERG, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER03_ZERG, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER04_ZERG, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER05_ZERG_NOAI, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
      } else {
      }
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMissileWeaponsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1));
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerWeaponsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1));
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergGroundArmorsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1));
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerArmorsLevel1", rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1));
      }
      rt.fn.PlayerGroupLoopEnd();
      return true;
    }
    function gt_Init06Difficulties_Init(): any {
      (gt_Init06Difficulties = rt.fn.TriggerCreate("gt_Init06Difficulties_Func"));
    }
    function* gt_Init07Help_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Zergling", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Hydralisk", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Mutalisk", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Overlord", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("SporeCrawler", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("SpineCrawler", false, gv_pLAYER01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("NydusCanal", false, gv_pLAYER01_USER);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("MissileTurret", false, gv_pLAYER01_USER);
      } else {
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("ZergDropPod", false, gv_pLAYER01_USER);
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Roach", false, gv_pLAYER01_USER);
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Baneling", false, gv_pLAYER01_USER);
      } else {
      }
      return true;
    }
    function gt_Init07Help_Init(): any {
      (gt_Init07Help = rt.fn.TriggerCreate("gt_Init07Help_Func"));
    }
    function* gt_IntroSequence_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.CinematicFade(false, 0.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/04D269FC"), null, rt.fn.UnitGetPosition(rt.fn.UnitFromId(23)));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER06_REBELS, rt.fn.RegionPlayableMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerExecute(gt_StartAI, true, false);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), 1.5);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      rt.fn.libNtve_gf_SwooshCamera(gv_pLAYER01_USER, (((rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance)) + 8.0)), rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance), rt.fn.CameraInfoGetTarget(rt.fn.CameraInfoFromId(598)), 1.5);
      rt.fn.CinematicFade(true, 1.5, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.libCamp_gf_ChangeAmbience("Ambience_TRaynor03Rain");
      rt.fn.TriggerExecute(gt_StartGame, true, false);
      return true;
    }
    function gt_IntroSequence_Init(): any {
      (gt_IntroSequence = rt.fn.TriggerCreate("gt_IntroSequence_Func"));
    }
    function* gt_StartGame_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_CreateUnitTooltips, true, false);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) {
        rt.fn.TriggerExecute(gt_StartDropPodTimers, true, false);
      } else {
      }
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicMain2", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.CreepSetSpeed(rt.C.c_creepSpeedGrowth, 1000.0);
      rt.fn.TriggerExecute(gt_StrandedRebelMarinesTiming, true, false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_ObjectiveHoldOutCreateQ, true, false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeReal));
      rt.fn.CreepSetSpeed(rt.C.c_creepSpeedGrowth, 100.0);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_TipBunkerQ, true, false);
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_TipReactorQ, true, false);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1))) {
        (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
        rt.fn.TriggerExecute(gt_TipEngineeringBayQ, true, false);
        (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
        rt.fn.TriggerExecute(gt_TipMissileTurretQ, true, false);
      } else {
      }
      rt.fn.TriggerExecute(gt_TipStoryModeQ, true, false);
      return true;
    }
    function gt_StartGame_Init(): any {
      (gt_StartGame = rt.fn.TriggerCreate("gt_StartGame_Func"));
    }
    function* gt_BurrowAmbushGlobalTrigger_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_attackGroup: any = null;
      (lv_attackGroup = rt.fn.UnitGroupEmpty());
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_pLAYER01_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER04_ZERG, rt.fn.EventUnitRegion(), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterItem))), ((1 << ((rt.C.c_targetFilterHidden - 32))))), 0), rt.C.c_unitCountAlive) > 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER04_ZERG, rt.fn.EventUnitRegion(), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterBuried)), 0, 0, 0), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.AISetUnitSuicide(rt.fn.UnitGroupLoopCurrent(), true);
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_BurrowAmbushGlobalTrigger_Init(): any {
      (gt_BurrowAmbushGlobalTrigger = rt.fn.TriggerCreate("gt_BurrowAmbushGlobalTrigger_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(23), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(24), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(25), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(26), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(27), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(2), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(55), true);
      rt.fn.TriggerAddEventUnitRegion(gt_BurrowAmbushGlobalTrigger, null, rt.fn.RegionFromId(68), true);
    }
    function* gt_AlertFirstZergWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicEventA", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("UI_TerranKlaxonAlert", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      rt.fn.UnitGroupLoopBegin(gv_bullhornLightsGroup);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(6.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(gt_AlertZergAttackingBullhornLights, true);
      rt.fn.TriggerExecute(gt_TransmissionFirstZergWaveIncomingQ, true, false);
      rt.fn.UnitGroupLoopBegin(gv_bullhornLightsGroup);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_AlertFirstZergWave_Init(): any {
      (gt_AlertFirstZergWave = rt.fn.TriggerCreate("gt_AlertFirstZergWave_Func"));
    }
    function* gt_AlertZergAttackingBullhornLights_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(gv_bullhornLightsGroup);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroupAlliance(gv_pLAYER01_USER, rt.C.c_unitAllianceEnemy, rt.fn.RegionCircle(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), 20.0), rt.fn.UnitFilter(0, 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterBuried))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))) {
          rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagNonLooping, 0.0);
        } else {
          rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        }
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_AlertZergAttackingBullhornLights_Init(): any {
      (gt_AlertZergAttackingBullhornLights = rt.fn.TriggerCreate("gt_AlertZergAttackingBullhornLights_Func"));
      rt.fn.TriggerEnable(gt_AlertZergAttackingBullhornLights, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_AlertZergAttackingBullhornLights, 2.0, rt.C.c_timeGame);
    }
    function* gt_StartDropPodTimers_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(230.0, rt.C.c_timeGame));
      rt.fn.TimerStart(gv_dropPodExpansion1, 10.0, false, rt.C.c_timeGame);
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      (yield* rt.gen.Wait(90.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_SpineCrawlerIncursion1, true, false);
      rt.fn.TimerStart(gv_dropPodExpansion1, 90.0, true, rt.C.c_timeGame);
      (yield* rt.gen.Wait(140.0, rt.C.c_timeGame));
      rt.fn.TimerStart(gv_dropPodExpansion2, 10.0, false, rt.C.c_timeGame);
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      (yield* rt.gen.Wait(90.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_SpineCrawlerIncursion2, true, false);
      rt.fn.TimerStart(gv_dropPodExpansion2, 90.0, true, rt.C.c_timeGame);
      (yield* rt.gen.Wait(140.0, rt.C.c_timeGame));
      rt.fn.TimerStart(gv_dropPodExpansion3, 10.0, false, rt.C.c_timeGame);
      (yield* rt.gen.Wait(10.0, rt.C.c_timeGame));
      (yield* rt.gen.Wait(90.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_SpineCrawlerIncursion3, true, false);
      rt.fn.TimerStart(gv_dropPodExpansion3, 90.0, true, rt.C.c_timeGame);
      (yield* rt.gen.Wait(150.0, rt.C.c_timeGame));
      rt.fn.TimerStart(gv_dropPodExpansion4, 90.0, true, rt.C.c_timeGame);
      return true;
    }
    function gt_StartDropPodTimers_Init(): any {
      (gt_StartDropPodTimers = rt.fn.TriggerCreate("gt_StartDropPodTimers_Func"));
    }
    function* gt_ZergDropPodExpansion1_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(44), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(511), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(45), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(6, rt.fn.PointFromId(257), rt.fn.PointFromId(668), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(17), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(296), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(47), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(671), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(70), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(320), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      return true;
    }
    function gt_ZergDropPodExpansion1_Init(): any {
      (gt_ZergDropPodExpansion1 = rt.fn.TriggerCreate("gt_ZergDropPodExpansion1_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergDropPodExpansion1, gv_dropPodExpansion1);
    }
    function* gt_ZergDropPodExpansion2_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(50), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(684), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(48), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(673), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(19), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(680), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(51), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionZergling(4, rt.fn.PointFromId(257), rt.fn.PointFromId(701), rt.fn.PointFromId(363)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      return true;
    }
    function gt_ZergDropPodExpansion2_Init(): any {
      (gt_ZergDropPodExpansion2 = rt.fn.TriggerCreate("gt_ZergDropPodExpansion2_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergDropPodExpansion2, gv_dropPodExpansion2);
    }
    function* gt_ZergDropPodExpansion3_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(40), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(737)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(42), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(738)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(43), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(739)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(41), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(740)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(52), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(771)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      return true;
    }
    function gt_ZergDropPodExpansion3_Init(): any {
      (gt_ZergDropPodExpansion3 = rt.fn.TriggerCreate("gt_ZergDropPodExpansion3_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergDropPodExpansion3, gv_dropPodExpansion3);
    }
    function* gt_ZergDropPodExpansion4_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(59), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(774)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 0), 1))) {
        if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(54), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
          (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(776)));
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        } else {
        }
      } else {
        if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(64), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
          (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(1257)));
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        } else {
        }
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER04_ZERG, rt.fn.RegionFromId(58), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        (yield* gf_DropPodExpansionTumorOnly(rt.fn.PointFromId(775)));
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      return true;
    }
    function gt_ZergDropPodExpansion4_Init(): any {
      (gt_ZergDropPodExpansion4 = rt.fn.TriggerCreate("gt_ZergDropPodExpansion4_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergDropPodExpansion4, gv_dropPodExpansion4);
    }
    function* gt_SpineCrawlerIncursion1_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(65), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(65), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(65), true);
      return true;
    }
    function gt_SpineCrawlerIncursion1_Init(): any {
      (gt_SpineCrawlerIncursion1 = rt.fn.TriggerCreate("gt_SpineCrawlerIncursion1_Func"));
    }
    function* gt_SpineCrawlerIncursion2_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(66), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(66), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(66), true);
      return true;
    }
    function gt_SpineCrawlerIncursion2_Init(): any {
      (gt_SpineCrawlerIncursion2 = rt.fn.TriggerCreate("gt_SpineCrawlerIncursion2_Func"));
    }
    function* gt_SpineCrawlerIncursion3_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER02_ZERG, rt.fn.RegionFromId(67), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER03_ZERG, rt.fn.RegionFromId(67), true);
      rt.fn.AIToggleBulliesInRegion(gv_pLAYER04_ZERG, rt.fn.RegionFromId(67), true);
      return true;
    }
    function gt_SpineCrawlerIncursion3_Init(): any {
      (gt_SpineCrawlerIncursion3 = rt.fn.TriggerCreate("gt_SpineCrawlerIncursion3_Func"));
    }
    function* gt_SalvageBunkersDisableRetreatTransmission_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Bunker"))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.libNtve_gf_UnitInRegion(rt.fn.EventUnit(), rt.fn.RegionFromId(56)), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_TransmissionCallForRetreatQ, false);
      return true;
    }
    function gt_SalvageBunkersDisableRetreatTransmission_Init(): any {
      (gt_SalvageBunkersDisableRetreatTransmission = rt.fn.TriggerCreate("gt_SalvageBunkersDisableRetreatTransmission_Func"));
      rt.fn.TriggerAddEventUnitAbility(gt_SalvageBunkersDisableRetreatTransmission, null, rt.fn.AbilityCommand("SalvageBunkerRefund", 0), rt.C.c_unitAbilStageComplete, false);
    }
    function* gt_TransitiontoDawn_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.GameSetLighting("MarSaraCampaignDay", 60.0);
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicMain3", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      (yield* rt.gen.Wait(30.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionPlayableMap(), "RainEmitterMedium", rt.C.c_animNameDefault, "Death", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libCamp_gf_ChangeAmbience("Ambience_MarSara");
      (yield* rt.gen.Wait(30.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_SendActorMessageToGameRegion(rt.fn.RegionEntireMap(), "Signal LightPowerDown");
      return true;
    }
    function gt_TransitiontoDawn_Init(): any {
      (gt_TransitiontoDawn = rt.fn.TriggerCreate("gt_TransitiontoDawn_Func"));
      rt.fn.TriggerAddEventTimer(gt_TransitiontoDawn, gv_twoMinuteWarning);
    }
    function* gt_TaurenMarineSighted_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_pLAYER01_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(788), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("move", 0), rt.fn.UnitFromId(1167)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.75, rt.C.c_timeGame));
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("Medivac_Load", 0), rt.fn.PlayerGroupAll(), rt.fn.UnitFromId(1167), 0.0, 100.0, 0.0);
      rt.fn.UnitRemove(rt.fn.UnitFromId(788));
      rt.fn.TriggerEnable(gt_TaurenOuthouseLaunch, true);
      return true;
    }
    function gt_TaurenMarineSighted_Init(): any {
      (gt_TaurenMarineSighted = rt.fn.TriggerCreate("gt_TaurenMarineSighted_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_TaurenMarineSighted, null, rt.fn.RegionFromId(1), true);
    }
    function* gt_TaurenOuthouseLaunch_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.TriggerGetEvalCount(rt.fn.TriggerGetCurrent()), 0))) {
        rt.fn.SoundPlay(rt.fn.SoundLink("UI_ChallengeCountdown", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
        rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/15C552A2"), 24, rt.fn.UnitGetPosition(rt.fn.UnitFromId(1167)), 1.0, true, false, rt.fn.PlayerGroupAll());
        rt.fn.TextTagSetVelocity(rt.fn.TextTagLastCreated(), 0.5, 90.0);
        rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, 2.0);
      } else {
      }
      if ((rt.eq(rt.fn.TriggerGetEvalCount(rt.fn.TriggerGetCurrent()), 1))) {
        rt.fn.SoundPlay(rt.fn.SoundLink("UI_ChallengeCountdown", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
        rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/E7BF84D7"), 24, rt.fn.UnitGetPosition(rt.fn.UnitFromId(1167)), 1.0, true, false, rt.fn.PlayerGroupAll());
        rt.fn.TextTagSetVelocity(rt.fn.TextTagLastCreated(), 0.5, 90.0);
        rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, 2.0);
      } else {
      }
      if ((rt.eq(rt.fn.TriggerGetEvalCount(rt.fn.TriggerGetCurrent()), 2))) {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
        rt.fn.VisRevealArea(gv_pLAYER01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(rt.fn.UnitFromId(1167)), 5.0), 6.0, false);
        rt.fn.UnitSetState(rt.fn.UnitFromId(1167), rt.C.c_unitStateSelectable, false);
        rt.fn.UnitSelect(rt.fn.UnitFromId(1167), gv_pLAYER01_USER, false);
        rt.fn.SoundPlay(rt.fn.SoundLink("UI_ChallengeCountdown", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
        rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/44A00372"), 24, rt.fn.UnitGetPosition(rt.fn.UnitFromId(1167)), 1.0, true, false, rt.fn.PlayerGroupAll());
        rt.fn.TextTagSetVelocity(rt.fn.TextTagLastCreated(), 0.5, 90.0);
        rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, 2.0);
        (yield* rt.gen.Wait(2.5, rt.C.c_timeGame));
        rt.fn.libCamp_gf_SetStoryState(rt.C.libCamp_ge_StoryStateID_StoryStateTaurenOutHouseActivated, 1);
        rt.fn.SoundPlay(rt.fn.SoundLink("TUISecret", (-1)), rt.fn.PlayerGroupAll(), 100.0, 0.0);
        rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/F6B6EFD6"), 24, rt.fn.UnitGetPosition(rt.fn.UnitFromId(1167)), 1.0, true, false, rt.fn.PlayerGroupAll());
        rt.fn.TextTagSetVelocity(rt.fn.TextTagLastCreated(), 0.5, 90.0);
        rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, 2.0);
        rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1167), rt.fn.Order(rt.fn.AbilityCommand("TaurenOuthouseLiftoff", 0)), rt.C.c_orderQueueReplace);
      } else {
      }
      return true;
    }
    function gt_TaurenOuthouseLaunch_Init(): any {
      (gt_TaurenOuthouseLaunch = rt.fn.TriggerCreate("gt_TaurenOuthouseLaunch_Func"));
      rt.fn.TriggerEnable(gt_TaurenOuthouseLaunch, false);
      rt.fn.TriggerAddEventUnitClick(gt_TaurenOuthouseLaunch, rt.fn.UnitRefFromUnit(rt.fn.UnitFromId(1167)), rt.C.c_playerAny);
    }
    function* gt_CreateBunkerPingsandTooltips_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBridgeEast), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1)))) {
        rt.fn.TextTagShow(gv_bunkerBridgeEastTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBridgeEast));
        (gv_bunkerBridgeEastPing = rt.fn.libNtve_gf_ActorLastCreated());
        (gv_bunkerBridgeEastACTIVE = true);
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBridgeWest), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1)))) {
        rt.fn.TextTagShow(gv_bunkerBridgeWestTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBridgeWest));
        (gv_bunkerBridgeWestPing = rt.fn.libNtve_gf_ActorLastCreated());
        (gv_bunkerBridgeWestACTIVE = true);
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBaseEast), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1)))) {
        rt.fn.TextTagShow(gv_bunkerBaseEastTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBaseEast));
        (gv_bunkerBaseEastPing = rt.fn.libNtve_gf_ActorLastCreated());
        (gv_bunkerBaseEastACTIVE = true);
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBaseWest), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1)))) {
        rt.fn.TextTagShow(gv_bunkerBaseWestTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBaseWest));
        (gv_bunkerBaseWestPing = rt.fn.libNtve_gf_ActorLastCreated());
        (gv_bunkerBaseWestACTIVE = true);
      } else {
      }
      return true;
    }
    function gt_CreateBunkerPingsandTooltips_Init(): any {
      (gt_CreateBunkerPingsandTooltips = rt.fn.TriggerCreate("gt_CreateBunkerPingsandTooltips_Func"));
    }
    function* gt_ShowBunkerTextTags_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBridgeEast), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBridgeEastACTIVE, false)))) {
        (gv_bunkerBridgeEastACTIVE = true);
        rt.fn.TextTagShow(gv_bunkerBridgeEastTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBridgeEast));
        (gv_bunkerBridgeEastPing = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBridgeWest), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBridgeWestACTIVE, false)))) {
        (gv_bunkerBridgeWestACTIVE = true);
        rt.fn.TextTagShow(gv_bunkerBridgeWestTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBridgeWest));
        (gv_bunkerBridgeWestPing = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBaseEast), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBaseEastACTIVE, false)))) {
        (gv_bunkerBaseEastACTIVE = true);
        rt.fn.TextTagShow(gv_bunkerBaseEastTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBaseEast));
        (gv_bunkerBaseEastPing = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      if ((((rt.eq(rt.fn.UnitIsAlive(gv_bunkerBaseWest), true)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBaseWestACTIVE, false)))) {
        (gv_bunkerBaseWestACTIVE = true);
        rt.fn.TextTagShow(gv_bunkerBaseWestTextTag, rt.fn.PlayerGroupAll(), true);
        rt.fn.libNtve_gf_CreateModelAtPoint("BriefingUnitSelect", rt.fn.UnitGetPosition(gv_bunkerBaseWest));
        (gv_bunkerBaseWestPing = rt.fn.libNtve_gf_ActorLastCreated());
      } else {
      }
      return true;
    }
    function gt_ShowBunkerTextTags_Init(): any {
      (gt_ShowBunkerTextTags = rt.fn.TriggerCreate("gt_ShowBunkerTextTags_Func"));
      rt.fn.TriggerEnable(gt_ShowBunkerTextTags, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_ShowBunkerTextTags, 0.5, rt.C.c_timeGame);
    }
    function* gt_RemoveBunkerTextTags_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Bunker"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((((!rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBridgeEastACTIVE, true)))) {
        (gv_bunkerBridgeEastACTIVE = false);
        rt.fn.TextTagShow(gv_bunkerBridgeEastTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeEastPing);
      } else {
      }
      if ((((!rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBridgeWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBridgeWestACTIVE, true)))) {
        (gv_bunkerBridgeWestACTIVE = false);
        rt.fn.TextTagShow(gv_bunkerBridgeWestTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeWestPing);
      } else {
      }
      if ((((!rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseEast), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBaseEastACTIVE, true)))) {
        (gv_bunkerBaseEastACTIVE = false);
        rt.fn.TextTagShow(gv_bunkerBaseEastTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBaseEastPing);
      } else {
      }
      if ((((!rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitCargoGroup(gv_bunkerBaseWest), rt.C.c_unitCountAlive), 0))) && (rt.eq(gv_bunkerBaseWestACTIVE, true)))) {
        (gv_bunkerBaseWestACTIVE = false);
        rt.fn.TextTagShow(gv_bunkerBaseWestTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBaseWestPing);
      } else {
      }
      return true;
    }
    function gt_RemoveBunkerTextTags_Init(): any {
      (gt_RemoveBunkerTextTags = rt.fn.TriggerCreate("gt_RemoveBunkerTextTags_Func"));
      rt.fn.TriggerAddEventUnitCargo(gt_RemoveBunkerTextTags, null, true);
    }
    function* gt_RemoveBunkerTextTagSalvagedorDead_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Bunker"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.EventUnit(), gv_bunkerBridgeEast))) {
        rt.fn.TextTagShow(gv_bunkerBridgeEastTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeEastPing);
      } else {
      }
      if ((rt.eq(rt.fn.EventUnit(), gv_bunkerBridgeWest))) {
        rt.fn.TextTagShow(gv_bunkerBridgeWestTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeWestPing);
      } else {
      }
      if ((rt.eq(rt.fn.EventUnit(), gv_bunkerBaseEast))) {
        rt.fn.TextTagShow(gv_bunkerBaseEastTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBaseEastPing);
      } else {
      }
      if ((rt.eq(rt.fn.EventUnit(), gv_bunkerBaseWest))) {
        rt.fn.TextTagShow(gv_bunkerBaseWestTextTag, rt.fn.PlayerGroupAll(), false);
        rt.fn.libNtve_gf_KillModel(gv_bunkerBaseWestPing);
      } else {
      }
      return true;
    }
    function gt_RemoveBunkerTextTagSalvagedorDead_Init(): any {
      (gt_RemoveBunkerTextTagSalvagedorDead = rt.fn.TriggerCreate("gt_RemoveBunkerTextTagSalvagedorDead_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_RemoveBunkerTextTagSalvagedorDead, null);
      rt.fn.TriggerAddEventUnitAbility(gt_RemoveBunkerTextTagSalvagedorDead, null, rt.fn.AbilityCommand("SalvageBunker", 0), rt.C.c_unitAbilStageComplete, false);
    }
    function* gt_CreateUnitTooltips_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitSetInfoText(rt.fn.UnitFromId(258), rt.fn.StringExternal("Param/Value/6341641B"), rt.fn.StringToText(""), rt.fn.StringToText(""));
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("MissileTurret", gv_pLAYER01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringToText(""), rt.fn.StringExternal("Param/Value/B8ACA28F"), rt.fn.StringExternal("Param/Value/46206E52"));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
        }
        rt.fn.UnitGroupLoopEnd();
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("EngineeringBay", gv_pLAYER01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringExternal("Param/Value/92EF22E3"), rt.fn.StringExternal("Param/Value/1EDE9CD3"), rt.fn.StringExternal("Param/Value/53895D62"));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
        }
        rt.fn.UnitGroupLoopEnd();
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Bunker", gv_pLAYER01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
          rt.fn.UnitSetInfoText(rt.fn.UnitGroupLoopCurrent(), rt.fn.StringExternal("Param/Value/219771E3"), rt.fn.StringToText(""), rt.fn.StringToText(""));
          rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
        }
        rt.fn.UnitGroupLoopEnd();
      } else {
      }
      return true;
    }
    function gt_CreateUnitTooltips_Init(): any {
      (gt_CreateUnitTooltips = rt.fn.TriggerCreate("gt_CreateUnitTooltips_Func"));
    }
    function* gt_NewStructureBuilt_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto66902994_val: any = "";
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER01_USER))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (auto66902994_val = rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()));
      if (rt.eq(auto66902994_val, "MissileTurret")) {
        if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
          rt.fn.UnitSetInfoText(rt.fn.EventUnitProgressUnit(), rt.fn.StringToText(""), rt.fn.StringExternal("Param/Value/85796E57"), rt.fn.StringExternal("Param/Value/73E2F5FA"));
          rt.fn.UnitSetState(rt.fn.EventUnitProgressUnit(), rt.C.c_unitStateTooltipable, true);
        } else {
        }
      } else {
        if (rt.eq(auto66902994_val, "EngineeringBay")) {
          if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
            rt.fn.UnitSetInfoText(rt.fn.EventUnitProgressUnit(), rt.fn.StringExternal("Param/Value/375DF249"), rt.fn.StringExternal("Param/Value/D4649464"), rt.fn.StringExternal("Param/Value/1E2D895D"));
            rt.fn.UnitSetState(rt.fn.EventUnitProgressUnit(), rt.C.c_unitStateTooltipable, true);
          } else {
          }
        } else {
          if (rt.eq(auto66902994_val, "Bunker")) {
            if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
              rt.fn.UnitSetInfoText(rt.fn.EventUnitProgressUnit(), rt.fn.StringExternal("Param/Value/1BEEEE4F"), rt.fn.StringToText(""), rt.fn.StringToText(""));
              rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, true);
            } else {
            }
          } else {
          }
        }
      }
      return true;
    }
    function gt_NewStructureBuilt_Init(): any {
      (gt_NewStructureBuilt = rt.fn.TriggerCreate("gt_NewStructureBuilt_Func"));
      rt.fn.TriggerAddEventUnitConstructProgress(gt_NewStructureBuilt, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_StrandedRebelMarinesTiming_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(210.0, 130.0, 130.0, 130.0), rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_RebelMarines01Intro, true, false);
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(230.0, 220.0, 220.0, 220.0), rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_RebelMarines02Intro, true, false);
      (yield* rt.gen.Wait(305.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_RebelMarines03Intro, true, false);
      return true;
    }
    function gt_StrandedRebelMarinesTiming_Init(): any {
      (gt_StrandedRebelMarinesTiming = rt.fn.TriggerCreate("gt_StrandedRebelMarinesTiming_Func"));
    }
    function* gt_RebelMarines01Intro_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_dropship: any = null;
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_ShowHideUnit(gv_rebelMarinesBeacon01, true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(499));
      rt.fn.UnitGroupAdd(gv_rebelMarines01, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(392)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(499));
      rt.fn.UnitGroupAdd(gv_rebelMarines01, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(395)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(499));
      rt.fn.UnitGroupAdd(gv_rebelMarines01, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(409)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(499));
      rt.fn.UnitGroupAdd(gv_rebelMarines01, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(410)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(499));
      rt.fn.UnitGroupAdd(gv_rebelMarines01, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(498)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines01);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_ShareVisionofUnit(rt.fn.UnitGroupLoopCurrent(), true, gv_pLAYER01_USER);
        rt.fn.libNtve_gf_MakeUnitFacePoint(rt.fn.UnitGroupLoopCurrent(), rt.fn.RegionGetCenter(rt.fn.RegionFromId(72)), 0.0);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerEnable(gt_RebelMarines01Rescued, true);
      rt.fn.TriggerEnable(gt_RebelMarines01Dead, true);
      (yield* rt.TriggerExecuteWait(gt_TransmissionRebelMarines01MaydayQ, true, true));
      if (((rt.eq(gv_rebelMarinesFound01, false)) && (rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(gv_rebelMarines01), false)))) {
        rt.fn.MinimapPing(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), rt.fn.RegionGetCenter(rt.fn.RegionFromId(72)), 6.0, rt.fn.Color(100.00, 100.00, 0.00));
        rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/DC769176"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(72)));
        rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), "PingObjective", rt.fn.RegionGetCenter(rt.fn.RegionFromId(72)), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
        (gv_rebelMarinesPing1 = rt.fn.PingLastCreated());
        rt.fn.PingSetScale(gv_rebelMarinesPing1, 0.85);
        rt.fn.PingSetTooltip(gv_rebelMarinesPing1, rt.fn.StringExternal("Param/Value/51615F10"));
      } else {
      }
      return true;
    }
    function gt_RebelMarines01Intro_Init(): any {
      (gt_RebelMarines01Intro = rt.fn.TriggerCreate("gt_RebelMarines01Intro_Func"));
    }
    function* gt_RebelMarines02Intro_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_ShowHideUnit(gv_rebelMarinesBeacon02, true);
      rt.fn.UnitSetState(rt.fn.UnitFromId(795), rt.C.c_unitStateTargetable, true);
      rt.fn.UnitSetState(rt.fn.UnitFromId(796), rt.C.c_unitStateTargetable, true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Medic", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(903));
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitLastCreated(), rt.C.c_unitPropEnergyPercent, 100.0);
      rt.fn.UnitGroupAdd(gv_rebelMarines02, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1149)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(904));
      rt.fn.UnitGroupAdd(gv_rebelMarines02, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(709)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(903));
      rt.fn.UnitGroupAdd(gv_rebelMarines02, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(901)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(904));
      rt.fn.UnitGroupAdd(gv_rebelMarines02, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(902)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines02);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_ShareVisionofUnit(rt.fn.UnitGroupLoopCurrent(), true, gv_pLAYER01_USER);
        rt.fn.libNtve_gf_MakeUnitFacePoint(rt.fn.UnitGroupLoopCurrent(), rt.fn.RegionGetCenter(rt.fn.RegionFromId(3)), 0.0);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerEnable(gt_RebelMarines02Rescued, true);
      rt.fn.TriggerEnable(gt_RebelMarines02Dead, true);
      (yield* rt.TriggerExecuteWait(gt_TransmissionRebelMarines02MaydayQ, true, true));
      if (((rt.eq(gv_rebelMarinesFound02, false)) && (rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(gv_rebelMarines02), false)))) {
        rt.fn.MinimapPing(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), rt.fn.RegionGetCenter(rt.fn.RegionFromId(3)), 6.0, rt.fn.Color(100.00, 100.00, 0.00));
        rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/14F8338E"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(3)));
        rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), "PingObjective", rt.fn.RegionGetCenter(rt.fn.RegionFromId(3)), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
        (gv_rebelMarinesPing2 = rt.fn.PingLastCreated());
        rt.fn.PingSetScale(gv_rebelMarinesPing2, 0.85);
        rt.fn.PingSetTooltip(gv_rebelMarinesPing2, rt.fn.StringExternal("Param/Value/4FB8BA12"));
      } else {
      }
      return true;
    }
    function gt_RebelMarines02Intro_Init(): any {
      (gt_RebelMarines02Intro = rt.fn.TriggerCreate("gt_RebelMarines02Intro_Func"));
    }
    function* gt_RebelMarines03Intro_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_dropship: any = null;
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.libNtve_gf_ShowHideUnit(gv_rebelMarinesBeacon03, true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(246)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(307)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(322)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(347)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(343)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Medic", 0, gv_pLAYER06_REBELS, rt.fn.PointFromId(215));
      rt.fn.UnitSetPropertyFixed(rt.fn.UnitLastCreated(), rt.C.c_unitPropEnergyPercent, 100.0);
      rt.fn.UnitGroupAdd(gv_rebelMarines03, rt.fn.UnitLastCreated());
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(348)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(2.5, rt.C.c_timeGame));
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines03);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_ShareVisionofUnit(rt.fn.UnitGroupLoopCurrent(), true, gv_pLAYER01_USER);
        rt.fn.libNtve_gf_MakeUnitFacePoint(rt.fn.UnitGroupLoopCurrent(), rt.fn.RegionGetCenter(rt.fn.RegionFromId(71)), 0.0);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerEnable(gt_RebelMarines03Rescued, true);
      rt.fn.TriggerEnable(gt_RebelMarines03Dead, true);
      (yield* rt.TriggerExecuteWait(gt_TransmissionRebelMarines03MaydayQ, true, true));
      if (((rt.eq(gv_rebelMarinesFound03, false)) && (rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(gv_rebelMarines03), false)))) {
        rt.fn.MinimapPing(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), rt.fn.RegionGetCenter(rt.fn.RegionFromId(71)), 6.0, rt.fn.Color(100.00, 100.00, 0.00));
        rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/CAB93CB5"), null, rt.fn.RegionGetCenter(rt.fn.RegionFromId(71)));
        rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupSingle(gv_pLAYER01_USER), "PingObjective", rt.fn.RegionGetCenter(rt.fn.RegionFromId(71)), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
        (gv_rebelMarinesPing3 = rt.fn.PingLastCreated());
        rt.fn.PingSetScale(gv_rebelMarinesPing3, 0.85);
        rt.fn.PingSetTooltip(gv_rebelMarinesPing3, rt.fn.StringExternal("Param/Value/474B29B5"));
      } else {
      }
      return true;
    }
    function gt_RebelMarines03Intro_Init(): any {
      (gt_RebelMarines03Intro = rt.fn.TriggerCreate("gt_RebelMarines03Intro_Func"));
    }
    function* gt_RebelMarines01Rescued_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER01_USER, rt.fn.RegionFromId(72), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_RebelMarines01Dead, false);
      (gv_rebelFightersRescued += 1);
      (gv_rebelMarinesFound01 = true);
      rt.fn.PingDestroy(gv_rebelMarinesPing1);
      rt.fn.UnitKill(gv_rebelMarinesBeacon01);
      rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
      rt.fn.ObjectiveSetName(gv_objectiveRescue, ((((rt.fn.StringExternal("Param/Value/28341DB3") + rt.fn.IntToText(gv_rebelFightersRescued)) + rt.fn.StringExternal("Param/Value/5A139B4F")) + rt.fn.StringExternal("Param/Value/88CFB03A"))));
      rt.fn.TriggerExecute(gt_TransmissionRebelMarines01RescuedQ, true, false);
      if ((rt.eq(gv_rebelFightersRescued, 3))) {
        rt.fn.TriggerExecute(gt_ObjectiveRescueComplete, true, false);
      } else {
      }
      return true;
    }
    function gt_RebelMarines01Rescued_Init(): any {
      (gt_RebelMarines01Rescued = rt.fn.TriggerCreate("gt_RebelMarines01Rescued_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines01Rescued, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelMarines01Rescued, 0.5, rt.C.c_timeGame);
    }
    function* gt_RebelMarines02Rescued_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER01_USER, rt.fn.RegionFromId(3), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_RebelMarines02Dead, false);
      (gv_rebelFightersRescued += 1);
      (gv_rebelMarinesFound02 = true);
      rt.fn.PingDestroy(gv_rebelMarinesPing2);
      rt.fn.UnitKill(gv_rebelMarinesBeacon02);
      rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
      rt.fn.ObjectiveSetName(gv_objectiveRescue, ((((rt.fn.StringExternal("Param/Value/66738ACE") + rt.fn.IntToText(gv_rebelFightersRescued)) + rt.fn.StringExternal("Param/Value/DBBC8F23")) + rt.fn.StringExternal("Param/Value/85B6A1D8"))));
      rt.fn.TriggerExecute(gt_TransmissionRebelMarines02RescuedQ, true, false);
      if ((rt.eq(gv_rebelFightersRescued, 3))) {
        rt.fn.TriggerExecute(gt_ObjectiveRescueComplete, true, false);
      } else {
      }
      return true;
    }
    function gt_RebelMarines02Rescued_Init(): any {
      (gt_RebelMarines02Rescued = rt.fn.TriggerCreate("gt_RebelMarines02Rescued_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines02Rescued, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelMarines02Rescued, 0.5, rt.C.c_timeGame);
    }
    function* gt_RebelMarines03Rescued_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER01_USER, rt.fn.RegionFromId(71), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_RebelMarines03Dead, false);
      (gv_rebelFightersRescued += 1);
      (gv_rebelMarinesFound03 = true);
      rt.fn.PingDestroy(gv_rebelMarinesPing3);
      rt.fn.UnitKill(gv_rebelMarinesBeacon03);
      rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
      rt.fn.ObjectiveSetName(gv_objectiveRescue, ((((rt.fn.StringExternal("Param/Value/7B12E251") + rt.fn.IntToText(gv_rebelFightersRescued)) + rt.fn.StringExternal("Param/Value/F88EB373")) + rt.fn.StringExternal("Param/Value/DE63FD4D"))));
      rt.fn.TriggerExecute(gt_TransmissionRebelMarines03RescuedQ, true, false);
      if ((rt.eq(gv_rebelFightersRescued, 3))) {
        rt.fn.TriggerExecute(gt_ObjectiveRescueComplete, true, false);
      } else {
      }
      return true;
    }
    function gt_RebelMarines03Rescued_Init(): any {
      (gt_RebelMarines03Rescued = rt.fn.TriggerCreate("gt_RebelMarines03Rescued_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines03Rescued, false);
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelMarines03Rescued, 0.5, rt.C.c_timeGame);
    }
    function* gt_RebelMarines01Dead_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
        if ((!((rt.eq(rt.fn.UnitGroupCount(gv_rebelMarines01, rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.PingDestroy(gv_rebelMarinesPing1);
      rt.fn.UnitKill(gv_rebelMarinesBeacon01);
      rt.fn.TriggerEnable(gt_RebelMarines01Rescued, false);
      rt.fn.TriggerExecute(gt_ObjectiveRescueFailed, true, false);
      return true;
    }
    function gt_RebelMarines01Dead_Init(): any {
      (gt_RebelMarines01Dead = rt.fn.TriggerCreate("gt_RebelMarines01Dead_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines01Dead, false);
      rt.fn.TriggerAddEventUnitDied(gt_RebelMarines01Dead, null);
    }
    function* gt_RebelMarines02Dead_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
        if ((!((rt.eq(rt.fn.UnitGroupCount(gv_rebelMarines02, rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.PingDestroy(gv_rebelMarinesPing2);
      rt.fn.UnitKill(gv_rebelMarinesBeacon02);
      rt.fn.TriggerEnable(gt_RebelMarines02Rescued, false);
      rt.fn.TriggerExecute(gt_ObjectiveRescueFailed, true, false);
      return true;
    }
    function gt_RebelMarines02Dead_Init(): any {
      (gt_RebelMarines02Dead = rt.fn.TriggerCreate("gt_RebelMarines02Dead_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines02Dead, false);
      rt.fn.TriggerAddEventUnitDied(gt_RebelMarines02Dead, null);
    }
    function* gt_RebelMarines03Dead_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
        if ((!((rt.eq(rt.fn.UnitGroupCount(gv_rebelMarines03, rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.PingDestroy(gv_rebelMarinesPing3);
      rt.fn.UnitKill(gv_rebelMarinesBeacon03);
      rt.fn.TriggerEnable(gt_RebelMarines03Rescued, false);
      rt.fn.TriggerExecute(gt_ObjectiveRescueFailed, true, false);
      return true;
    }
    function gt_RebelMarines03Dead_Init(): any {
      (gt_RebelMarines03Dead = rt.fn.TriggerCreate("gt_RebelMarines03Dead_Func"));
      rt.fn.TriggerEnable(gt_RebelMarines03Dead, false);
      rt.fn.TriggerAddEventUnitDied(gt_RebelMarines03Dead, null);
    }
    function* gt_StartTimers_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TimerStart(gv_zergFirstAttackWaveTimer, rt.fn.libNtve_gf_DifficultyValueFixed(150.0, 70.0, 70.0, 70.0), false, rt.C.c_timeGame);
      rt.fn.TimerStart(gv_evacuationTimer, ((gv_sURVIVETIME * 60.0)), false, rt.C.c_timeGame);
      rt.fn.TimerStart(gv_tenMinuteWarning, ((((gv_sURVIVETIME - 10.0)) * 60.0)), false, rt.C.c_timeGame);
      rt.fn.TimerStart(gv_fiveMinuteWarning, ((((gv_sURVIVETIME - 5.0)) * 60.0)), false, rt.C.c_timeGame);
      rt.fn.TimerStart(gv_twoMinuteWarning, ((((gv_sURVIVETIME - 2.0)) * 60.0)), false, rt.C.c_timeGame);
      rt.fn.TimerStart(gv_oneMinuteWarning, ((((gv_sURVIVETIME - 1.0)) * 60.0)), false, rt.C.c_timeGame);
      rt.fn.TimerWindowCreate(gv_evacuationTimer, rt.fn.StringExternal("Param/Value/4B8241F4"), true, false);
      (gv_evacuationTimerWindow = rt.fn.TimerWindowLastCreated());
      rt.fn.TimerWindowSetFormat(gv_evacuationTimerWindow, rt.fn.StringToText("<min2/>:<sec2/>"));
      rt.fn.TimerWindowSetColor(gv_evacuationTimerWindow, rt.C.c_timerWindowColorTime, rt.fn.Color(0.00, 100.00, 0.00), 0.0);
      return true;
    }
    function gt_StartTimers_Init(): any {
      (gt_StartTimers = rt.fn.TriggerCreate("gt_StartTimers_Func"));
    }
    function* gt_StartAI_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AICampaignStart(gv_pLAYER02_ZERG);
      rt.fn.AICampaignStart(gv_pLAYER03_ZERG);
      rt.fn.AICampaignStart(gv_pLAYER04_ZERG);
      rt.fn.TriggerExecute(gt_AttackWavesRedZergP02, true, false);
      rt.fn.TriggerExecute(gt_AttackWavesTealZergP03, true, false);
      rt.fn.TriggerExecute(gt_AttackWavesPurpleZergP04, true, false);
      rt.fn.TriggerExecute(gt_AIResearchHard, true, false);
      rt.fn.TriggerExecute(gt_AIResearchInsane, true, false);
      return true;
    }
    function gt_StartAI_Init(): any {
      (gt_StartAI = rt.fn.TriggerCreate("gt_StartAI_Func"));
    }
    function* gt_StartFirstZergWaveSpecial_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_point: any = null;
      let lv_bunkersLoaded: any = false;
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
      (lv_point = rt.fn.RegionGetCenter(rt.fn.RegionFromId(28)));
      (gv_nydusWormP03 = rt.fn.UnitFromId(548));
      if ((rt.eq(rt.fn.UnitIsAlive(gv_nydusWormP03), false))) {
        if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(lv_point, 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
          rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
        } else {
        }
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "NydusCanal", 0, gv_pLAYER03_ZERG, lv_point);
        (gv_nydusWormP03 = rt.fn.UnitLastCreated());
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
        rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), gv_nydusWormP03, 0.0, 100.0, 0.0);
      } else {
      }
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_nydusWormP03), rt.C.c_animNameDefault, "Spell", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Unload", (-1)), rt.fn.PlayerGroupAll(), gv_nydusWormP03, 0.0, 100.0, 0.0);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER03_ZERG, rt.fn.UnitGetPosition(gv_nydusWormP03));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitFromId(366)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(363)), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeAI));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(2, "Zergling", 0, gv_pLAYER03_ZERG, rt.fn.UnitGetPosition(gv_nydusWormP03));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitFromId(855)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(363)), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeAI));
      (yield* gf_FirstZergWaveAttackP03(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 1), 2.0, "Zergling"));
      (yield* gf_FirstZergWaveAttackP03(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 1), rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Zergling", "Roach")));
      (yield* gf_FirstZergWaveAttackP03(1, 0.0, "Zergling"));
      (yield* gf_FirstZergWaveAttackP03(2, 1.0, "Zergling"));
      rt.fn.TriggerExecute(gt_AlertFirstZergWave, true, false);
      rt.fn.MinimapPing(rt.fn.PlayerGroupAll(), rt.fn.PointFromId(509), 6.0, rt.fn.Color(100.00, 0.00, 0.00));
      rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/F29197A1"), null, rt.fn.PointFromId(509));
      rt.fn.CameraPan(gv_pLAYER01_USER, rt.fn.PointFromId(326), 1.5, (-1), 20, false);
      (yield* gf_FirstZergWaveAttackP03(2, 2.0, "Zergling"));
      (yield* rt.gen.Wait(2.0, rt.C.c_timeAI));
      (yield* gf_FirstZergWaveAttackP03(2, 1.0, "Zergling"));
      (yield* gf_FirstZergWaveAttackP03(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 3, 1), 1.0, rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Zergling", "Hydralisk")));
      (yield* rt.gen.Wait(30.0, rt.C.c_timeAI));
      rt.fn.TriggerExecute(gt_TipRepairQ, true, false);
      return true;
    }
    function gt_StartFirstZergWaveSpecial_Init(): any {
      (gt_StartFirstZergWaveSpecial = rt.fn.TriggerCreate("gt_StartFirstZergWaveSpecial_Func"));
      rt.fn.TriggerAddEventTimer(gt_StartFirstZergWaveSpecial, gv_zergFirstAttackWaveTimer);
    }
    function* gt_AttackWavesRedZergP02_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto74461568_n: any = 0;
      let auto74461568_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIAttackWaveSetTargetPlayer(gv_pLAYER02_ZERG, rt.fn.PlayerGroupSingle(gv_pLAYER01_USER));
      rt.fn.AIAttackWaveSetGatherPoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(264));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(260.0, 180.0, 180.0, 180.0), rt.C.c_timeAI));
      rt.fn.TriggerExecute(gt_ZergP02EarlyNydusWave, true, false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(14, 14, 13, 13, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(1, 1, 2, 3, "Hydralisk");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, 230, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(14, 14, 16, 20, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 3, "Roach");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, 240, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(14, 14, 20, 22, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 2, "Roach");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 1, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, 250, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(18, 18, 17, 15, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(1, 1, 2, 1, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 1, "Roach");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 2, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, rt.fn.libNtve_gf_DifficultyValueInt(150, 180, 180, 180), true));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(30.0, 0.0, 0.0, 0.0), rt.C.c_timeAI));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(12, 12, 16, 20, "Zergling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, 140, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER02_ZERG, rt.fn.PointFromId(378), false);
      rt.fn.AIAttackWaveAddUnits4(8, 8, 17, 19, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(2, 2, 2, 2, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 1, "Roach");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 3, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER02_ZERG, rt.fn.libNtve_gf_DifficultyValueInt(145, 150, 150, 150), true));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(0.0, 75.0, 75.0, 75.0), rt.C.c_timeAI));
      (auto74461568_n = rt.fn.libNtve_gf_DifficultyValueInt(6, 8, 8, 8));
      for ((auto74461568_i = 1); (auto74461568_i <= auto74461568_n); (auto74461568_i += 1)) {
        if ((rt.eq(gv_gameOver, false))) {
          rt.fn.TriggerExecute(gt_ZergP02LateNydusWave, true, false);
          (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(25.0, 20.0, 20.0, 20.0), rt.C.c_timeAI));
        } else {
        }
      }
      return true;
    }
    function gt_AttackWavesRedZergP02_Init(): any {
      (gt_AttackWavesRedZergP02 = rt.fn.TriggerCreate("gt_AttackWavesRedZergP02_Func"));
    }
    function* gt_AttackWavesTealZergP03_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIAttackWaveSetTargetPlayer(gv_pLAYER03_ZERG, rt.fn.PlayerGroupSingle(gv_pLAYER01_USER));
      rt.fn.AIAttackWaveSetGatherPoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(261));
      rt.fn.TriggerExecute(gt_TransmissionTychusIncomingAirUnitsQ, true, false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(362), false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
      rt.fn.AIAttackWaveAddUnits4(0, 3, 4, 6, "Mutalisk");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 260, true));
      if ((rt.eq(((rt.fn.PlayerDifficulty(1) <= 2)), true))) {
        rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(361), false);
        rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
        rt.fn.AIAttackWaveAddUnits4(0, 3, 0, 0, "Mutalisk");
        (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 330, true));
      } else {
        if ((rt.eq((rt.eq(rt.fn.PlayerDifficulty(1), 3)), true))) {
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(594), false);
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
          rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 0, "Mutalisk");
          (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 330, true));
        } else {
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(594), false);
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
          rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 3, "Mutalisk");
          (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 330, false));
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(651), false);
          rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
          rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 4, "Mutalisk");
          (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 330, true));
        }
      }
      if ((rt.eq(((rt.fn.PlayerDifficulty(1) <= 2)), true))) {
        rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(360), false);
      } else {
        rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(651), false);
      }
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
      rt.fn.AIAttackWaveAddUnits4(0, 4, 3, 4, "Mutalisk");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 200, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(361), false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
      rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 4, "Mutalisk");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 200, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(362), false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER03_ZERG, rt.fn.PointFromId(363), false);
      rt.fn.AIAttackWaveAddUnits4(0, 5, 6, 8, "Mutalisk");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER03_ZERG, 310, true));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(50.0, 50.0, 30.0, 30.0), rt.C.c_timeAI));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 5, 0, 0), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(4)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 4, 2), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(62)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 4), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(63)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(15.0, 15.0, 25.0, 25.0), rt.C.c_timeAI));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 5, 4, 7), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(4)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(62)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 3, 2), "Mutalisk", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(63)));
      rt.fn.AISetGroupSuicide(rt.fn.UnitLastCreatedGroup(), true);
      return true;
    }
    function gt_AttackWavesTealZergP03_Init(): any {
      (gt_AttackWavesTealZergP03 = rt.fn.TriggerCreate("gt_AttackWavesTealZergP03_Func"));
    }
    function* gt_AttackWavesPurpleZergP04_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto24B82078_n: any = 0;
      let auto24B82078_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.AIAttackWaveSetTargetPlayer(gv_pLAYER04_ZERG, rt.fn.PlayerGroupSingle(gv_pLAYER01_USER));
      rt.fn.AIAttackWaveSetGatherPoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(257));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(400.0, 320.0, 320.0, 320.0), rt.C.c_timeAI));
      rt.fn.TriggerExecute(gt_ZergP04EarlyNydusWave, true, false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(15, 15, 26, 20, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(1, 1, 1, 0, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 5, "Roach");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 180, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(0, 0, 15, 25, "Zergling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 170, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(5, 5, 10, 8, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(2, 2, 2, 3, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 1, 2, "Roach");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 220, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(14, 14, 8, 4, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 0, "Roach");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 4, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 180, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(14, 14, 16, 20, "Zergling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 190, true));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(0, 0, 9, 12, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 1, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 3, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, 80, false));
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER04_ZERG, rt.fn.PointFromId(379), false);
      rt.fn.AIAttackWaveAddUnits4(20, 20, 22, 7, "Zergling");
      rt.fn.AIAttackWaveAddUnits4(1, 1, 0, 2, "Hydralisk");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 2, "Roach");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 2, "Baneling");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER04_ZERG, rt.fn.libNtve_gf_DifficultyValueInt(105, 140, 140, 140), true));
      (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(0.0, 45.0, 45.0, 45.0), rt.C.c_timeAI));
      (auto24B82078_n = rt.fn.libNtve_gf_DifficultyValueInt(6, 8, 8, 8));
      for ((auto24B82078_i = 1); (auto24B82078_i <= auto24B82078_n); (auto24B82078_i += 1)) {
        if ((rt.eq(gv_gameOver, false))) {
          rt.fn.TriggerExecute(gt_ZergP04LateNydusWave, true, false);
          (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(25.0, 20.0, 20.0, 20.0), rt.C.c_timeAI));
        } else {
        }
      }
      return true;
    }
    function gt_AttackWavesPurpleZergP04_Init(): any {
      (gt_AttackWavesPurpleZergP04 = rt.fn.TriggerCreate("gt_AttackWavesPurpleZergP04_Func"));
    }
    function* gt_AIResearchHard_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 0), 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(240.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMeleeWeaponsLevel1", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMissileWeaponsLevel1", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(210.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerWeaponsLevel1", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(330.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "zerglingmovementspeed", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "hydraliskspeed", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(180.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMeleeWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMissileWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "OrganicCarapace", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      return true;
    }
    function gt_AIResearchHard_Init(): any {
      (gt_AIResearchHard = rt.fn.TriggerCreate("gt_AIResearchHard_Func"));
    }
    function* gt_AIResearchInsane_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1), 1))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerGetExecCount(rt.fn.TriggerGetCurrent()), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(240.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMeleeWeaponsLevel1", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(210.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "zerglingmovementspeed", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "hydraliskspeed", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(330.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMeleeWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergFlyerArmorsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "CentrificalHooks", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      (yield* rt.gen.Wait(300.0, rt.C.c_timeAI));
      rt.fn.PlayerGroupLoopBegin(gv_zergPlayers);
      for (; (!rt.fn.PlayerGroupLoopDone()); rt.fn.PlayerGroupLoopStep()) {
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergMissileWeaponsLevel2", 1);
        rt.fn.TechTreeUpgradeAddLevel(rt.fn.PlayerGroupLoopCurrent(), "ZergGroundArmorsLevel2", 1);
      }
      rt.fn.PlayerGroupLoopEnd();
      return true;
    }
    function gt_AIResearchInsane_Init(): any {
      (gt_AIResearchInsane = rt.fn.TriggerCreate("gt_AIResearchInsane_Func"));
    }
    function* gt_ZergP02EarlyNydusWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_ReviveP02NydusWorm, true, false);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(3, 3, 3, 3), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 3), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Roach", "Roach"), gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 1), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Hydralisk", "Hydralisk", "Hydralisk"), gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 1), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      return true;
    }
    function gt_ZergP02EarlyNydusWave_Init(): any {
      (gt_ZergP02EarlyNydusWave = rt.fn.TriggerCreate("gt_ZergP02EarlyNydusWave_Func"));
    }
    function* gt_ZergP04EarlyNydusWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_ReviveP04NydusWorm, true, false);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(3, 3, 3, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Hydralisk", "Hydralisk", "Roach"), gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 1, 1), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 1), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 0.0));
      return true;
    }
    function gt_ZergP04EarlyNydusWave_Init(): any {
      (gt_ZergP04EarlyNydusWave = rt.fn.TriggerCreate("gt_ZergP04EarlyNydusWave_Func"));
    }
    function* gt_ZergP02LateNydusWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_ReviveP02NydusWorm, true, false);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 3, 3, 4), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 2, 2, 3), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(3, 3, 3, 4), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 1, 1), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Roach", "Baneling"), gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 2, 3, 3), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 1), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), "Hydralisk", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 3, 1), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 2.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 3), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 1), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Hydralisk", "Roach"), gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 1, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 1.0));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), "Zergling", gv_pLAYER02_ZERG, gv_nydusWormP02, 0.0));
      return true;
    }
    function gt_ZergP02LateNydusWave_Init(): any {
      (gt_ZergP02LateNydusWave = rt.fn.TriggerCreate("gt_ZergP02LateNydusWave_Func"));
    }
    function* gt_ZergP04LateNydusWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_ReviveP04NydusWorm, true, false);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 3, 3, 4), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 3, 3, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP02West(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 1, 1), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Roach", "Baneling"), gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 3, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 2, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 2), "Hydralisk", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 3, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 2.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 2, 3), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 1, 1), rt.fn.libNtve_gf_DifficultyValueUnitType("Zergling", "Zergling", "Hydralisk", "Roach"), gv_pLAYER04_ZERG, gv_nydusWormP04, 1.0));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(2, 2, 1, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, rt.fn.libNtve_gf_DifficultyValueFixed(1.5, 1.0, 1.0, 1.0)));
      (yield* gf_SpawnNydusUnitsP04East(rt.fn.libNtve_gf_DifficultyValueInt(1, 2, 1, 2), "Zergling", gv_pLAYER04_ZERG, gv_nydusWormP04, 0.0));
      return true;
    }
    function gt_ZergP04LateNydusWave_Init(): any {
      (gt_ZergP04LateNydusWave = rt.fn.TriggerCreate("gt_ZergP04LateNydusWave_Func"));
    }
    function* gt_ZergP02EndGameNydusWorms_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(32)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(32)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(33)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(33)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(34)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(34)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      return true;
    }
    function gt_ZergP02EndGameNydusWorms_Init(): any {
      (gt_ZergP02EndGameNydusWorms = rt.fn.TriggerCreate("gt_ZergP02EndGameNydusWorms_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergP02EndGameNydusWorms, gv_oneMinuteWarning);
    }
    function* gt_ZergP03EndGameNydusWorms_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(35)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(35)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(36)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(36)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(37)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(37)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(38)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER03_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(38)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      return true;
    }
    function gt_ZergP03EndGameNydusWorms_Init(): any {
      (gt_ZergP03EndGameNydusWorms = rt.fn.TriggerCreate("gt_ZergP03EndGameNydusWorms_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergP03EndGameNydusWorms, gv_oneMinuteWarning);
    }
    function* gt_ZergP04EndGameNydusWorms_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(39)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER04_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(39)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(46)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER04_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(46)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(49)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER04_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(49)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(53)), 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER04_ZERG, rt.fn.RegionGetCenter(rt.fn.RegionFromId(53)));
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), rt.fn.UnitLastCreated(), 0.0, 100.0, 0.0);
      return true;
    }
    function gt_ZergP04EndGameNydusWorms_Init(): any {
      (gt_ZergP04EndGameNydusWorms = rt.fn.TriggerCreate("gt_ZergP04EndGameNydusWorms_Func"));
      rt.fn.TriggerAddEventTimer(gt_ZergP04EndGameNydusWorms, gv_oneMinuteWarning);
    }
    function* gt_ReviveP02NydusWorm_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_point: any = null;
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_nydusWormP02), false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (lv_point = rt.fn.RegionGetCenter(rt.fn.RegionFromId(22)));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(lv_point, 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, lv_point);
      (gv_nydusWormP02 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_nydusWormP02), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), gv_nydusWormP02, 0.0, 100.0, 0.0);
      return true;
    }
    function gt_ReviveP02NydusWorm_Init(): any {
      (gt_ReviveP02NydusWorm = rt.fn.TriggerCreate("gt_ReviveP02NydusWorm_Func"));
    }
    function* gt_ReviveP04NydusWorm_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_point: any = null;
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_nydusWormP04), false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (lv_point = rt.fn.RegionGetCenter(rt.fn.RegionFromId(29)));
      if (((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(lv_point, 10.0), rt.fn.CameraGetTarget(gv_pLAYER01_USER)), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      } else {
      }
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER04_ZERG, lv_point);
      (gv_nydusWormP04 = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_nydusWormP04), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), gv_nydusWormP04, 0.0, 100.0, 0.0);
      return true;
    }
    function gt_ReviveP04NydusWorm_Init(): any {
      (gt_ReviveP04NydusWorm = rt.fn.TriggerCreate("gt_ReviveP04NydusWorm_Func"));
    }
    function* gt_AIGiveMinerals_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.PlayerGetPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropMinerals) < 1000))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.PlayerModifyPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropMinerals, rt.C.c_playerPropOperAdd, 2000);
      return true;
    }
    function gt_AIGiveMinerals_Init(): any {
      (gt_AIGiveMinerals = rt.fn.TriggerCreate("gt_AIGiveMinerals_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveMinerals, gv_pLAYER02_ZERG, rt.C.c_playerPropMinerals);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveMinerals, gv_pLAYER03_ZERG, rt.C.c_playerPropMinerals);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveMinerals, gv_pLAYER04_ZERG, rt.C.c_playerPropMinerals);
    }
    function* gt_AIGiveGas_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.PlayerGetPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropVespene) < 1000))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.PlayerModifyPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropVespene, rt.C.c_playerPropOperAdd, 2000);
      return true;
    }
    function gt_AIGiveGas_Init(): any {
      (gt_AIGiveGas = rt.fn.TriggerCreate("gt_AIGiveGas_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveGas, gv_pLAYER02_ZERG, rt.C.c_playerPropVespene);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveGas, gv_pLAYER03_ZERG, rt.C.c_playerPropVespene);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGiveGas, gv_pLAYER04_ZERG, rt.C.c_playerPropVespene);
    }
    function* gt_PlayerIsInCombat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER01_USER)) || (rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitTarget()), gv_pLAYER01_USER))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_inCombatIndicator = 4);
      return true;
    }
    function gt_PlayerIsInCombat_Init(): any {
      (gt_PlayerIsInCombat = rt.fn.TriggerCreate("gt_PlayerIsInCombat_Func"));
      rt.fn.TriggerAddEventUnitStartedAttack(gt_PlayerIsInCombat, null);
    }
    function* gt_PlayerIsInCombatIndicatorDiminish_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if (((gv_inCombatIndicator > 0))) {
        (gv_inCombatIndicator = ((gv_inCombatIndicator - 1)));
      } else {
      }
      return true;
    }
    function gt_PlayerIsInCombatIndicatorDiminish_Init(): any {
      (gt_PlayerIsInCombatIndicatorDiminish = rt.fn.TriggerCreate("gt_PlayerIsInCombatIndicatorDiminish_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_PlayerIsInCombatIndicatorDiminish, 1.0, rt.C.c_timeGame);
    }
    function* gt_TransmissionCallForRetreatQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_triggeredPoint: any = null;
      if (testConds) {
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Bunker"))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("Bunker", gv_pLAYER01_USER, rt.fn.RegionFromId(56), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (lv_triggeredPoint = rt.fn.UnitGetPosition(rt.fn.EventUnit()));
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/2365FCD3"), null, lv_triggeredPoint);
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Tychus00009", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionCallForRetreatQ_Init(): any {
      (gt_TransmissionCallForRetreatQ = rt.fn.TriggerCreate("gt_TransmissionCallForRetreatQ_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_TransmissionCallForRetreatQ, null);
    }
    function* gt_TransmissionFirstZergWaveIncomingQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine100008", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionFirstZergWaveIncomingQ_Init(): any {
      (gt_TransmissionFirstZergWaveIncomingQ = rt.fn.TriggerCreate("gt_TransmissionFirstZergWaveIncomingQ_Func"));
    }
    function* gt_TransmissionTychusIncomingAirUnitsQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(220.0, rt.C.c_timeGame));
      if ((((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1)) && (rt.eq(gv_gameOver, false))) && (rt.eq(gv_inCinematic, false)))) {
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Tychus00013", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
        rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicMain3", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
        rt.fn.TriggerQueueExit();
      } else {
      }
      return true;
    }
    function gt_TransmissionTychusIncomingAirUnitsQ_Init(): any {
      (gt_TransmissionTychusIncomingAirUnitsQ = rt.fn.TriggerCreate("gt_TransmissionTychusIncomingAirUnitsQ_Func"));
    }
    function* gt_TransmissionRebelMarines01MaydayQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.TriggerGetExecCount(gt_RebelMarines01Rescued), 0))) {
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine700003", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
        rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
        rt.fn.TriggerQueueExit();
      } else {
      }
      return true;
    }
    function gt_TransmissionRebelMarines01MaydayQ_Init(): any {
      (gt_TransmissionRebelMarines01MaydayQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines01MaydayQ_Func"));
    }
    function* gt_TransmissionRebelMarines02MaydayQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.TriggerGetExecCount(gt_RebelMarines02Rescued), 0))) {
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine800001", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
        rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
        rt.fn.TriggerQueueExit();
      } else {
      }
      return true;
    }
    function gt_TransmissionRebelMarines02MaydayQ_Init(): any {
      (gt_TransmissionRebelMarines02MaydayQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines02MaydayQ_Func"));
    }
    function* gt_TransmissionRebelMarines03MaydayQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.TriggerGetExecCount(gt_RebelMarines03Rescued), 0))) {
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine500005", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
        rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
        rt.fn.TriggerQueueExit();
      } else {
      }
      return true;
    }
    function gt_TransmissionRebelMarines03MaydayQ_Init(): any {
      (gt_TransmissionRebelMarines03MaydayQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines03MaydayQ_Func"));
    }
    function* gt_TransmissionRebelMarines01RescuedQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines01);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_RescueUnit(rt.fn.UnitGroupLoopCurrent(), gv_pLAYER01_USER, true);
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.UIAlertUnit("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/252F3104"), null, gv_rebelMarinesBeacon01);
      rt.fn.UnitGroupClear(gv_rebelMarines01);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine700004", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionRebelMarines01RescuedQ_Init(): any {
      (gt_TransmissionRebelMarines01RescuedQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines01RescuedQ_Func"));
    }
    function* gt_TransmissionRebelMarines02RescuedQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines02);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_RescueUnit(rt.fn.UnitGroupLoopCurrent(), gv_pLAYER01_USER, true);
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.UIAlertUnit("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/28F3F94C"), null, gv_rebelMarinesBeacon02);
      rt.fn.UnitGroupClear(gv_rebelMarines02);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine800002", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionRebelMarines02RescuedQ_Init(): any {
      (gt_TransmissionRebelMarines02RescuedQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines02RescuedQ_Func"));
    }
    function* gt_TransmissionRebelMarines03RescuedQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.UnitGroupLoopBegin(gv_rebelMarines03);
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_RescueUnit(rt.fn.UnitGroupLoopCurrent(), gv_pLAYER01_USER, true);
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.UIAlertUnit("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/6FEBAEC8"), null, gv_rebelMarinesBeacon03);
      rt.fn.UnitGroupClear(gv_rebelMarines03);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Marine500016", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionRebelMarines03RescuedQ_Init(): any {
      (gt_TransmissionRebelMarines03RescuedQ = rt.fn.TriggerCreate("gt_TransmissionRebelMarines03RescuedQ_Func"));
    }
    function* gt_Transmission10MinuteWarningQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Raynor00019", (-1)), rt.C.c_transmissionDurationAdd, 1.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateMissionAutosavePoint(rt.fn.StringExternal("Param/Value/C95BAC98"));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_Transmission10MinuteWarningQ_Init(): any {
      (gt_Transmission10MinuteWarningQ = rt.fn.TriggerCreate("gt_Transmission10MinuteWarningQ_Func"));
      rt.fn.TriggerAddEventTimer(gt_Transmission10MinuteWarningQ, gv_tenMinuteWarning);
    }
    function* gt_Transmission5MinuteWarningQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Raynor00017", (-1)), rt.C.c_transmissionDurationAdd, 1.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateMissionAutosavePoint(rt.fn.StringExternal("Param/Value/6C654A08"));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_Transmission5MinuteWarningQ_Init(): any {
      (gt_Transmission5MinuteWarningQ = rt.fn.TriggerCreate("gt_Transmission5MinuteWarningQ_Func"));
      rt.fn.TriggerAddEventTimer(gt_Transmission5MinuteWarningQ, gv_fiveMinuteWarning);
    }
    function* gt_TransmissionLastMinuteQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Horner00006", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Raynor00007", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TransmissionLastMinuteQ_Init(): any {
      (gt_TransmissionLastMinuteQ = rt.fn.TriggerCreate("gt_TransmissionLastMinuteQ_Func"));
      rt.fn.TriggerAddEventTimer(gt_TransmissionLastMinuteQ, gv_oneMinuteWarning);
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
    function* gt_TipBunkerQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor03_Bunker", rt.C.libNtve_ge_TipType_NewStructure, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
        rt.fn.TriggerExecute(gt_CreateBunkerPingsandTooltips, true, false);
        rt.fn.TriggerEnable(gt_ShowBunkerTextTags, true);
        (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      } else {
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipBunkerQ_Init(): any {
      (gt_TipBunkerQ = rt.fn.TriggerCreate("gt_TipBunkerQ_Func"));
    }
    function* gt_TipReactorQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor03_Reactor", rt.C.libNtve_ge_TipType_NewStructure, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipReactorQ_Init(): any {
      (gt_TipReactorQ = rt.fn.TriggerCreate("gt_TipReactorQ_Func"));
    }
    function* gt_TipEngineeringBayQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor03_EngineeringBay", rt.C.libNtve_ge_TipType_NewStructure, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipEngineeringBayQ_Init(): any {
      (gt_TipEngineeringBayQ = rt.fn.TriggerCreate("gt_TipEngineeringBayQ_Func"));
    }
    function* gt_TipMissileTurretQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor03_MissileTurret", rt.C.libNtve_ge_TipType_NewStructure, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipMissileTurretQ_Init(): any {
      (gt_TipMissileTurretQ = rt.fn.TriggerCreate("gt_TipMissileTurretQ_Func"));
    }
    function* gt_TipRepairQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_playerBunkers: any = null;
      let lv_damagedBunker: any = null;
      let lv_damagedPoint: any = null;
      (lv_playerBunkers = rt.fn.UnitGroupEmpty());
      if (testConds) {
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!(((!rt.eq(rt.fn.PlayerDifficulty(gv_pLAYER01_USER), 4)))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      let __guard_1 = 0;
      while (true) {
        if (++__guard_1 > 50000) break;
        if ((rt.eq(gv_gameOver, true))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Bunker", gv_pLAYER01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
          if ((((rt.eq(rt.fn.UnitIsAlive(rt.fn.UnitGroupLoopCurrent()), true)) && (rt.eq(rt.fn.libNtve_gf_UnitIsUnderConstruction(rt.fn.UnitGroupLoopCurrent()), false))) && ((rt.fn.UnitGetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropLifePercent, rt.C.c_unitPropCurrent) < 100.0)))) {
            (lv_damagedBunker = rt.fn.UnitGroupLoopCurrent());
            (lv_damagedPoint = rt.fn.PointWithOffset(rt.fn.UnitGetPosition(lv_damagedBunker), 0.0, (-4.0)));
          } else {
          }
        }
        rt.fn.UnitGroupLoopEnd();
        if (((((rt.eq(gf_PlayerIsInCombat(gv_pLAYER01_USER), false)) && ((!rt.eq(lv_damagedBunker, null)))) && (rt.eq(gv_inCinematic, false))) && (rt.eq(gv_gameOver, false)))) {
          rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "SCV", 0, gv_pLAYER01_USER, rt.fn.PointFromId(440));
          rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), lv_damagedPoint), rt.C.c_orderQueueReplace);
          (yield* rt.gen.TriggerQueueEnter());
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
          rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
          (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Raynor00011", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
          rt.fn.UIAlertPoint("Trigger", gv_pLAYER01_USER, rt.fn.StringExternal("Param/Value/6C722AC4"), null, rt.fn.PointWithOffset(lv_damagedPoint, 0.0, 4.0));
          rt.fn.MinimapPing(rt.fn.PlayerGroupAll(), rt.fn.PointWithOffset(lv_damagedPoint, 0.0, 4.0), 6.0, rt.fn.Color(0.00, 100.00, 0.00));
          rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor03_Repair", rt.C.libNtve_ge_TipType_NewAbility, rt.fn.PlayerGroupAll());
          (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
          rt.fn.TriggerQueueExit();
          break;
        } else {
          rt.fn.UnitGroupClear(lv_playerBunkers);
          (lv_damagedBunker = null);
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
      }
      return true;
    }
    function gt_TipRepairQ_Init(): any {
      (gt_TipRepairQ = rt.fn.TriggerCreate("gt_TipRepairQ_Func"));
    }
    function* gt_Achievement4HatcheriesDestroyed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Hatchery"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_hatcheriesDestroyed += 1);
      if (((((gv_hatcheriesDestroyed >= 4)) && (rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) && (rt.eq(gv_hatcheryAchievementUnlocked, false)))) {
        (gv_hatcheryAchievementUnlocked = true);
        rt.fn.AchievementAward(gv_pLAYER01_USER, "TRaynor03_3");
      } else {
      }
      return true;
    }
    function gt_Achievement4HatcheriesDestroyed_Init(): any {
      (gt_Achievement4HatcheriesDestroyed = rt.fn.TriggerCreate("gt_Achievement4HatcheriesDestroyed_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_Achievement4HatcheriesDestroyed, null);
    }
    function* gt_VictoryHoldOutCompleted_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_structuresLostAndSalvaged = (((rt.fn.PlayerScoreValueGetAsInt(gv_pLAYER01_USER, "StructuresLostCount") + rt.fn.PlayerScoreValueGetAsInt(gv_pLAYER01_USER, "StructuresFriendlyFireCount")) + rt.fn.PlayerScoreValueGetAsInt(gv_pLAYER01_USER, "StructuresSalvagedCount"))));
      (gv_gameOver = true);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitBehaviorRemove(rt.fn.UnitGroupLoopCurrent(), "TerranBuildingBurnDown", 1);
        rt.fn.libNtve_gf_ChangeUnitDamage(rt.fn.UnitGroupLoopCurrent(), rt.C.libNtve_ge_UnitDamageTakenDealt_Damage_Take, rt.C.libNtve_ge_UnitDamageChangeOption_No);
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.TriggerExecuteWait(gt_ObjectiveHoldOutComplete, true, true));
      (yield* rt.gen.libCamp_gf_RunMissionVictorySequence(gt_VictoryQ));
      return true;
    }
    function gt_VictoryHoldOutCompleted_Init(): any {
      (gt_VictoryHoldOutCompleted = rt.fn.TriggerCreate("gt_VictoryHoldOutCompleted_Func"));
      rt.fn.TriggerAddEventTimer(gt_VictoryHoldOutCompleted, gv_evacuationTimer);
    }
    function* gt_Victory_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      if (((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveHoldOut), rt.C.c_objectiveStateCompleted)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRescue), rt.C.c_objectiveStateCompleted)))) {
        rt.fn.AchievementAward(gv_pLAYER01_USER, "TRaynor03_1");
      } else {
      }
      if (((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1)) && (rt.eq(gv_structuresLostAndSalvaged, 0)))) {
        rt.fn.AchievementAward(gv_pLAYER01_USER, "TRaynor03_2");
      } else {
      }
      rt.fn.VictoryPanelAddAchievement("TRaynor03_1");
      rt.fn.VictoryPanelAddAchievement("TRaynor03_2");
      rt.fn.VictoryPanelAddAchievement("TRaynor03_3");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsKilledCount");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsTotalCount");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsLostCount");
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringToText(""), rt.fn.StringToText(""));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/24D71291"), rt.fn.IntToText(gv_structuresLostAndSalvaged));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/7243E536"), ((rt.fn.IntToText(gv_hatcheriesDestroyed) + rt.fn.StringExternal("Param/Value/CAF01B4A"))));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/AA88D3B3"), ((rt.fn.IntToText(gv_rebelFightersRescued) + rt.fn.StringExternal("Param/Value/92440993"))));
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_pLAYER01_USER, rt.C.c_gameOverVictory));
      return true;
    }
    function gt_Victory_Init(): any {
      (gt_Victory = rt.fn.TriggerCreate("gt_Victory_Func"));
    }
    function* gt_DefeatBaseDead_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER01_USER, null, rt.fn.UnitFilter(((1 << rt.C.c_targetFilterPreventDefeat)), 0, 0, 0), 0), rt.C.c_unitCountAlive), 0))))) {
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
      rt.fn.libCamp_gf_DisplayCampaignMessage(rt.fn.PlayerGroupAll(), rt.C.libCamp_ge_CampaignMessageType_MissionFailed, rt.fn.StringExternal("Param/Value/C27EDDD5"), rt.C.libCamp_ge_CampaignMessageFormatNotFormat_FormatMessage);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_Defeat, true, false);
      return true;
    }
    function gt_DefeatBaseDead_Init(): any {
      (gt_DefeatBaseDead = rt.fn.TriggerCreate("gt_DefeatBaseDead_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_DefeatBaseDead, 1.0, rt.C.c_timeGame);
    }
    function* gt_Defeat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_pLAYER01_USER, rt.C.c_gameOverDefeat));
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
      rt.fn.TriggerAddEventPlayerLeft(gt_VictoryCheat, gv_pLAYER01_USER, rt.C.c_gameResultVictory);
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
      rt.fn.TriggerAddEventPlayerLeft(gt_DefeatCheat, gv_pLAYER01_USER, rt.C.c_gameResultDefeat);
    }
    function* gt_ObjectiveHoldOutCreateQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/58ACACB4"), rt.fn.StringExternal("Param/Value/E68CA25F"), rt.C.c_objectiveStateActive, true);
      (gv_objectiveHoldOut = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(rt.C.libCamp_ge_MissionObjective_TRaynor03Objective1, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/F4091673"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_StartTimers, true, false);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ObjectiveHoldOutCreateQ_Init(): any {
      (gt_ObjectiveHoldOutCreateQ = rt.fn.TriggerCreate("gt_ObjectiveHoldOutCreateQ_Func"));
    }
    function* gt_ObjectiveHoldOutComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveHoldOutCreateQ, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveHoldOut, rt.C.c_objectiveStateCompleted);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      return true;
    }
    function gt_ObjectiveHoldOutComplete_Init(): any {
      (gt_ObjectiveHoldOutComplete = rt.fn.TriggerCreate("gt_ObjectiveHoldOutComplete_Func"));
    }
    function* gt_ObjectiveRescueCreateQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.ObjectiveCreate(((((rt.fn.StringExternal("Param/Value/F805BF8E") + rt.fn.IntToText(gv_rebelFightersRescued)) + rt.fn.StringExternal("Param/Value/E7E8684A")) + rt.fn.StringExternal("Param/Value/62BDD509"))), rt.fn.StringExternal("Param/Value/A1EE5B7F"), rt.C.c_objectiveStateActive, false);
      (gv_objectiveRescue = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(rt.C.libCamp_ge_MissionObjective_TRaynor03Objective2, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/DD79C5B5"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ObjectiveRescueCreateQ_Init(): any {
      (gt_ObjectiveRescueCreateQ = rt.fn.TriggerCreate("gt_ObjectiveRescueCreateQ_Func"));
    }
    function* gt_ObjectiveRescueComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveRescue, rt.C.c_objectiveStateCompleted);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      return true;
    }
    function gt_ObjectiveRescueComplete_Init(): any {
      (gt_ObjectiveRescueComplete = rt.fn.TriggerCreate("gt_ObjectiveRescueComplete_Func"));
    }
    function* gt_ObjectiveRescueFailed_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveRescueCreateQ, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveRescue, rt.C.c_objectiveStateFailed);
      return true;
    }
    function gt_ObjectiveRescueFailed_Init(): any {
      (gt_ObjectiveRescueFailed = rt.fn.TriggerCreate("gt_ObjectiveRescueFailed_Func"));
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
      rt.fn.TriggerQueueClear(rt.C.c_triggerQueueRemove);
      (yield* rt.gen.TriggerQueueEnter());
      (gv_inCinematic = true);
      (gv_gameOver = true);
      rt.fn.UnitRemove(rt.fn.UnitFromId(788));
      rt.fn.UnitPauseAll(true);
      rt.fn.AITimePause(true);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 0.0);
      (yield* rt.TriggerExecuteWait(gt_BriefingScene01, true, true));
      (yield* rt.TriggerExecuteWait(gt_BriefingScene02, true, true));
      (yield* rt.TriggerExecuteWait(gt_BriefingScene03, true, true));
      rt.fn.UnitPauseAll(true);
      rt.fn.TriggerQueueClear(rt.C.c_triggerQueueRemove);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_BriefingQ_Init(): any {
      (gt_BriefingQ = rt.fn.TriggerCreate("gt_BriefingQ_Func"));
    }
    function* gt_BriefingScene01_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_drone1: any = null;
      let lv_drone2: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER01_USER, null, rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_ShowHideUnit(rt.fn.UnitGroupLoopCurrent(), false);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER02_ZERG, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER03_ZERG, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER04_ZERG, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER05_ZERG_NOAI, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "RainEmitterMedium", rt.C.c_animNameDefault, "Death", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.CreepModify(rt.fn.PointFromId(261), 50.0, false, false);
      rt.fn.GameTimeOfDaySet("18:00:00");
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.TriggerEnable(gt_BriefingCleanUpZerg, true);
      rt.fn.TriggerExecute(gt_BriefingZergSpawn, true, false);
      rt.fn.TriggerExecute(gt_BriefingDropPodsDrones, true, false);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(178), 0.0, (-1), 10, true);
      rt.fn.CinematicFade(true, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(197), rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingAdjutant00006", (-1))), (-1), 10, true);
      rt.fn.TriggerExecute(gt_BriefingDropPodsZerglings, true, false);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor03_02");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingAdjutant00006", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingAdjutant00006", (-1))), rt.C.c_timeGame));
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(197), rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00007", (-1))), (-1), 10, true);
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingRaynor00007", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00007", (-1))), rt.C.c_timeGame));
      (yield* rt.gen.Wait(((0.5 * ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingAdjutant00006", 0)) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00007", 0)))))), rt.C.c_timeGame));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.MovieStopRecording();
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      return true;
    }
    function gt_BriefingScene01_Init(): any {
      (gt_BriefingScene01 = rt.fn.TriggerCreate("gt_BriefingScene01_Func"));
    }
    function* gt_BriefingScene02_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TextTagDestroy(gv_bunkerBaseEastTextTag);
      rt.fn.TextTagDestroy(gv_bunkerBaseWestTextTag);
      rt.fn.TextTagDestroy(gv_bunkerBridgeEastTextTag);
      rt.fn.TextTagDestroy(gv_bunkerBridgeWestTextTag);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBaseEastPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBaseWestPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeEastPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeWestPing);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("MissileTurret", rt.C.c_playerAny, null, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitGroupLoopCurrent(), false);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Marine", 0, gv_pLAYER01_USER, rt.fn.RegionGetCenter(rt.fn.RegionFromId(30)));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(470)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(472)), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Marine", 0, gv_pLAYER01_USER, rt.fn.RegionGetCenter(rt.fn.RegionFromId(30)));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(470)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(73)), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(1.5, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "FlatbedTruck", 0, gv_pLAYER06_REBELS, rt.fn.RegionGetCenter(rt.fn.RegionFromId(30)));
      rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitLastCreated(), "ArtifactPiece1", "Hardpoint");
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(470)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(268)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(142)), rt.C.c_orderQueueAddToEnd);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Marine", 0, gv_pLAYER01_USER, rt.fn.RegionGetCenter(rt.fn.RegionFromId(21)));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(471)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(214)), rt.C.c_orderQueueAddToEnd);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Marine", 0, gv_pLAYER01_USER, rt.fn.RegionGetCenter(rt.fn.RegionFromId(21)));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(471)), rt.C.c_orderQueueReplace);
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(241)), rt.C.c_orderQueueAddToEnd);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(117), 0.0, (-1), 10, true);
      rt.fn.CinematicFade(true, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(627), 12.0, (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor03_03");
      rt.fn.TriggerExecute(gt_BriefingPingScene, true, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingRaynor00008", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00008", 0)), rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_BriefingPingCleanup, true, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingRaynor00009", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00009", 0)), rt.C.c_timeGame));
      (yield* rt.gen.Wait(((0.5 * ((((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00009", 0)) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00008", 0)))) + 0.0)))), rt.C.c_timeGame));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.MovieStopRecording();
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      return true;
    }
    function gt_BriefingScene02_Init(): any {
      (gt_BriefingScene02 = rt.fn.TriggerCreate("gt_BriefingScene02_Func"));
    }
    function* gt_BriefingScene03_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("FlatbedTruck", rt.C.c_playerAny, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER01_USER, rt.fn.PointFromId(507));
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingUnit(null, rt.fn.UnitFromId(13)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER01_USER, rt.fn.PointFromId(390));
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingUnit(null, rt.fn.UnitFromId(13)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER01_USER, rt.fn.PointFromId(514));
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingUnit(null, rt.fn.UnitFromId(13)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER01_USER, rt.fn.PointFromId(416));
      rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingUnit(null, rt.fn.UnitFromId(13)), rt.C.c_orderQueueReplace);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(515), 0.0, (-1), 10, true);
      rt.fn.CinematicFade(true, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(516), 5.0, (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor03_04");
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "RainEmitterMedium", rt.C.c_animNameDefault, "Stand", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingTychus00010", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingTychus00010", 0)), rt.C.c_timeGame));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor03BriefingRaynor00011", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00011", 0)), rt.C.c_timeGame));
      (yield* rt.gen.Wait(((0.5 * ((((0.0 + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingTychus00010", 0)))) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor03BriefingRaynor00011", 0)))))), rt.C.c_timeGame));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.MovieStopRecording();
      rt.fn.CinematicFade(false, 0.1, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      return true;
    }
    function gt_BriefingScene03_Init(): any {
      (gt_BriefingScene03 = rt.fn.TriggerCreate("gt_BriefingScene03_Func"));
    }
    function* gt_BriefingZergSpawn_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* gf_BriefingZerg1Behavior(1, "Zergling", 1.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 0.5));
      (yield* gf_BriefingZerg2Behavior(3, "Zergling", 0.5));
      (yield* gf_BriefingZerg1Behavior(3, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(1, "Zergling", 1.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 0.5));
      (yield* gf_BriefingZerg2Behavior(3, "Zergling", 0.5));
      (yield* gf_BriefingZerg1Behavior(3, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(1, "Zergling", 1.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 0.5));
      (yield* gf_BriefingZerg2Behavior(3, "Zergling", 0.5));
      (yield* gf_BriefingZerg1Behavior(3, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(1, "Zergling", 1.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(2, "Zergling", 0.5));
      (yield* gf_BriefingZerg2Behavior(3, "Zergling", 0.5));
      (yield* gf_BriefingZerg1Behavior(3, "Zergling", 0.0));
      (yield* gf_BriefingZerg2Behavior(1, "Hydralisk", 0.5));
      (yield* gf_BriefingZerg1Behavior(2, "Zergling", 1.0));
      (yield* gf_BriefingZerg1Behavior(1, "Hydralisk", 0.5));
      return true;
    }
    function gt_BriefingZergSpawn_Init(): any {
      (gt_BriefingZergSpawn = rt.fn.TriggerCreate("gt_BriefingZergSpawn_Func"));
    }
    function* gt_BriefingDropPodsDrones_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_drone1: any = null;
      let lv_drone2: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Drone", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(111));
      (lv_drone1 = rt.fn.UnitLastCreated());
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(106), rt.fn.UnitLastCreatedGroup(), false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Drone", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(111));
      (lv_drone2 = rt.fn.UnitLastCreated());
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(780), rt.fn.UnitLastCreatedGroup(), false);
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      rt.fn.UnitIssueOrder(lv_drone1, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("ZergBuild", 0), rt.fn.PointFromId(784)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(lv_drone2, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("ZergBuild", 0), rt.fn.PointFromId(782)), rt.C.c_orderQueueReplace);
      return true;
    }
    function gt_BriefingDropPodsDrones_Init(): any {
      (gt_BriefingDropPodsDrones = rt.fn.TriggerCreate("gt_BriefingDropPodsDrones_Func"));
    }
    function* gt_BriefingDropPodsZerglings_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(111));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(785), rt.fn.UnitLastCreatedGroup(), false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(111));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(244), rt.fn.UnitLastCreatedGroup(), false);
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER05_ZERG_NOAI, rt.fn.PointFromId(111));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(253), rt.fn.UnitLastCreatedGroup(), false);
      return true;
    }
    function gt_BriefingDropPodsZerglings_Init(): any {
      (gt_BriefingDropPodsZerglings = rt.fn.TriggerCreate("gt_BriefingDropPodsZerglings_Func"));
    }
    function* gt_BriefingCleanUpZerg_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER05_ZERG_NOAI))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_BriefingCleanUpZerg_Init(): any {
      (gt_BriefingCleanUpZerg = rt.fn.TriggerCreate("gt_BriefingCleanUpZerg_Func"));
      rt.fn.TriggerEnable(gt_BriefingCleanUpZerg, false);
      rt.fn.TriggerAddEventUnitRegion(gt_BriefingCleanUpZerg, null, rt.fn.RegionFromId(44), true);
    }
    function* gt_BriefingPingScene_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (gv_pingActorBunkerEast = rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(291), "BriefingUnitSelect", "Center"));
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      (gv_pingActorBunkerWest = rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(298), "BriefingUnitSelect", "Center"));
      return true;
    }
    function gt_BriefingPingScene_Init(): any {
      (gt_BriefingPingScene = rt.fn.TriggerCreate("gt_BriefingPingScene_Func"));
    }
    function* gt_BriefingPingCleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_KillModel(gv_pingActorBunkerEast);
      rt.fn.libNtve_gf_KillModel(gv_pingActorBunkerWest);
      return true;
    }
    function gt_BriefingPingCleanup_Init(): any {
      (gt_BriefingPingCleanup = rt.fn.TriggerCreate("gt_BriefingPingCleanup_Func"));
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
      if ((!runActions)) {
        return true;
      }
      (gv_inCinematic = true);
      rt.fn.CinematicFade(false, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      rt.fn.UISetMode(rt.fn.PlayerGroupAll(), rt.C.c_uiModeFullscreen, 1.0);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UnitClearSelection(gv_pLAYER01_USER);
      rt.fn.PlayerSetState(gv_pLAYER01_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameSetToDLighting("MarSaraCampaignDay");
      rt.fn.GameTimeOfDaySet("12:00:00");
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionPlayableMap(), "RainEmitterMedium", rt.C.c_animNameDefault, "Death", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_SendActorMessageToGameRegion(rt.fn.RegionEntireMap(), "Signal LightPowerDown");
      rt.fn.TextTagShow(gv_bunkerBridgeEastTextTag, rt.fn.PlayerGroupAll(), false);
      rt.fn.TextTagShow(gv_bunkerBridgeWestTextTag, rt.fn.PlayerGroupAll(), false);
      rt.fn.TextTagShow(gv_bunkerBaseEastTextTag, rt.fn.PlayerGroupAll(), false);
      rt.fn.TextTagShow(gv_bunkerBaseWestTextTag, rt.fn.PlayerGroupAll(), false);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeWestPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBridgeEastPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBaseWestPing);
      rt.fn.libNtve_gf_KillModel(gv_bunkerBaseEastPing);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Bunker", gv_pLAYER01_USER, rt.fn.RegionPlayableMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitClearInfoText(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTooltipable, false);
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Hut", gv_pLAYER09_COLONISTS, rt.fn.RegionPlayableMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER02_ZERG, rt.fn.RegionFromId(73), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER03_ZERG, rt.fn.RegionFromId(75), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER04_ZERG, rt.fn.RegionFromId(74), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionFromId(69), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterStructure)), 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        rt.fn.UnitSetPosition(rt.fn.UnitFromId(258), rt.fn.PointFromId(157), false);
        rt.fn.UnitIssueOrder(rt.fn.UnitFromId(258), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(69))), rt.C.c_orderQueueReplace);
      } else {
      }
      rt.fn.CreepModify(rt.fn.PointFromId(511), 8.0, true, true);
      rt.fn.CreepModify(rt.fn.PointFromId(668), 8.0, true, true);
      rt.fn.CreepModify(rt.fn.PointFromId(684), 8.0, true, true);
      rt.fn.CreepModify(rt.fn.PointFromId(673), 8.0, true, true);
      rt.fn.CreepModify(rt.fn.PointFromId(701), 8.0, true, true);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "SporeCrawler", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(772));
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "SporeCrawler", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(767));
      return true;
    }
    function gt_VictorySetup_Init(): any {
      (gt_VictorySetup = rt.fn.TriggerCreate("gt_VictorySetup_Func"));
    }
    function* gt_VictoryCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto0A382049_n: any = 0;
      let auto0A382049_i: any = 0;
      let auto243EB627_n: any = 0;
      let auto243EB627_i: any = 0;
      let autoF0DF740E_n: any = 0;
      let autoF0DF740E_i: any = 0;
      let auto9050C9D7_n: any = 0;
      let auto9050C9D7_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(1119), 0.0, (-1), 10, true);
      rt.fn.libNtve_gf_UnitCreateFacingPoint(1, "Hyperion", 0, gv_pLAYER07_HYPERION, rt.fn.PointFromId(270), rt.fn.PointFromId(1117));
      (gv_victoryHyperion = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_victoryHyperion), rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      rt.fn.libNtve_gf_SetAnimationTimeScale(rt.fn.libNtve_gf_MainActorofUnit(gv_victoryHyperion), rt.C.c_animNameDefault, 1.5);
      rt.fn.UnitIssueOrder(gv_victoryHyperion, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(271)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_victoryHyperion, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("HyperionYamatoSpecial", 0), rt.fn.PointFromId(1117)), rt.C.c_orderQueueAddToEnd);
      rt.fn.UnitIssueOrder(gv_victoryHyperion, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(866)), rt.C.c_orderQueueAddToEnd);
      (auto0A382049_n = 25);
      for ((auto0A382049_i = 1); (auto0A382049_i <= auto0A382049_n); (auto0A382049_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(6)));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      }
      (auto243EB627_n = 20);
      for ((auto243EB627_i = 1); (auto243EB627_i <= auto243EB627_n); (auto243EB627_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(6)));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      }
      (autoF0DF740E_n = 22);
      for ((autoF0DF740E_i = 1); (autoF0DF740E_i <= autoF0DF740E_n); (autoF0DF740E_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(7)));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      }
      (auto9050C9D7_n = 20);
      for ((auto9050C9D7_i = 1); (auto9050C9D7_i <= auto9050C9D7_n); (auto9050C9D7_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(7)));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      }
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_victoryCinematicCompleted = false);
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor03MusicOutro", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, false);
      rt.fn.CinematicFade(true, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER02_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_Enemy);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(783), 12.0, (-1), 10, true);
      rt.fn.TriggerExecute(gt_VictoryDropPods, true, false);
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn01, true, false);
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn02, true, false);
      (yield* rt.gen.Wait(2.5, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn03, true, false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn04, true, false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn05, true, false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.TriggerExecute(gt_VictoryNydusSpawn06, true, false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(786), 9.0, (-1), 10, true);
      rt.fn.TriggerExecute(gt_VictoryBridgeZerg, true, false);
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_MakeUnitFacePoint(gv_victoryHyperion, rt.fn.PointFromId(16), 1.0);
      rt.fn.UnitSetState(gv_victoryHyperion, rt.C.c_unitStateTurnSuppressed, false);
      rt.fn.TriggerExecute(gt_VictoryMutas, true, false);
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(787), 22.0, (-1), 10, true);
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Speech);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Horner00012", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Raynor00010", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor03Horner00018", (-1)), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(rt.C.libNtve_ge_VolumeChannelMode_Game);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      (gv_victoryCinematicCompleted = true);
      return true;
    }
    function gt_VictoryCinematic_Init(): any {
      (gt_VictoryCinematic = rt.fn.TriggerCreate("gt_VictoryCinematic_Func"));
    }
    function* gt_VictoryCinematicEnd_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_fadeDuration: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER02_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER01_USER, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER02_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER03_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER04_ZERG, rt.C.libNtve_ge_AllianceSetting_Ally);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER07_HYPERION, gv_pLAYER05_ZERG_NOAI, rt.C.libNtve_ge_AllianceSetting_Ally);
      if ((rt.eq(gv_victoryCinematicCompleted, true))) {
        (lv_fadeDuration = 2.0);
      } else {
        (lv_fadeDuration = 0.5);
      }
      rt.fn.CinematicFade(false, lv_fadeDuration, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      (yield* rt.gen.Wait(lv_fadeDuration, rt.C.c_timeReal));
      rt.fn.UnitPauseAll(true);
      return true;
    }
    function gt_VictoryCinematicEnd_Init(): any {
      (gt_VictoryCinematicEnd = rt.fn.TriggerCreate("gt_VictoryCinematicEnd_Func"));
    }
    function* gt_VictoryCleanup_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_Victory, true, false);
      return true;
    }
    function gt_VictoryCleanup_Init(): any {
      (gt_VictoryCleanup = rt.fn.TriggerCreate("gt_VictoryCleanup_Func"));
    }
    function* gt_VictoryDropPods_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(511), rt.fn.UnitGroupEmpty(), false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(668), rt.fn.UnitGroupEmpty(), false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(684), rt.fn.UnitGroupEmpty(), false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(701), rt.fn.UnitGroupEmpty(), false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(738), rt.fn.UnitGroupEmpty(), false);
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER02_ZERG, rt.fn.RegionFromId(59), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(774), rt.fn.UnitGroupEmpty(), true);
        (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CreepTumor", rt.C.c_unitCreateConstruct, gv_pLAYER02_ZERG, rt.fn.PointFromId(774));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER02_ZERG, rt.fn.RegionFromId(54), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(776), rt.fn.UnitGroupEmpty(), true);
        (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CreepTumor", rt.C.c_unitCreateConstruct, gv_pLAYER02_ZERG, rt.fn.PointFromId(776));
      } else {
      }
      if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("CreepTumorBurrowed", gv_pLAYER02_ZERG, rt.fn.RegionFromId(5), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
        rt.fn.libCamp_gf_CreateDropPod(rt.C.libCamp_ge_DropPodRace_Zerg, rt.fn.PointFromId(842), rt.fn.UnitGroupEmpty(), true);
        (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "CreepTumor", rt.C.c_unitCreateConstruct, gv_pLAYER02_ZERG, rt.fn.PointFromId(842));
      } else {
      }
      return true;
    }
    function gt_VictoryDropPods_Init(): any {
      (gt_VictoryDropPods = rt.fn.TriggerCreate("gt_VictoryDropPods_Func"));
    }
    function* gt_VictoryBridgeZerg_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoF86FC359_n: any = 0;
      let autoF86FC359_i: any = 0;
      let autoFF1BB206_n: any = 0;
      let autoFF1BB206_i: any = 0;
      let auto5FE3FBA3_n: any = 0;
      let auto5FE3FBA3_i: any = 0;
      let auto1CE61B62_n: any = 0;
      let auto1CE61B62_i: any = 0;
      let auto847B6758_n: any = 0;
      let auto847B6758_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(10, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(781));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Hydralisk", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(781));
      rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      (autoF86FC359_n = 3);
      for ((autoF86FC359_i = 1); (autoF86FC359_i <= autoF86FC359_n); (autoF86FC359_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(669));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (autoFF1BB206_n = 3);
      for ((autoFF1BB206_i = 1); (autoFF1BB206_i <= autoFF1BB206_n); (autoFF1BB206_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(781));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (auto5FE3FBA3_n = 3);
      for ((auto5FE3FBA3_i = 1); (auto5FE3FBA3_i <= auto5FE3FBA3_n); (auto5FE3FBA3_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(781));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (auto1CE61B62_n = 3);
      for ((auto1CE61B62_i = 1); (auto1CE61B62_i <= auto1CE61B62_n); (auto1CE61B62_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(3, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(669));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (auto847B6758_n = 3);
      for ((auto847B6758_i = 1); (auto847B6758_i <= auto847B6758_n); (auto847B6758_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(4, "Zergling", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(781));
        rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(16)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      return true;
    }
    function gt_VictoryBridgeZerg_Init(): any {
      (gt_VictoryBridgeZerg = rt.fn.TriggerCreate("gt_VictoryBridgeZerg_Func"));
    }
    function* gt_VictoryMutas_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoD9DF8841_n: any = 0;
      let autoD9DF8841_i: any = 0;
      let auto3B0968D2_n: any = 0;
      let auto3B0968D2_i: any = 0;
      let auto57C0FD92_n: any = 0;
      let auto57C0FD92_i: any = 0;
      let auto4A9CFD50_n: any = 0;
      let auto4A9CFD50_i: any = 0;
      let auto0DF1FE2C_n: any = 0;
      let auto0DF1FE2C_i: any = 0;
      let auto23BBB175_n: any = 0;
      let auto23BBB175_i: any = 0;
      let autoBCAD60C3_n: any = 0;
      let autoBCAD60C3_i: any = 0;
      let autoC682342F_n: any = 0;
      let autoC682342F_i: any = 0;
      let autoBB0F46B3_n: any = 0;
      let autoBB0F46B3_i: any = 0;
      let auto40208DBE_n: any = 0;
      let auto40208DBE_i: any = 0;
      if ((!runActions)) {
        return true;
      }
      (autoD9DF8841_n = 3);
      for ((autoD9DF8841_i = 1); (autoD9DF8841_i <= autoD9DF8841_n); (autoD9DF8841_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(8)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(12))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_victoryHyperion), rt.C.c_orderQueueAddToEnd);
      }
      (auto3B0968D2_n = 3);
      for ((auto3B0968D2_i = 1); (auto3B0968D2_i <= auto3B0968D2_n); (auto3B0968D2_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(10)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(20))), rt.C.c_orderQueueReplace);
      }
      rt.fn.CameraApplyInfo(gv_pLAYER01_USER, rt.fn.CameraInfoFromId(787), 20.0, (-1), 10, true);
      (yield* rt.gen.Wait(4.0, rt.C.c_timeGame));
      (auto57C0FD92_n = 3);
      for ((auto57C0FD92_i = 1); (auto57C0FD92_i <= auto57C0FD92_n); (auto57C0FD92_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(9)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(31))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_victoryHyperion), rt.C.c_orderQueueAddToEnd);
      }
      (auto4A9CFD50_n = 2);
      for ((auto4A9CFD50_i = 1); (auto4A9CFD50_i <= auto4A9CFD50_n); (auto4A9CFD50_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(11)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(20))), rt.C.c_orderQueueReplace);
      }
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      (auto0DF1FE2C_n = 6);
      for ((auto0DF1FE2C_i = 1); (auto0DF1FE2C_i <= auto0DF1FE2C_n); (auto0DF1FE2C_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(9)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(12))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_victoryHyperion), rt.C.c_orderQueueAddToEnd);
      }
      (auto23BBB175_n = 5);
      for ((auto23BBB175_i = 1); (auto23BBB175_i <= auto23BBB175_n); (auto23BBB175_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(11)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(20))), rt.C.c_orderQueueReplace);
      }
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      (autoBCAD60C3_n = 5);
      for ((autoBCAD60C3_i = 1); (autoBCAD60C3_i <= autoBCAD60C3_n); (autoBCAD60C3_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(8)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(31))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_victoryHyperion), rt.C.c_orderQueueAddToEnd);
      }
      (autoC682342F_n = 4);
      for ((autoC682342F_i = 1); (autoC682342F_i <= autoC682342F_n); (autoC682342F_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(10)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(20))), rt.C.c_orderQueueReplace);
      }
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      (autoBB0F46B3_n = 6);
      for ((autoBB0F46B3_i = 1); (autoBB0F46B3_i <= autoBB0F46B3_n); (autoBB0F46B3_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(9)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(12))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), gv_victoryHyperion), rt.C.c_orderQueueAddToEnd);
      }
      (auto40208DBE_n = 6);
      for ((auto40208DBE_i = 1); (auto40208DBE_i <= auto40208DBE_n); (auto40208DBE_i += 1)) {
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Mutalisk", 0, gv_pLAYER02_ZERG, rt.fn.RegionRandomPoint(rt.fn.RegionFromId(11)));
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(31))), rt.C.c_orderQueueReplace);
      }
      return true;
    }
    function gt_VictoryMutas_Init(): any {
      (gt_VictoryMutas = rt.fn.TriggerCreate("gt_VictoryMutas_Func"));
    }
    function* gt_VictoryNydusSpawn01_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(1114), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(1114));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_MakeUnitInvulnerable(lv_nydusWorm, true);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      return true;
    }
    function gt_VictoryNydusSpawn01_Init(): any {
      (gt_VictoryNydusSpawn01 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn01_Func"));
    }
    function* gt_VictoryNydusSpawn02_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(1115), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(1115));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_MakeUnitInvulnerable(lv_nydusWorm, true);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      return true;
    }
    function gt_VictoryNydusSpawn02_Init(): any {
      (gt_VictoryNydusSpawn02 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn02_Func"));
    }
    function* gt_VictoryNydusSpawn03_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(1116), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(1116));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_MakeUnitInvulnerable(lv_nydusWorm, true);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      return true;
    }
    function gt_VictoryNydusSpawn03_Init(): any {
      (gt_VictoryNydusSpawn03 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn03_Func"));
    }
    function* gt_VictoryNydusSpawn04_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(666), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(666));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_MakeUnitInvulnerable(lv_nydusWorm, true);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Hydralisk", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      return true;
    }
    function gt_VictoryNydusSpawn04_Init(): any {
      (gt_VictoryNydusSpawn04 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn04_Func"));
    }
    function* gt_VictoryNydusSpawn05_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(757), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(757));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_MakeUnitInvulnerable(lv_nydusWorm, true);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      (yield* rt.gen.Wait(3.7, rt.C.c_timeGame));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Hydralisk", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(3, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(2, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      (yield* gf_VictoryCineSpawnNydusUnits(1, "Zergling", gv_pLAYER02_ZERG, lv_nydusWorm, 1.0));
      return true;
    }
    function gt_VictoryNydusSpawn05_Init(): any {
      (gt_VictoryNydusSpawn05 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn05_Func"));
    }
    function* gt_VictoryNydusSpawn06_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_nydusWorm: any = null;
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, rt.C.c_playerAny, rt.fn.RegionCircle(rt.fn.PointFromId(1117), 3.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      for (; (!rt.fn.UnitGroupLoopDone()); rt.fn.UnitGroupLoopStep()) {
        rt.fn.UnitKill(rt.fn.UnitGroupLoopCurrent());
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.Wait(0.25, rt.C.c_timeGame));
      rt.fn.CameraShakeStart(gv_pLAYER01_USER, rt.C.c_cameraPositionTarget, rt.C.c_cameraDirectionZ, 0.07, 2.0, 100.0, 3.0);
      rt.fn.libNtve_gf_CreateUnitsWithDefaultFacing(1, "NydusCanal", 0, gv_pLAYER02_ZERG, rt.fn.PointFromId(1117));
      (lv_nydusWorm = rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitLastCreated()), rt.C.c_animNameDefault, "Birth 02", 0, rt.C.c_animTimeDefault);
      rt.fn.SoundPlayOnUnit(rt.fn.SoundLink("NydusWorm_Birth", (-1)), rt.fn.PlayerGroupAll(), lv_nydusWorm, 0.0, 100.0, 0.0);
      return true;
    }
    function gt_VictoryNydusSpawn06_Init(): any {
      (gt_VictoryNydusSpawn06 = rt.fn.TriggerCreate("gt_VictoryNydusSpawn06_Func"));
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
      gt_IntroSequence_Init();
      gt_StartGame_Init();
      gt_BurrowAmbushGlobalTrigger_Init();
      gt_AlertFirstZergWave_Init();
      gt_AlertZergAttackingBullhornLights_Init();
      gt_StartDropPodTimers_Init();
      gt_ZergDropPodExpansion1_Init();
      gt_ZergDropPodExpansion2_Init();
      gt_ZergDropPodExpansion3_Init();
      gt_ZergDropPodExpansion4_Init();
      gt_SpineCrawlerIncursion1_Init();
      gt_SpineCrawlerIncursion2_Init();
      gt_SpineCrawlerIncursion3_Init();
      gt_SalvageBunkersDisableRetreatTransmission_Init();
      gt_TransitiontoDawn_Init();
      gt_TaurenMarineSighted_Init();
      gt_TaurenOuthouseLaunch_Init();
      gt_CreateBunkerPingsandTooltips_Init();
      gt_ShowBunkerTextTags_Init();
      gt_RemoveBunkerTextTags_Init();
      gt_RemoveBunkerTextTagSalvagedorDead_Init();
      gt_CreateUnitTooltips_Init();
      gt_NewStructureBuilt_Init();
      gt_StrandedRebelMarinesTiming_Init();
      gt_RebelMarines01Intro_Init();
      gt_RebelMarines02Intro_Init();
      gt_RebelMarines03Intro_Init();
      gt_RebelMarines01Rescued_Init();
      gt_RebelMarines02Rescued_Init();
      gt_RebelMarines03Rescued_Init();
      gt_RebelMarines01Dead_Init();
      gt_RebelMarines02Dead_Init();
      gt_RebelMarines03Dead_Init();
      gt_StartTimers_Init();
      gt_StartAI_Init();
      gt_StartFirstZergWaveSpecial_Init();
      gt_AttackWavesRedZergP02_Init();
      gt_AttackWavesTealZergP03_Init();
      gt_AttackWavesPurpleZergP04_Init();
      gt_AIResearchHard_Init();
      gt_AIResearchInsane_Init();
      gt_ZergP02EarlyNydusWave_Init();
      gt_ZergP04EarlyNydusWave_Init();
      gt_ZergP02LateNydusWave_Init();
      gt_ZergP04LateNydusWave_Init();
      gt_ZergP02EndGameNydusWorms_Init();
      gt_ZergP03EndGameNydusWorms_Init();
      gt_ZergP04EndGameNydusWorms_Init();
      gt_ReviveP02NydusWorm_Init();
      gt_ReviveP04NydusWorm_Init();
      gt_AIGiveMinerals_Init();
      gt_AIGiveGas_Init();
      gt_PlayerIsInCombat_Init();
      gt_PlayerIsInCombatIndicatorDiminish_Init();
      gt_TransmissionCallForRetreatQ_Init();
      gt_TransmissionFirstZergWaveIncomingQ_Init();
      gt_TransmissionTychusIncomingAirUnitsQ_Init();
      gt_TransmissionRebelMarines01MaydayQ_Init();
      gt_TransmissionRebelMarines02MaydayQ_Init();
      gt_TransmissionRebelMarines03MaydayQ_Init();
      gt_TransmissionRebelMarines01RescuedQ_Init();
      gt_TransmissionRebelMarines02RescuedQ_Init();
      gt_TransmissionRebelMarines03RescuedQ_Init();
      gt_Transmission10MinuteWarningQ_Init();
      gt_Transmission5MinuteWarningQ_Init();
      gt_TransmissionLastMinuteQ_Init();
      gt_TipStoryModeQ_Init();
      gt_TipBunkerQ_Init();
      gt_TipReactorQ_Init();
      gt_TipEngineeringBayQ_Init();
      gt_TipMissileTurretQ_Init();
      gt_TipRepairQ_Init();
      gt_Achievement4HatcheriesDestroyed_Init();
      gt_VictoryHoldOutCompleted_Init();
      gt_Victory_Init();
      gt_DefeatBaseDead_Init();
      gt_Defeat_Init();
      gt_VictoryCheat_Init();
      gt_DefeatCheat_Init();
      gt_ObjectiveHoldOutCreateQ_Init();
      gt_ObjectiveHoldOutComplete_Init();
      gt_ObjectiveRescueCreateQ_Init();
      gt_ObjectiveRescueComplete_Init();
      gt_ObjectiveRescueFailed_Init();
      gt_BriefingQ_Init();
      gt_BriefingScene01_Init();
      gt_BriefingScene02_Init();
      gt_BriefingScene03_Init();
      gt_BriefingZergSpawn_Init();
      gt_BriefingDropPodsDrones_Init();
      gt_BriefingDropPodsZerglings_Init();
      gt_BriefingCleanUpZerg_Init();
      gt_BriefingPingScene_Init();
      gt_BriefingPingCleanup_Init();
      gt_VictoryQ_Init();
      gt_VictorySetup_Init();
      gt_VictoryCinematic_Init();
      gt_VictoryCinematicEnd_Init();
      gt_VictoryCleanup_Init();
      gt_VictoryDropPods_Init();
      gt_VictoryBridgeZerg_Init();
      gt_VictoryMutas_Init();
      gt_VictoryNydusSpawn01_Init();
      gt_VictoryNydusSpawn02_Init();
      gt_VictoryNydusSpawn03_Init();
      gt_VictoryNydusSpawn04_Init();
      gt_VictoryNydusSpawn05_Init();
      gt_VictoryNydusSpawn06_Init();
    }
    function InitMap(): any {
      InitLibs();
      InitGlobals();
      InitTriggers();
    }

    const triggerHandlers: Record<string, (testConds: boolean, runActions: boolean) => Generator<any, any, any>> = {
      'gt_AIGiveGas_Func': gt_AIGiveGas_Func,
      'gt_AIGiveMinerals_Func': gt_AIGiveMinerals_Func,
      'gt_AIResearchHard_Func': gt_AIResearchHard_Func,
      'gt_AIResearchInsane_Func': gt_AIResearchInsane_Func,
      'gt_Achievement4HatcheriesDestroyed_Func': gt_Achievement4HatcheriesDestroyed_Func,
      'gt_AlertFirstZergWave_Func': gt_AlertFirstZergWave_Func,
      'gt_AlertZergAttackingBullhornLights_Func': gt_AlertZergAttackingBullhornLights_Func,
      'gt_AttackWavesPurpleZergP04_Func': gt_AttackWavesPurpleZergP04_Func,
      'gt_AttackWavesRedZergP02_Func': gt_AttackWavesRedZergP02_Func,
      'gt_AttackWavesTealZergP03_Func': gt_AttackWavesTealZergP03_Func,
      'gt_BriefingCleanUpZerg_Func': gt_BriefingCleanUpZerg_Func,
      'gt_BriefingDropPodsDrones_Func': gt_BriefingDropPodsDrones_Func,
      'gt_BriefingDropPodsZerglings_Func': gt_BriefingDropPodsZerglings_Func,
      'gt_BriefingPingCleanup_Func': gt_BriefingPingCleanup_Func,
      'gt_BriefingPingScene_Func': gt_BriefingPingScene_Func,
      'gt_BriefingQ_Func': gt_BriefingQ_Func,
      'gt_BriefingScene01_Func': gt_BriefingScene01_Func,
      'gt_BriefingScene02_Func': gt_BriefingScene02_Func,
      'gt_BriefingScene03_Func': gt_BriefingScene03_Func,
      'gt_BriefingZergSpawn_Func': gt_BriefingZergSpawn_Func,
      'gt_BurrowAmbushGlobalTrigger_Func': gt_BurrowAmbushGlobalTrigger_Func,
      'gt_CreateBunkerPingsandTooltips_Func': gt_CreateBunkerPingsandTooltips_Func,
      'gt_CreateUnitTooltips_Func': gt_CreateUnitTooltips_Func,
      'gt_DefeatBaseDead_Func': gt_DefeatBaseDead_Func,
      'gt_DefeatCheat_Func': gt_DefeatCheat_Func,
      'gt_Defeat_Func': gt_Defeat_Func,
      'gt_Init01Technology_Func': gt_Init01Technology_Func,
      'gt_Init02Players_Func': gt_Init02Players_Func,
      'gt_Init03Units_Func': gt_Init03Units_Func,
      'gt_Init04Music_Func': gt_Init04Music_Func,
      'gt_Init05Environment_Func': gt_Init05Environment_Func,
      'gt_Init06Difficulties_Func': gt_Init06Difficulties_Func,
      'gt_Init07Help_Func': gt_Init07Help_Func,
      'gt_Initialization_Func': gt_Initialization_Func,
      'gt_IntroSequence_Func': gt_IntroSequence_Func,
      'gt_NewStructureBuilt_Func': gt_NewStructureBuilt_Func,
      'gt_ObjectiveHoldOutComplete_Func': gt_ObjectiveHoldOutComplete_Func,
      'gt_ObjectiveHoldOutCreateQ_Func': gt_ObjectiveHoldOutCreateQ_Func,
      'gt_ObjectiveRescueComplete_Func': gt_ObjectiveRescueComplete_Func,
      'gt_ObjectiveRescueCreateQ_Func': gt_ObjectiveRescueCreateQ_Func,
      'gt_ObjectiveRescueFailed_Func': gt_ObjectiveRescueFailed_Func,
      'gt_PlayerIsInCombatIndicatorDiminish_Func': gt_PlayerIsInCombatIndicatorDiminish_Func,
      'gt_PlayerIsInCombat_Func': gt_PlayerIsInCombat_Func,
      'gt_RebelMarines01Dead_Func': gt_RebelMarines01Dead_Func,
      'gt_RebelMarines01Intro_Func': gt_RebelMarines01Intro_Func,
      'gt_RebelMarines01Rescued_Func': gt_RebelMarines01Rescued_Func,
      'gt_RebelMarines02Dead_Func': gt_RebelMarines02Dead_Func,
      'gt_RebelMarines02Intro_Func': gt_RebelMarines02Intro_Func,
      'gt_RebelMarines02Rescued_Func': gt_RebelMarines02Rescued_Func,
      'gt_RebelMarines03Dead_Func': gt_RebelMarines03Dead_Func,
      'gt_RebelMarines03Intro_Func': gt_RebelMarines03Intro_Func,
      'gt_RebelMarines03Rescued_Func': gt_RebelMarines03Rescued_Func,
      'gt_RemoveBunkerTextTagSalvagedorDead_Func': gt_RemoveBunkerTextTagSalvagedorDead_Func,
      'gt_RemoveBunkerTextTags_Func': gt_RemoveBunkerTextTags_Func,
      'gt_ReviveP02NydusWorm_Func': gt_ReviveP02NydusWorm_Func,
      'gt_ReviveP04NydusWorm_Func': gt_ReviveP04NydusWorm_Func,
      'gt_SalvageBunkersDisableRetreatTransmission_Func': gt_SalvageBunkersDisableRetreatTransmission_Func,
      'gt_ShowBunkerTextTags_Func': gt_ShowBunkerTextTags_Func,
      'gt_SpineCrawlerIncursion1_Func': gt_SpineCrawlerIncursion1_Func,
      'gt_SpineCrawlerIncursion2_Func': gt_SpineCrawlerIncursion2_Func,
      'gt_SpineCrawlerIncursion3_Func': gt_SpineCrawlerIncursion3_Func,
      'gt_StartAI_Func': gt_StartAI_Func,
      'gt_StartDropPodTimers_Func': gt_StartDropPodTimers_Func,
      'gt_StartFirstZergWaveSpecial_Func': gt_StartFirstZergWaveSpecial_Func,
      'gt_StartGame_Func': gt_StartGame_Func,
      'gt_StartTimers_Func': gt_StartTimers_Func,
      'gt_StrandedRebelMarinesTiming_Func': gt_StrandedRebelMarinesTiming_Func,
      'gt_TaurenMarineSighted_Func': gt_TaurenMarineSighted_Func,
      'gt_TaurenOuthouseLaunch_Func': gt_TaurenOuthouseLaunch_Func,
      'gt_TipBunkerQ_Func': gt_TipBunkerQ_Func,
      'gt_TipEngineeringBayQ_Func': gt_TipEngineeringBayQ_Func,
      'gt_TipMissileTurretQ_Func': gt_TipMissileTurretQ_Func,
      'gt_TipReactorQ_Func': gt_TipReactorQ_Func,
      'gt_TipRepairQ_Func': gt_TipRepairQ_Func,
      'gt_TipStoryModeQ_Func': gt_TipStoryModeQ_Func,
      'gt_TransitiontoDawn_Func': gt_TransitiontoDawn_Func,
      'gt_Transmission10MinuteWarningQ_Func': gt_Transmission10MinuteWarningQ_Func,
      'gt_Transmission5MinuteWarningQ_Func': gt_Transmission5MinuteWarningQ_Func,
      'gt_TransmissionCallForRetreatQ_Func': gt_TransmissionCallForRetreatQ_Func,
      'gt_TransmissionFirstZergWaveIncomingQ_Func': gt_TransmissionFirstZergWaveIncomingQ_Func,
      'gt_TransmissionLastMinuteQ_Func': gt_TransmissionLastMinuteQ_Func,
      'gt_TransmissionRebelMarines01MaydayQ_Func': gt_TransmissionRebelMarines01MaydayQ_Func,
      'gt_TransmissionRebelMarines01RescuedQ_Func': gt_TransmissionRebelMarines01RescuedQ_Func,
      'gt_TransmissionRebelMarines02MaydayQ_Func': gt_TransmissionRebelMarines02MaydayQ_Func,
      'gt_TransmissionRebelMarines02RescuedQ_Func': gt_TransmissionRebelMarines02RescuedQ_Func,
      'gt_TransmissionRebelMarines03MaydayQ_Func': gt_TransmissionRebelMarines03MaydayQ_Func,
      'gt_TransmissionRebelMarines03RescuedQ_Func': gt_TransmissionRebelMarines03RescuedQ_Func,
      'gt_TransmissionTychusIncomingAirUnitsQ_Func': gt_TransmissionTychusIncomingAirUnitsQ_Func,
      'gt_VictoryBridgeZerg_Func': gt_VictoryBridgeZerg_Func,
      'gt_VictoryCheat_Func': gt_VictoryCheat_Func,
      'gt_VictoryCinematicEnd_Func': gt_VictoryCinematicEnd_Func,
      'gt_VictoryCinematic_Func': gt_VictoryCinematic_Func,
      'gt_VictoryCleanup_Func': gt_VictoryCleanup_Func,
      'gt_VictoryDropPods_Func': gt_VictoryDropPods_Func,
      'gt_VictoryHoldOutCompleted_Func': gt_VictoryHoldOutCompleted_Func,
      'gt_VictoryMutas_Func': gt_VictoryMutas_Func,
      'gt_VictoryNydusSpawn01_Func': gt_VictoryNydusSpawn01_Func,
      'gt_VictoryNydusSpawn02_Func': gt_VictoryNydusSpawn02_Func,
      'gt_VictoryNydusSpawn03_Func': gt_VictoryNydusSpawn03_Func,
      'gt_VictoryNydusSpawn04_Func': gt_VictoryNydusSpawn04_Func,
      'gt_VictoryNydusSpawn05_Func': gt_VictoryNydusSpawn05_Func,
      'gt_VictoryNydusSpawn06_Func': gt_VictoryNydusSpawn06_Func,
      'gt_VictoryQ_Func': gt_VictoryQ_Func,
      'gt_VictorySetup_Func': gt_VictorySetup_Func,
      'gt_Victory_Func': gt_Victory_Func,
      'gt_ZergDropPodExpansion1_Func': gt_ZergDropPodExpansion1_Func,
      'gt_ZergDropPodExpansion2_Func': gt_ZergDropPodExpansion2_Func,
      'gt_ZergDropPodExpansion3_Func': gt_ZergDropPodExpansion3_Func,
      'gt_ZergDropPodExpansion4_Func': gt_ZergDropPodExpansion4_Func,
      'gt_ZergP02EarlyNydusWave_Func': gt_ZergP02EarlyNydusWave_Func,
      'gt_ZergP02EndGameNydusWorms_Func': gt_ZergP02EndGameNydusWorms_Func,
      'gt_ZergP02LateNydusWave_Func': gt_ZergP02LateNydusWave_Func,
      'gt_ZergP03EndGameNydusWorms_Func': gt_ZergP03EndGameNydusWorms_Func,
      'gt_ZergP04EarlyNydusWave_Func': gt_ZergP04EarlyNydusWave_Func,
      'gt_ZergP04EndGameNydusWorms_Func': gt_ZergP04EndGameNydusWorms_Func,
      'gt_ZergP04LateNydusWave_Func': gt_ZergP04LateNydusWave_Func,
    }
    rt.registerHandlers(triggerHandlers)
    return {
      initMap() { InitMap() },
    }
  },
}
