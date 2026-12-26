// PLACEHOLDER_SC2: Auto-transpiled from StarCraft II TRaynor02 MapScript.galaxy
// Pure deterministic 20 Hz TypeScript coroutine module. Do not edit by hand.
// eslint-disable @typescript-eslint/no-explicit-any
import type { GalaxyMissionModule, GalaxyRuntimeHost } from '../galaxy-host.ts'

export const missionScript: GalaxyMissionModule = {
  id: 'TRaynor02',
  mount(rt: GalaxyRuntimeHost) {
    function create_gs_RECORD_DominionGuard(): any { return { lv_unit: null, lv_position: null, lv_interestArea: null } }
    let gv_pLAYER_01_USER: any = 1;
    let gv_pLAYER_02_DOMINION: any = 2;
    let gv_pLAYER_03_COLONISTS: any = 3;
    let gv_pLAYER_04_REBELS: any = 4;
    let gv_pLAYER_05_PATROL: any = 5;
    let gv_gameOver: any = false;
    let gv_inCinematic: any = false;
    let gv_startingSCVs: any = null;
    let gv_initialOrderGiven: any = false;
    let gv_supplyDropship: any = null;
    let gv_supplySCV: any = null;
    let gv_supplyHelperTXT: any = 0;
    let gv_sCVDropship: any = null;
    let gv_sCVCargoDrop: any = 0;
    let gv_sCVReinforcement: any = null;
    let gv_sCVHelperTXT: any = 0;
    let gv_initialAttackSquad: any = null;
    let gv_dominionAttackSquadSize: any = 0;
    let gv_marinesRescued: any = null;
    let gv_medicBarracks: any = null;
    let gv_rebelBeacon: any = null;
    let gv_dominionGuards: any = Array.from({length: (32) + 1}, () => create_gs_RECORD_DominionGuard());
    let gv_dominionGuardsSize: any = 0;
    let gv_hellions: any = null;
    let gv_mineGuardPairs: any = 0;
    let gv_guardsKilled: any = 0;
    let gv_mineGuardGroup: any = null;
    let gv_mineGuardsDefeated: any = false;
    let gv_mineGuardsState: any = 0;
    let gv_marineTaunter: any = null;
    let gv_lowerAnimation: any = false;
    let gv_artifactRevealer: any = null;
    let gv_commandCenterPing: any = null;
    let gv_barracksPing: any = null;
    let gv_geyserPing: any = null;
    let gv_sCVTrained: any = false;
    let gv_marineTrained: any = false;
    let gv_refineryButtonPressed: any = false;
    let gv_achievementHardTimer: any = null;
    let gv_medicsTrained: any = 0;
    let gv_palletsCollected: any = 0;
    let gv_numberOfPallets: any = 0;
    let gv_objectiveDominionBase: any = 0;
    let gv_dominionBasePing: any = 0;
    let gv_objectiveRebels: any = 0;
    let gv_rebelPing: any = 0;
    let gv_victoryCinematicCompleted: any = false;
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
    let gt_InitialOrderGiven: any = null;
    let gt_TutorialReviewQ: any = null;
    let gt_BuildMarinesandSCVsQ: any = null;
    let gt_ProdQ: any = null;
    let gt_SupplySafetyQ: any = null;
    let gt_SupplySafetyCreateDrop: any = null;
    let gt_SupplySafetyTXT: any = null;
    let gt_SupplySafetyTXTkiller: any = null;
    let gt_DropshipRemover: any = null;
    let gt_SCVSafetySpawnQ: any = null;
    let gt_SCVSafetyCreateDrop: any = null;
    let gt_SCVSafetyTXT: any = null;
    let gt_SCVSafetyTXTkiller: any = null;
    let gt_SCVCargoUnload: any = null;
    let gt_SupplyDepotLoweredRaised: any = null;
    let gt_SupplyDepotBuilt: any = null;
    let gt_BarracksBuilt: any = null;
    let gt_SCVTrained: any = null;
    let gt_MedicTrained: any = null;
    let gt_BuildRefineryButtonPressed: any = null;
    let gt_BuildSCVButtonPressed: any = null;
    let gt_BuildMarineButtonPressed: any = null;
    let gt_DominionAttackerSquads: any = null;
    let gt_MedicEnergy: any = null;
    let gt_RebelsTriggeredProximity: any = null;
    let gt_RebelsTriggeredMarineCount: any = null;
    let gt_RebelsTriggeredQ: any = null;
    let gt_RebelsCompleteQ: any = null;
    let gt_RebelsDestroyed: any = null;
    let gt_RebelsRescuedQ: any = null;
    let gt_Colonist1Q: any = null;
    let gt_Colonist2Q: any = null;
    let gt_Colonist3Q: any = null;
    let gt_Colonist4Q: any = null;
    let gt_Colonist5Q: any = null;
    let gt_Colonist6Q: any = null;
    let gt_Colonist7Q: any = null;
    let gt_DominonGuardsInitialization: any = null;
    let gt_DominionGuards1: any = null;
    let gt_DominionGuards2: any = null;
    let gt_HellionAttack: any = null;
    let gt_HellionQ: any = null;
    let gt_MineGuardsActivate: any = null;
    let gt_MineGuardsLoop: any = null;
    let gt_MineGuardsDefeated: any = null;
    let gt_Despawning: any = null;
    let gt_MarineTauntQ: any = null;
    let gt_BunkerDeathQ: any = null;
    let gt_BarracksFactoryQ: any = null;
    let gt_ArtifactReveal: any = null;
    let gt_RockMiners: any = null;
    let gt_MinerLeft: any = null;
    let gt_MinerTop: any = null;
    let gt_MinerRight: any = null;
    let gt_MinerDespawn: any = null;
    let gt_StartAI: any = null;
    let gt_StartUpgradesH: any = null;
    let gt_StartUpgradesI: any = null;
    let gt_DominionAttackWaves: any = null;
    let gt_DominionRebelResponseWave: any = null;
    let gt_AttackWaveDivert: any = null;
    let gt_AIMinerals: any = null;
    let gt_AIGas: any = null;
    let gt_AICrippled: any = null;
    let gt_CampaignTipsQ: any = null;
    let gt_TipTutorialVideosQ: any = null;
    let gt_SCVTipQ: any = null;
    let gt_VespeneGasTipQ: any = null;
    let gt_TechLabTipQ: any = null;
    let gt_MedicTipQ: any = null;
    let gt_ResourceCachesTipQ: any = null;
    let gt_SupplyTipQ: any = null;
    let gt_StatMedicTrained: any = null;
    let gt_ResourcePalletPickups: any = null;
    let gt_DefeatBaseDead: any = null;
    let gt_VictoryDominionOutpostCompleted: any = null;
    let gt_Victory: any = null;
    let gt_Defeat: any = null;
    let gt_VictoryCheat: any = null;
    let gt_DefeatCheat: any = null;
    let gt_ObjectiveDestroytheDominionBaseCreate: any = null;
    let gt_ObjectiveDestroytheDominionBaseDiscoverQ: any = null;
    let gt_ObjectiveDestroytheDominionBaseComplete: any = null;
    let gt_ObjectiveRebelsCreate: any = null;
    let gt_ObjectiveRebelsDiscover: any = null;
    let gt_ObjectiveRebelsComplete: any = null;
    let gt_ObjectiveRebelsFailed: any = null;
    let gt_BriefingQ: any = null;
    let gt_BriefingScene00: any = null;
    let gt_BriefingScene01: any = null;
    let gt_BriefingScene02: any = null;
    let gt_LowerCrane: any = null;
    let gt_VictoryQ: any = null;
    let gt_VictorySetup: any = null;
    let gt_VictoryCinematic: any = null;
    let gt_VictoryCinematicEnd: any = null;
    let gt_VictoryCleanup: any = null;
    let gt_RaiseCrane: any = null;
    let gt_VictoryMarinePatrol: any = null;

    function InitLibs(): any {
      rt.fn.libNtve_InitLib();
      rt.fn.libLbty_InitLib();
      rt.fn.libCamp_InitLib();
    }
    function InitGlobals(): any {
      let init_i: any = 0;
      (gv_gameOver = false);
      (gv_inCinematic = false);
      (gv_startingSCVs = rt.fn.UnitGroupEmpty());
      (gv_initialOrderGiven = false);
      (gv_supplyDropship = null);
      (gv_supplySCV = null);
      (gv_supplyHelperTXT = rt.C.c_textTagNone);
      (gv_sCVDropship = null);
      (gv_sCVCargoDrop = 0);
      (gv_sCVReinforcement = rt.fn.UnitGroupEmpty());
      (gv_sCVHelperTXT = rt.C.c_textTagNone);
      (gv_initialAttackSquad = rt.fn.UnitGroupEmpty());
      (gv_dominionAttackSquadSize = 0);
      (gv_marinesRescued = rt.fn.UnitGroupEmpty());
      (gv_medicBarracks = null);
      (gv_rebelBeacon = null);
      (init_i = 0);
      let __guard_1 = 0;
      while ((init_i <= 31)) {
        if (++__guard_1 > 50000) break;
        (gv_dominionGuards[init_i].lv_unit = null);
        (gv_dominionGuards[init_i].lv_position = null);
        (gv_dominionGuards[init_i].lv_interestArea = null);
        (init_i = (init_i + 1));
      }
      (gv_dominionGuardsSize = 0);
      (gv_hellions = rt.fn.UnitGroupEmpty());
      (gv_mineGuardPairs = 4);
      (gv_guardsKilled = 0);
      (gv_mineGuardGroup = rt.fn.UnitGroupEmpty());
      (gv_mineGuardsDefeated = false);
      (gv_mineGuardsState = 0);
      (gv_marineTaunter = null);
      (gv_lowerAnimation = true);
      (gv_artifactRevealer = null);
      (gv_commandCenterPing = null);
      (gv_barracksPing = null);
      (gv_geyserPing = null);
      (gv_sCVTrained = false);
      (gv_marineTrained = false);
      (gv_refineryButtonPressed = false);
      (gv_achievementHardTimer = rt.fn.TimerCreate());
      (gv_medicsTrained = 0);
      (gv_palletsCollected = 0);
      (gv_numberOfPallets = 0);
      (gv_objectiveDominionBase = rt.C.c_invalidObjectiveId);
      (gv_dominionBasePing = rt.C.c_invalidPingId);
      (gv_objectiveRebels = rt.C.c_invalidObjectiveId);
      (gv_rebelPing = rt.C.c_invalidPingId);
      (gv_victoryCinematicCompleted = false);
    }
    function gf_CreateInfoText(lp_chosenUnit: any): any {
      let auto08BE992F_val: any = "";
      (auto08BE992F_val = rt.fn.UnitGetType(lp_chosenUnit));
      if (rt.eq(auto08BE992F_val, "CommandCenter")) {
        rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/E64A5DCD"), rt.fn.StringExternal("Param/Value/5F57FEAF"), rt.fn.StringExternal("Param/Value/8BC6DA5C"));
        rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
      } else {
        if (rt.eq(auto08BE992F_val, "Barracks")) {
          rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/082D660C"), rt.fn.StringExternal("Param/Value/3DED6760"), rt.fn.StringExternal("Param/Value/315FAFA9"));
          rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
        } else {
          if (rt.eq(auto08BE992F_val, "SupplyDepot")) {
            rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/4FEBF75F"), rt.fn.StringExternal("Param/Value/67C1B22E"), rt.fn.StringExternal("Param/Value/C9F1F8E6"));
            rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
          } else {
            if (rt.eq(auto08BE992F_val, "SupplyDepotLowered")) {
              rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/7AD4780A"), rt.fn.StringExternal("Param/Value/B469D2B4"), rt.fn.StringExternal("Param/Value/436ADBC9"));
              rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
            } else {
              if (rt.eq(auto08BE992F_val, "SCV")) {
                rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/BAFF2804"), rt.fn.StringExternal("Param/Value/A3A30B03"), rt.fn.StringExternal("Param/Value/DE2A16B2"));
                rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
              } else {
                if (rt.eq(auto08BE992F_val, "Medic")) {
                  rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/0298E5C5"), rt.fn.StringExternal("Param/Value/D2FCCA4E"), rt.fn.StringExternal("Param/Value/C84857DE"));
                  rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                } else {
                  if (rt.eq(auto08BE992F_val, "MineralField")) {
                    rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/3874BE18"), rt.fn.StringExternal("Param/Value/D2CA8D27"), rt.fn.StringExternal("Param/Value/EBDA9E89"));
                    rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                  } else {
                    if (rt.eq(auto08BE992F_val, "VespeneGeyser")) {
                      rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/AA758DDC"), rt.fn.StringExternal("Param/Value/0C325DA5"), rt.fn.StringExternal("Param/Value/29F1550E"));
                      rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                    } else {
                      if (rt.eq(auto08BE992F_val, "Beacon_Terran")) {
                        if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
                          rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/6C1DC930"), rt.fn.StringExternal("Param/Value/E355EE50"), rt.fn.StringExternal("Param/Value/7BE218AF"));
                          rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                        } else {
                          rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/0DC99D36"), rt.fn.StringExternal("Param/Value/553C5320"), rt.fn.StringExternal("Param/Value/0B80F9CB"));
                        }
                      } else {
                        if (rt.eq(auto08BE992F_val, "PalletMinerals")) {
                          if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
                            rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/29FB49B3"), rt.fn.StringExternal("Param/Value/A4D579C0"), rt.fn.StringExternal("Param/Value/B796C5DF"));
                            rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                          } else {
                            rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/5D83C509"), rt.fn.StringExternal("Param/Value/7EFFD911"), rt.fn.StringExternal("Param/Value/A4B6BC33"));
                          }
                        } else {
                          if (rt.eq(auto08BE992F_val, "PalletGas")) {
                            if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
                              rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/A089141C"), rt.fn.StringExternal("Param/Value/C9C6EF31"), rt.fn.StringExternal("Param/Value/E20B6E76"));
                              rt.fn.UnitSetState(lp_chosenUnit, rt.C.c_unitStateTooltipable, true);
                            } else {
                              rt.fn.UnitSetInfoText(lp_chosenUnit, rt.fn.StringExternal("Param/Value/7EC9B6E6"), rt.fn.StringExternal("Param/Value/700B4B10"), rt.fn.StringExternal("Param/Value/369CE5DF"));
                            }
                          } else {
                            rt.fn.UnitClearInfoText(lp_chosenUnit);
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    function gf_AddDominionGuard(lp_unit: any, lp_region: any): any {
      if ((rt.eq(rt.fn.UnitIsAlive(lp_unit), true))) {
        (gv_dominionGuardsSize += 1);
        (gv_dominionGuards[gv_dominionGuardsSize].lv_unit = lp_unit);
        (gv_dominionGuards[gv_dominionGuardsSize].lv_position = rt.fn.UnitGetPosition(lp_unit));
        (gv_dominionGuards[gv_dominionGuardsSize].lv_interestArea = lp_region);
      } else {
      }
    }
    function gf_SetAttackWaveParameters(): any {
      rt.fn.AIAttackWaveSetGatherPoint(gv_pLAYER_02_DOMINION, rt.fn.PointFromId(292));
      if (((rt.eq(rt.fn.UnitIsAlive(gv_medicBarracks), true)) && (rt.eq(rt.fn.UnitGetOwner(gv_medicBarracks), gv_pLAYER_01_USER)))) {
        rt.fn.AIAttackWaveSetTargetPoint(gv_pLAYER_02_DOMINION, rt.fn.UnitGetPosition(gv_medicBarracks));
      } else {
        rt.fn.AIAttackWaveSetTargetPlayer(gv_pLAYER_02_DOMINION, rt.fn.PlayerGroupSingle(gv_pLAYER_01_USER));
      }
    }
    function* gt_Initialization_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_LoadCampaignData(2);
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
      rt.fn.TechTreeUnitAllow(gv_pLAYER_01_USER, "BarracksTechLab", true);
      rt.fn.libCamp_gf_EnableCampaignTechUnit(true, 6, gv_pLAYER_01_USER);
      return true;
    }
    function gt_Init01Technology_Init(): any {
      (gt_Init01Technology = rt.fn.TriggerCreate("gt_Init01Technology_Func"));
    }
    function* gt_Init02Players_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_01_USER, gv_pLAYER_02_DOMINION, 5);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_01_USER, gv_pLAYER_03_COLONISTS, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_01_USER, gv_pLAYER_04_REBELS, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_01_USER, gv_pLAYER_05_PATROL, 5);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_02_DOMINION, gv_pLAYER_03_COLONISTS, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_02_DOMINION, gv_pLAYER_04_REBELS, 5);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_02_DOMINION, gv_pLAYER_05_PATROL, 2);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_03_COLONISTS, gv_pLAYER_04_REBELS, 1);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_03_COLONISTS, gv_pLAYER_05_PATROL, 7);
      rt.fn.libNtve_gf_SetAlliance(gv_pLAYER_04_REBELS, gv_pLAYER_05_PATROL, 5);
      rt.fn.PlayerSetAlliance(gv_pLAYER_03_COLONISTS, rt.C.c_allianceIdPushable, gv_pLAYER_01_USER, true);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, rt.fn.libNtve_gf_DifficultyValueInt(200, 100, 100, 100));
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER_02_DOMINION, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER_02_DOMINION, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER_04_REBELS, rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerModifyPropertyInt(gv_pLAYER_04_REBELS, rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 5000);
      rt.fn.PlayerSetState(gv_pLAYER_03_COLONISTS, rt.C.c_playerStateShowScore, false);
      rt.fn.PlayerSetState(gv_pLAYER_04_REBELS, rt.C.c_playerStateShowScore, false);
      rt.fn.PlayerSetState(gv_pLAYER_05_PATROL, rt.C.c_playerStateShowScore, false);
      return true;
    }
    function gt_Init02Players_Init(): any {
      (gt_Init02Players = rt.fn.TriggerCreate("gt_Init02Players_Func"));
    }
    function* gt_Init03Units_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("SCV", gv_pLAYER_01_USER, rt.fn.RegionFromId(26), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_2 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_2 > 50000) break;
        rt.fn.UnitGroupAdd(gv_startingSCVs, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      gf_CreateInfoText(rt.fn.UnitFromId(606));
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.UnitFromId(18));
        gf_CreateInfoText(rt.fn.UnitFromId(106));
        gf_CreateInfoText(rt.fn.UnitFromId(149));
        gf_CreateInfoText(rt.fn.UnitFromId(1024));
        gf_CreateInfoText(rt.fn.UnitFromId(90));
        gf_CreateInfoText(rt.fn.UnitFromId(591));
        gf_CreateInfoText(rt.fn.UnitFromId(28));
        rt.fn.UnitGroupLoopBegin(gv_startingSCVs);
        let __guard_3 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_3 > 50000) break;
          gf_CreateInfoText(rt.fn.UnitGroupLoopCurrent());
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("MineralField", 0, rt.fn.RegionFromId(30), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        let __guard_4 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_4 > 50000) break;
          gf_CreateInfoText(rt.fn.UnitGroupLoopCurrent());
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Medic", gv_pLAYER_04_REBELS, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        let __guard_5 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_5 > 50000) break;
          gf_CreateInfoText(rt.fn.UnitGroupLoopCurrent());
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
      } else {
      }
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("PalletMinerals", 0, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_6 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_6 > 50000) break;
        (gv_numberOfPallets += 1);
        gf_CreateInfoText(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("PalletGas", 0, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_7 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_7 > 50000) break;
        (gv_numberOfPallets += 1);
        gf_CreateInfoText(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.TriggerExecute(gt_DominonGuardsInitialization, true, false);
      (gv_initialAttackSquad = rt.fn.UnitGroup("Marine", gv_pLAYER_05_PATROL, rt.fn.RegionFromId(22), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      (gv_dominionAttackSquadSize = rt.fn.UnitGroupCount(gv_initialAttackSquad, rt.C.c_unitCountAlive));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Hut", gv_pLAYER_03_COLONISTS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_8 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_8 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTargetable, false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("TerranBuggy", gv_pLAYER_03_COLONISTS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_9 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_9 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTargetable, false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("MinerMale", gv_pLAYER_03_COLONISTS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_10 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_10 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateTargetable, false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(1314)), rt.C.c_animNameDefault, "Stand Work 02", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.UnitSetState(rt.fn.UnitFromId(227), rt.C.c_unitStateFidget, false);
      rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitFromId(227), true);
      rt.fn.UnitSetState(rt.fn.UnitFromId(1314), rt.C.c_unitStateFidget, false);
      rt.fn.libNtve_gf_PauseUnit(rt.fn.UnitFromId(1314), true);
      (gv_rebelBeacon = rt.fn.UnitFromId(606));
      (gv_medicBarracks = rt.fn.UnitFromId(149));
      rt.fn.TriggerExecute(gt_MedicEnergy, true, false);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1187), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1188), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1189), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(1190), rt.fn.Order(rt.fn.AbilityCommand("move", 2)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionFromId(18), "TRaynor02Crane", rt.C.c_animNameDefault, "Stand 02", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.TriggerExecute(gt_RockMiners, true, false);
      rt.fn.TriggerExecute(gt_MinerLeft, true, false);
      rt.fn.TriggerExecute(gt_MinerTop, true, false);
      rt.fn.TriggerExecute(gt_MinerRight, true, false);
      rt.fn.UnitGroupAdd(gv_hellions, rt.fn.UnitFromId(430));
      rt.fn.UnitGroupAdd(gv_hellions, rt.fn.UnitFromId(87));
      rt.fn.UnitGroupAdd(gv_hellions, rt.fn.UnitFromId(367));
      rt.fn.UnitGroupAdd(gv_hellions, rt.fn.UnitFromId(431));
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_pLAYER_02_DOMINION, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_11 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_11 > 50000) break;
        rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "StatusSet MarinePortrait 7");
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_pLAYER_05_PATROL, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_12 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_12 > 50000) break;
        rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "StatusSet MarinePortrait 7");
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_13 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_13 > 50000) break;
        rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "StatusSet MarinePortrait 21");
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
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
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor02MusicMain", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, true);
      return true;
    }
    function gt_Init04Music_Init(): any {
      (gt_Init04Music = rt.fn.TriggerCreate("gt_Init04Music_Func"));
    }
    function* gt_Init05Environment_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.GameSetBackground(rt.C.c_backgroundFixed, null, 100.0);
      rt.fn.GameTimeOfDaySet("08:00:00");
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.VisRevealerCreate(gv_pLAYER_01_USER, rt.fn.RegionFromId(19));
      (gv_artifactRevealer = rt.fn.VisRevealerLastCreated());
      rt.fn.VisRevealerEnable(gv_artifactRevealer, false);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(2), rt.fn.RegionFromId(2), gv_pLAYER_01_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(11), rt.fn.RegionFromId(12), gv_pLAYER_01_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(21), rt.fn.RegionFromId(21), gv_pLAYER_01_USER);
      rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(28), rt.fn.RegionFromId(28), gv_pLAYER_01_USER);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        rt.fn.libLbty_gf_AutoRevealRegion(rt.fn.RegionFromId(8), rt.fn.RegionFromId(8), gv_pLAYER_01_USER);
      } else {
      }
      return true;
    }
    function gt_Init05Environment_Init(): any {
      (gt_Init05Environment = rt.fn.TriggerCreate("gt_Init05Environment_Func"));
    }
    function* gt_Init06Difficulties_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto3687E612_val: any = 0;
      if ((!runActions)) {
        return true;
      }
      (auto3687E612_val = rt.fn.PlayerDifficulty(gv_pLAYER_01_USER));
      if (rt.eq(auto3687E612_val, 1)) {
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER_02_DOMINION, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
        rt.fn.PlayerModifyPropertyInt(gv_pLAYER_05_PATROL, rt.C.c_playerPropHandicap, rt.C.c_playerPropOperSetTo, 50);
      } else {
        if (rt.eq(auto3687E612_val, 2)) {
        } else {
          if (rt.eq(auto3687E612_val, 3)) {
            rt.fn.AISetDifficulty(gv_pLAYER_02_DOMINION, rt.C.c_diffRepairDamage, true);
            rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranInfantryArmorsLevel1", 1);
            rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleArmorsLevel1", 1);
            rt.fn.TriggerEnable(gt_AICrippled, false);
          } else {
            if (rt.eq(auto3687E612_val, 4)) {
              rt.fn.AISetDifficulty(gv_pLAYER_02_DOMINION, rt.C.c_diffRepairDamage, true);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranInfantryArmorsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranInfantryWeaponsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleArmorsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleWeaponsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_05_PATROL, "TerranVehicleArmorsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_05_PATROL, "TerranVehicleWeaponsLevel1", 1);
              rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "NeosteelFrame", 1);
              rt.fn.TriggerEnable(gt_AICrippled, false);
            } else {
            }
          }
        }
      }
      (gv_mineGuardPairs = rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 2));
      rt.fn.UnitCargoCreate(rt.fn.UnitFromId(5), "Marine", rt.fn.libNtve_gf_DifficultyValueInt(2, 3, 4, 6));
      return true;
    }
    function gt_Init06Difficulties_Init(): any {
      (gt_Init06Difficulties = rt.fn.TriggerCreate("gt_Init06Difficulties_Func"));
    }
    function* gt_Init07Help_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/AA5B6118"), rt.fn.StringExternal("Param/Value/A9CFF182"), "Assets\\Textures\\btn-unit-terran-marine.dds", "Assets\\Textures\\video_tutorial_terran_unit_production.ogv");
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/7CBDAD7D"), rt.fn.StringExternal("Param/Value/1489A356"), "Assets\\Textures\\icon-mineral-terran.dds", "Assets\\Textures\\video_tutorial_resource_collection.ogv");
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/F5878C5F"), rt.fn.StringExternal("Param/Value/459758FC"), "Assets\\Textures\\icon-supply-terran.dds", "Assets\\Textures\\video_tutorial_terran_supply.ogv");
      rt.fn.libCamp_gf_CreateCampaignTutorial(rt.fn.StringExternal("Param/Value/09D741B1"), rt.fn.StringExternal("Param/Value/B32015BB"), "Assets\\Textures\\btn-building-terran-commandcenter.dds", "Assets\\Textures\\video_tutorial_terran_base_construction.ogv");
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("SCV", false, gv_pLAYER_01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Marine", false, gv_pLAYER_01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Medic", false, gv_pLAYER_01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Hellion", false, gv_pLAYER_01_USER);
      rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("Bunker", false, gv_pLAYER_01_USER);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("WarPig", false, gv_pLAYER_01_USER);
      } else {
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 0), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("DevilDog", false, gv_pLAYER_01_USER);
      } else {
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 1), 1))) {
        rt.fn.libCamp_gf_AddUnitTypeToUnitHelpPanel("SiegeTank", false, gv_pLAYER_01_USER);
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
      rt.fn.TriggerExecute(gt_StartAI, true, false);
      rt.fn.TriggerExecute(gt_StartUpgradesH, true, false);
      rt.fn.TriggerExecute(gt_StartUpgradesI, true, false);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.UnitSelect(rt.fn.UnitGroupUnit(rt.fn.UnitGroup("CommandCenter", gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), 1), gv_pLAYER_01_USER, true);
      rt.fn.UIAlertUnit("Trigger", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/5DF05CC8"), null, rt.fn.UnitFromId(18));
      rt.fn.VisExploreArea(gv_pLAYER_01_USER, rt.fn.RegionFromId(23), true, false);
      rt.fn.libNtve_gf_CinematicMode(false, rt.fn.PlayerGroupAll(), 1.5);
      rt.fn.libNtve_gf_GlobalCinematicSetting(false);
      rt.fn.libNtve_gf_SwooshCamera(gv_pLAYER_01_USER, (((rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance)) + 8.0)), rt.fn.CameraInfoGetValue(rt.fn.CameraInfoDefault(), rt.C.c_cameraValueDistance), rt.fn.CameraInfoGetTarget(rt.fn.CameraInfoFromId(1117)), 1.5);
      rt.fn.CinematicFade(true, 1.5, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, true);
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
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1))) {
        rt.fn.TimerStart(gv_achievementHardTimer, 600.0, false, rt.C.c_timeAI);
      } else {
      }
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      (yield* rt.TriggerExecuteWait(gt_ObjectiveDestroytheDominionBaseDiscoverQ, true, true));
      (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
      (yield* rt.TriggerExecuteWait(gt_TutorialReviewQ, true, true));
      (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
      (yield* rt.TriggerExecuteWait(gt_BuildMarinesandSCVsQ, true, true));
      rt.fn.TriggerExecute(gt_MedicTipQ, true, false);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
      (yield* rt.TriggerExecuteWait(gt_SCVTipQ, true, true));
      rt.fn.TriggerExecute(gt_CampaignTipsQ, true, false);
      (yield* rt.gen.Wait(60.0, rt.C.c_timeReal));
      (yield* rt.TriggerExecuteWait(gt_VespeneGasTipQ, true, true));
      return true;
    }
    function gt_StartGame_Init(): any {
      (gt_StartGame = rt.fn.TriggerCreate("gt_StartGame_Func"));
    }
    function* gt_InitialOrderGiven_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_initialOrderGiven = true);
      return true;
    }
    function gt_InitialOrderGiven_Init(): any {
      (gt_InitialOrderGiven = rt.fn.TriggerCreate("gt_InitialOrderGiven_Func"));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("move", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("attack", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("BarracksTrain", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("CommandCenterTrain", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("SCVHarvest", 0));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("TerranBuild", 3));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("TerranBuild", 2));
      rt.fn.TriggerAddEventUnitOrder(gt_InitialOrderGiven, null, rt.fn.AbilityCommand("TerranBuild", 1));
    }
    function* gt_TutorialReviewQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      if (((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1)))) {
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Adjutant00001", 0), rt.C.c_transmissionDurationAdd, 1.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        if ((rt.eq(gv_initialOrderGiven, false))) {
          (yield* rt.gen.Wait(0.3, rt.C.c_timeGame));
          rt.fn.SoundPlay(rt.fn.SoundLink("UI_Starmap_Popup", 2), rt.fn.PlayerGroupAll(), 100.0, 0.0);
          rt.fn.HelpPanelDisplayPage(rt.fn.PlayerGroupAll(), rt.C.c_helpPanelPageTutorials);
          (yield* rt.gen.Wait(0.3, rt.C.c_timeGame));
        } else {
          rt.fn.TriggerExecute(gt_TipTutorialVideosQ, true, false);
        }
      } else {
        rt.fn.TriggerExecute(gt_TipTutorialVideosQ, true, false);
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TutorialReviewQ_Init(): any {
      (gt_TutorialReviewQ = rt.fn.TriggerCreate("gt_TutorialReviewQ_Func"));
    }
    function* gt_BuildMarinesandSCVsQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Raynor00003", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      if ((rt.eq(gv_marineTrained, false))) {
        if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
          rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(106), "BriefingUnitSelectLarge", "Target");
          (gv_barracksPing = rt.fn.libNtve_gf_ActorLastCreated());
        } else {
        }
        rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("BarracksTrain", 0), true);
      } else {
      }
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Raynor00037", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      if ((rt.eq(gv_sCVTrained, false))) {
        if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
          rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(18), "BriefingUnitSelectLarge", "Target");
          (gv_commandCenterPing = rt.fn.libNtve_gf_ActorLastCreated());
        } else {
        }
        rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("CommandCenterTrain", 0), true);
      } else {
      }
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.PortraitSetVisible(rt.fn.libNtve_gf_CinematicPortrait(4), rt.fn.PlayerGroupAll(), false, false);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_BuildMarinesandSCVsQ_Init(): any {
      (gt_BuildMarinesandSCVsQ = rt.fn.TriggerCreate("gt_BuildMarinesandSCVsQ_Func"));
    }
    function* gt_ProdQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(gt_HellionQ), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!(((rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed) >= 55))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(gv_gameOver, true))) {
        return true;
      } else {
      }
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("THanson02Raynor00029", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ProdQ_Init(): any {
      (gt_ProdQ = rt.fn.TriggerCreate("gt_ProdQ_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_ProdQ, gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed);
    }
    function* gt_SupplySafetyQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!(((rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed) >= rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesMade)))))) {
          return false;
        }
        if ((!(((((((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepot", rt.C.c_techCountQueuedOrBetter) <= 0)) && ((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepotLowered", rt.C.c_techCountQueuedOrBetter) <= 1)))) || ((((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepot", rt.C.c_techCountQueuedOrBetter) <= 1)) && ((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepotLowered", rt.C.c_techCountQueuedOrBetter) <= 0))))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.Wait(60.0, rt.C.c_timeGame));
      if (((rt.eq(rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed), rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesMade))) && ((((((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepot", rt.C.c_techCountQueuedOrBetter) <= 0)) && ((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepotLowered", rt.C.c_techCountQueuedOrBetter) <= 1)))) || ((((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepot", rt.C.c_techCountQueuedOrBetter) <= 1)) && ((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SupplyDepotLowered", rt.C.c_techCountQueuedOrBetter) <= 0)))))))) {
        rt.fn.TriggerExecute(gt_SupplySafetyCreateDrop, true, false);
        rt.fn.TriggerEnable(gt_SupplySafetyTXT, true);
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TutorialAdjutant00028", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.TriggerQueueExit();
      } else {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), true);
      }
      return true;
    }
    function gt_SupplySafetyQ_Init(): any {
      (gt_SupplySafetyQ = rt.fn.TriggerCreate("gt_SupplySafetyQ_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_SupplySafetyQ, gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed);
    }
    function* gt_SupplySafetyCreateDrop_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "SpecialOpsDropship", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(472));
      (gv_supplyDropship = rt.fn.UnitLastCreated());
      rt.fn.UnitSetState(gv_supplyDropship, rt.C.c_unitStateSelectable, false);
      rt.fn.UnitSetState(gv_supplyDropship, rt.C.c_unitStateTargetable, false);
      rt.fn.UnitSetState(gv_supplyDropship, rt.C.c_unitStateUsingSupply, false);
      rt.fn.UnitCargoCreate(gv_supplyDropship, "SCV", 1);
      (gv_supplySCV = rt.fn.UnitCargoLastCreated());
      gf_CreateInfoText(rt.fn.UnitCargoLastCreated());
      rt.fn.UnitIssueOrder(gv_supplyDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("SpecOpsDropshipTransport", 2), rt.fn.PointFromId(32)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_supplyDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(31))), rt.C.c_orderQueueAddToEnd);
      rt.fn.TriggerEnable(gt_SupplySafetyTXT, true);
      return true;
    }
    function gt_SupplySafetyCreateDrop_Init(): any {
      (gt_SupplySafetyCreateDrop = rt.fn.TriggerCreate("gt_SupplySafetyCreateDrop_Func"));
    }
    function* gt_SupplySafetyTXT_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.EventUnit(), gv_supplyDropship))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/4E851134"), 18, rt.fn.PointFromId(32), 1.0, false, false, rt.fn.PlayerGroupAll());
      (gv_supplyHelperTXT = rt.fn.TextTagLastCreated());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      rt.fn.TextTagAttachToUnit(gv_supplyHelperTXT, gv_supplySCV, 1.0);
      rt.fn.TextTagShow(gv_supplyHelperTXT, rt.fn.PlayerGroupAll(), true);
      rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("TerranBuild", 1), true);
      rt.fn.TriggerEnable(gt_SupplySafetyTXTkiller, true);
      rt.fn.TriggerEnable(gt_DropshipRemover, true);
      return true;
    }
    function gt_SupplySafetyTXT_Init(): any {
      (gt_SupplySafetyTXT = rt.fn.TriggerCreate("gt_SupplySafetyTXT_Func"));
      rt.fn.TriggerEnable(gt_SupplySafetyTXT, false);
      rt.fn.TriggerAddEventUnitCargo(gt_SupplySafetyTXT, null, false);
    }
    function* gt_SupplySafetyTXTkiller_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "SCV"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TextTagDestroy(gv_supplyHelperTXT);
      rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("TerranBuild", 1), false);
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1))) {
        rt.fn.UnitSetState(rt.fn.EventUnit(), rt.C.c_unitStateTooltipable, false);
      } else {
      }
      return true;
    }
    function gt_SupplySafetyTXTkiller_Init(): any {
      (gt_SupplySafetyTXTkiller = rt.fn.TriggerCreate("gt_SupplySafetyTXTkiller_Func"));
      rt.fn.TriggerEnable(gt_SupplySafetyTXTkiller, false);
      rt.fn.TriggerAddEventUnitOrder(gt_SupplySafetyTXTkiller, null, rt.fn.AbilityCommand("TerranBuild", 1));
    }
    function* gt_DropshipRemover_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "SpecialOpsDropship"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_DropshipRemover_Init(): any {
      (gt_DropshipRemover = rt.fn.TriggerCreate("gt_DropshipRemover_Func"));
      rt.fn.TriggerEnable(gt_DropshipRemover, false);
      rt.fn.TriggerAddEventUnitRegion(gt_DropshipRemover, null, rt.fn.RegionFromId(31), true);
    }
    function* gt_SCVSafetySpawnQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!(((rt.fn.TechTreeUnitCount(gv_pLAYER_01_USER, "SCV", rt.C.c_techCountQueuedOrBetter) <= 3))))) {
          return false;
        }
        if ((!(((rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropMinerals) < 50))))) {
          return false;
        }
        if ((!((((rt.eq(rt.fn.PlayerDifficulty(gv_pLAYER_01_USER), 1)) || (rt.eq(rt.fn.PlayerDifficulty(gv_pLAYER_01_USER), 2))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_SCVSafetyTXT, true);
      rt.fn.TriggerEnable(gt_SCVCargoUnload, true);
      rt.fn.TriggerExecute(gt_SCVSafetyCreateDrop, true, false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TTosh01Raynor00017", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_SCVSafetySpawnQ_Init(): any {
      (gt_SCVSafetySpawnQ = rt.fn.TriggerCreate("gt_SCVSafetySpawnQ_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_SCVSafetySpawnQ, 0.2, rt.C.c_timeGame);
    }
    function* gt_SCVSafetyCreateDrop_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "SpecialOpsDropship", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(472));
      (gv_sCVDropship = rt.fn.UnitLastCreated());
      rt.fn.UnitSetState(gv_sCVDropship, rt.C.c_unitStateSelectable, false);
      rt.fn.UnitSetState(gv_sCVDropship, rt.C.c_unitStateTargetable, false);
      rt.fn.UnitSetState(gv_sCVDropship, rt.C.c_unitStateUsingSupply, false);
      rt.fn.UnitCargoCreate(gv_sCVDropship, "SCV", 8);
      (gv_sCVReinforcement = rt.fn.UnitCargoLastCreatedGroup());
      rt.fn.UnitIssueOrder(gv_sCVDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("SpecOpsDropshipTransport", 2), rt.fn.PointFromId(688)), rt.C.c_orderQueueReplace);
      rt.fn.UnitIssueOrder(gv_sCVDropship, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(31))), rt.C.c_orderQueueAddToEnd);
      return true;
    }
    function gt_SCVSafetyCreateDrop_Init(): any {
      (gt_SCVSafetyCreateDrop = rt.fn.TriggerCreate("gt_SCVSafetyCreateDrop_Func"));
    }
    function* gt_SCVSafetyTXT_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.EventUnit(), gv_sCVDropship))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TextTagCreate(rt.fn.StringExternal("Param/Value/A0322401"), 18, rt.fn.PointFromId(688), 1.0, true, false, rt.fn.PlayerGroupAll());
      rt.fn.TextTagSetBackgroundImage(rt.fn.TextTagLastCreated(), "Assets\\Textures\\ui_mission_frame_massege.dds", true);
      rt.fn.TextTagSetBackgroundBorderSize(rt.fn.TextTagLastCreated(), 1.0, 1.0);
      rt.fn.TextTagShowBackground(rt.fn.TextTagLastCreated(), true);
      rt.fn.TextTagSetTime(rt.fn.TextTagLastCreated(), rt.C.c_textTagTimeDuration, rt.C.c_textTagTimePermanent);
      (gv_sCVHelperTXT = rt.fn.TextTagLastCreated());
      rt.fn.TriggerEnable(gt_SCVSafetyTXTkiller, true);
      return true;
    }
    function gt_SCVSafetyTXT_Init(): any {
      (gt_SCVSafetyTXT = rt.fn.TriggerCreate("gt_SCVSafetyTXT_Func"));
      rt.fn.TriggerEnable(gt_SCVSafetyTXT, false);
      rt.fn.TriggerAddEventUnitCargo(gt_SCVSafetyTXT, null, false);
    }
    function* gt_SCVSafetyTXTkiller_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupHasUnit(gv_sCVReinforcement, rt.fn.EventUnit()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TextTagDestroy(gv_sCVHelperTXT);
      return true;
    }
    function gt_SCVSafetyTXTkiller_Init(): any {
      (gt_SCVSafetyTXTkiller = rt.fn.TriggerCreate("gt_SCVSafetyTXTkiller_Func"));
      rt.fn.TriggerEnable(gt_SCVSafetyTXTkiller, false);
      rt.fn.TriggerAddEventUnitSelected(gt_SCVSafetyTXTkiller, null, gv_pLAYER_01_USER, true);
    }
    function* gt_SCVCargoUnload_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto653DA9EF_val: any = 0;
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupHasUnit(gv_sCVReinforcement, rt.fn.EventUnitCargo()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_sCVCargoDrop += 1);
      (auto653DA9EF_val = gv_sCVCargoDrop);
      if (rt.eq(auto653DA9EF_val, 1)) {
        rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1025)), rt.C.c_orderQueueReplace);
        rt.fn.TriggerEnable(gt_DropshipRemover, true);
        rt.fn.UIAlertPoint("Trigger", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/A087C9B6"), "Assets\\Textures\\btn-unit-terran-scv.dds", rt.fn.PointFromId(688));
        gf_CreateInfoText(rt.fn.EventUnitCargo());
      } else {
        if (rt.eq(auto653DA9EF_val, 2)) {
          rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1026)), rt.C.c_orderQueueReplace);
          gf_CreateInfoText(rt.fn.EventUnitCargo());
        } else {
          if (rt.eq(auto653DA9EF_val, 3)) {
            rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1105)), rt.C.c_orderQueueReplace);
            gf_CreateInfoText(rt.fn.EventUnitCargo());
          } else {
            if (rt.eq(auto653DA9EF_val, 4)) {
              rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1109)), rt.C.c_orderQueueReplace);
              gf_CreateInfoText(rt.fn.EventUnitCargo());
            } else {
              if (rt.eq(auto653DA9EF_val, 5)) {
                rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1110)), rt.C.c_orderQueueReplace);
                gf_CreateInfoText(rt.fn.EventUnitCargo());
              } else {
                if (rt.eq(auto653DA9EF_val, 6)) {
                  rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1111)), rt.C.c_orderQueueReplace);
                  gf_CreateInfoText(rt.fn.EventUnitCargo());
                } else {
                  if (rt.eq(auto653DA9EF_val, 7)) {
                    rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1112)), rt.C.c_orderQueueReplace);
                    gf_CreateInfoText(rt.fn.EventUnitCargo());
                  } else {
                    if (rt.eq(auto653DA9EF_val, 8)) {
                      rt.fn.UnitIssueOrder(rt.fn.EventUnitCargo(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(1113)), rt.C.c_orderQueueReplace);
                      gf_CreateInfoText(rt.fn.EventUnitCargo());
                    } else {
                    }
                  }
                }
              }
            }
          }
        }
      }
      return true;
    }
    function gt_SCVCargoUnload_Init(): any {
      (gt_SCVCargoUnload = rt.fn.TriggerCreate("gt_SCVCargoUnload_Func"));
      rt.fn.TriggerEnable(gt_SCVCargoUnload, false);
      rt.fn.TriggerAddEventUnitCargo(gt_SCVCargoUnload, null, false);
    }
    function* gt_SupplyDepotLoweredRaised_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "SupplyDepot")) || (rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "SupplyDepotLowered"))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.EventUnit());
      } else {
      }
      return true;
    }
    function gt_SupplyDepotLoweredRaised_Init(): any {
      (gt_SupplyDepotLoweredRaised = rt.fn.TriggerCreate("gt_SupplyDepotLoweredRaised_Func"));
      rt.fn.TriggerAddEventUnitAbility(gt_SupplyDepotLoweredRaised, null, rt.fn.AbilityCommand("SupplyDepotRaise", 0), rt.C.c_unitAbilStageComplete, false);
      rt.fn.TriggerAddEventUnitAbility(gt_SupplyDepotLoweredRaised, null, rt.fn.AbilityCommand("SupplyDepotLower", 0), rt.C.c_unitAbilStageComplete, false);
    }
    function* gt_SupplyDepotBuilt_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()), "SupplyDepot"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.EventUnitProgressUnit());
      } else {
        rt.fn.UnitSetInfoText(rt.fn.EventUnitProgressUnit(), rt.fn.StringExternal("Param/Value/D35CB257"), rt.fn.StringExternal("Param/Value/1DA9A544"), rt.fn.StringExternal("Param/Value/F6A2B90D"));
      }
      return true;
    }
    function gt_SupplyDepotBuilt_Init(): any {
      (gt_SupplyDepotBuilt = rt.fn.TriggerCreate("gt_SupplyDepotBuilt_Func"));
      rt.fn.TriggerAddEventUnitConstructProgress(gt_SupplyDepotBuilt, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_BarracksBuilt_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()), "Barracks"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.EventUnitProgressUnit());
      } else {
      }
      return true;
    }
    function gt_BarracksBuilt_Init(): any {
      (gt_BarracksBuilt = rt.fn.TriggerCreate("gt_BarracksBuilt_Func"));
      rt.fn.TriggerAddEventUnitConstructProgress(gt_BarracksBuilt, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_SCVTrained_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()), "SCV"))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.EventUnitProgressUnit());
      } else {
      }
      return true;
    }
    function gt_SCVTrained_Init(): any {
      (gt_SCVTrained = rt.fn.TriggerCreate("gt_SCVTrained_Func"));
      rt.fn.TriggerAddEventUnitTrainProgress(gt_SCVTrained, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_MedicTrained_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()), "Medic"))))) {
          return false;
        }
        if ((!((((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER_01_USER)) || (rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnitProgressUnit()), gv_pLAYER_04_REBELS))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 0, 0, 0), 1))) {
        gf_CreateInfoText(rt.fn.EventUnitProgressUnit());
      } else {
      }
      return true;
    }
    function gt_MedicTrained_Init(): any {
      (gt_MedicTrained = rt.fn.TriggerCreate("gt_MedicTrained_Func"));
      rt.fn.TriggerAddEventUnitTrainProgress(gt_MedicTrained, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_BuildRefineryButtonPressed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_refineryButtonPressed = true);
      rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("TerranBuild", 2), false);
      rt.fn.libNtve_gf_KillModel(gv_geyserPing);
      return true;
    }
    function gt_BuildRefineryButtonPressed_Init(): any {
      (gt_BuildRefineryButtonPressed = rt.fn.TriggerCreate("gt_BuildRefineryButtonPressed_Func"));
      rt.fn.TriggerAddEventButtonPressed(gt_BuildRefineryButtonPressed, gv_pLAYER_01_USER, "Refinery");
    }
    function* gt_BuildSCVButtonPressed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_sCVTrained = true);
      rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("CommandCenterTrain", 0), false);
      rt.fn.libNtve_gf_KillModel(gv_commandCenterPing);
      return true;
    }
    function gt_BuildSCVButtonPressed_Init(): any {
      (gt_BuildSCVButtonPressed = rt.fn.TriggerCreate("gt_BuildSCVButtonPressed_Func"));
      rt.fn.TriggerAddEventButtonPressed(gt_BuildSCVButtonPressed, gv_pLAYER_01_USER, "SCV");
    }
    function* gt_BuildMarineButtonPressed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_marineTrained = true);
      rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("BarracksTrain", 0), false);
      rt.fn.libNtve_gf_KillModel(gv_barracksPing);
      return true;
    }
    function gt_BuildMarineButtonPressed_Init(): any {
      (gt_BuildMarineButtonPressed = rt.fn.TriggerCreate("gt_BuildMarineButtonPressed_Func"));
      rt.fn.TriggerAddEventButtonPressed(gt_BuildMarineButtonPressed, gv_pLAYER_01_USER, "Marine");
    }
    function* gt_DominionAttackerSquads_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto55B38AC9_n: any = 0;
      let auto55B38AC9_i: any = 0;
      let lv_dominionAttackSquad: any = null;
      (lv_dominionAttackSquad = rt.fn.UnitGroupEmpty());
      if ((!runActions)) {
        return true;
      }
      let __guard_14 = 0;
      while (true) {
        if (++__guard_14 > 50000) break;
        if (((((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)) || (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateFailed))) || (rt.eq(rt.fn.UnitGetOwner(gv_medicBarracks), gv_pLAYER_01_USER))))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupClear(lv_dominionAttackSquad);
        if ((rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(gv_initialAttackSquad), true))) {
          (auto55B38AC9_n = gv_dominionAttackSquadSize);
          (auto55B38AC9_i = 1);
          let __guard_15 = 0;
          while ((auto55B38AC9_i <= auto55B38AC9_n)) {
            if (++__guard_15 > 50000) break;
            rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_05_PATROL, rt.fn.PointFromId(487));
            rt.fn.UnitGroupAdd(lv_dominionAttackSquad, rt.fn.UnitLastCreated());
            rt.fn.UnitIssueOrder(rt.fn.UnitLastCreated(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(493)), rt.C.c_orderQueueReplace);
            (yield* rt.gen.Wait(1.0, rt.C.c_timeAI));
            (auto55B38AC9_i = (auto55B38AC9_i + 1));
          }
        } else {
          (lv_dominionAttackSquad = gv_initialAttackSquad);
        }
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(489)), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(494)), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(495)), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingUnitGroup(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitGroup("Marine", gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0)), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.UnitGetPosition(gv_medicBarracks)), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(622)), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupIssueOrder(lv_dominionAttackSquad, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(22))), rt.C.c_orderQueueAddToEnd);
        let __guard_16 = 0;
        while ((!((rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(lv_dominionAttackSquad), true))))) {
          if (++__guard_16 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeAI));
        }
        if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(3), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1)) || ((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          (yield* rt.gen.Wait(30.0, rt.C.c_timeAI));
        } else {
        }
      }
      return true;
    }
    function gt_DominionAttackerSquads_Init(): any {
      (gt_DominionAttackerSquads = rt.fn.TriggerCreate("gt_DominionAttackerSquads_Func"));
    }
    function* gt_MedicEnergy_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      let __guard_17 = 0;
      while (true) {
        if (++__guard_17 > 50000) break;
        (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
        (yield* rt.gen.Wait(rt.fn.libNtve_gf_DifficultyValueFixed(0.0, 0.0, 0.0, 1.0), rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("Medic", gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Medic", gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
        let __guard_18 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_18 > 50000) break;
          if (((rt.fn.UnitGetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropEnergyPercent, rt.C.c_unitPropCurrent) < 98.0))) {
            rt.fn.UnitSetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropEnergy, ((rt.fn.UnitGetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropEnergy, rt.C.c_unitPropCurrent) + 1.0)));
          } else {
          }
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
      }
      return true;
    }
    function gt_MedicEnergy_Init(): any {
      (gt_MedicEnergy = rt.fn.TriggerCreate("gt_MedicEnergy_Func"));
    }
    function* gt_RebelsTriggeredProximity_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_pLAYER_01_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), 0)), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerStop(gt_RebelsTriggeredMarineCount);
      rt.fn.TriggerEnable(gt_RebelsTriggeredMarineCount, false);
      rt.fn.TriggerExecute(gt_RebelsTriggeredQ, true, false);
      return true;
    }
    function gt_RebelsTriggeredProximity_Init(): any {
      (gt_RebelsTriggeredProximity = rt.fn.TriggerCreate("gt_RebelsTriggeredProximity_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_RebelsTriggeredProximity, null, rt.fn.RegionFromId(4), true);
    }
    function* gt_RebelsTriggeredMarineCount_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Marine", gv_pLAYER_01_USER, rt.fn.RegionPlayableMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 12))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerStop(gt_RebelsTriggeredProximity);
      rt.fn.TriggerEnable(gt_RebelsTriggeredProximity, false);
      rt.fn.TriggerExecute(gt_RebelsTriggeredQ, true, false);
      return true;
    }
    function gt_RebelsTriggeredMarineCount_Init(): any {
      (gt_RebelsTriggeredMarineCount = rt.fn.TriggerCreate("gt_RebelsTriggeredMarineCount_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelsTriggeredMarineCount, 1.0, rt.C.c_timeGame);
    }
    function* gt_RebelsTriggeredQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.TriggerExecute(gt_DominionAttackerSquads, true, false);
      rt.fn.SoundPlay(rt.fn.SoundLink("TUIWarningPing", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      rt.fn.VisRevealArea(gv_pLAYER_01_USER, rt.fn.RegionFromId(25), 16.0, false);
      rt.fn.PlayerSetAlliance(gv_pLAYER_04_REBELS, rt.C.c_allianceIdVision, gv_pLAYER_01_USER, true);
      rt.fn.MinimapPing(rt.fn.PlayerGroupAll(), rt.fn.PointFromId(577), 5.0, rt.fn.Color(100.00, 0.00, 0.00));
      rt.fn.UIAlertPoint("Trigger", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/E0ECCB59"), "Assets\\Textures\\btn-command-attack.dds", rt.fn.PointFromId(577));
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Adjutant00006", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      if (((!rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Tychus00007", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      } else {
      }
      if (((!rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Raynor00065", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      } else {
      }
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      (yield* rt.TriggerExecuteWait(gt_ObjectiveRebelsDiscover, true, true));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RebelsTriggeredQ_Init(): any {
      (gt_RebelsTriggeredQ = rt.fn.TriggerCreate("gt_RebelsTriggeredQ_Func"));
    }
    function* gt_RebelsCompleteQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveDominionBase), rt.C.c_objectiveStateActive))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(24), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_04_REBELS, rt.fn.RegionFromId(24), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_RebelsDestroyed, false);
      rt.fn.UnitKill(gv_rebelBeacon);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("Marine", gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_19 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_19 > 50000) break;
        rt.fn.libNtve_gf_SendActorMessageToUnit(rt.fn.UnitGroupLoopCurrent(), "StatusSet MarinePortrait 17");
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER_04_REBELS, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, 0, ((1 << ((rt.C.c_targetFilterDead - 32))))), 0));
      let __guard_20 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_20 > 50000) break;
        rt.fn.libNtve_gf_RescueUnit(rt.fn.UnitGroupLoopCurrent(), gv_pLAYER_01_USER, true);
        if ((rt.eq(rt.fn.UnitGetType(rt.fn.UnitGroupLoopCurrent()), "Marine"))) {
          rt.fn.UnitGroupAdd(gv_marinesRescued, rt.fn.UnitGroupLoopCurrent());
        } else {
        }
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitIssueOrder(rt.fn.UnitFromId(600), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(736)), rt.C.c_orderQueueReplace);
      rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitFromId(599)), rt.C.c_animNameDefault, "Stand Victory", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_DominionRebelResponseWave, true, false);
      rt.fn.TriggerExecute(gt_ObjectiveRebelsComplete, true, false);
      let __guard_21 = 0;
      while ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroupAlliance(gv_pLAYER_02_DOMINION, rt.C.c_unitAllianceAlly, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))))) {
        if (++__guard_21 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateMissionAutosavePoint(rt.fn.StringExternal("Param/Value/8BA552E2"));
      rt.fn.TriggerQueueExit();
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_RebelsRescuedQ, true, false);
      return true;
    }
    function gt_RebelsCompleteQ_Init(): any {
      (gt_RebelsCompleteQ = rt.fn.TriggerCreate("gt_RebelsCompleteQ_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelsCompleteQ, 1.0, rt.C.c_timeGame);
    }
    function* gt_RebelsDestroyed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveDominionBase), rt.C.c_objectiveStateActive))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_04_REBELS, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_RebelsCompleteQ, false);
      rt.fn.TriggerExecute(gt_ObjectiveRebelsFailed, true, false);
      return true;
    }
    function gt_RebelsDestroyed_Init(): any {
      (gt_RebelsDestroyed = rt.fn.TriggerCreate("gt_RebelsDestroyed_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_RebelsDestroyed, 1.0, rt.C.c_timeGame);
    }
    function* gt_RebelsRescuedQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_talkIcon: any = null;
      let lv_marineTalker: any = null;
      (lv_talkIcon = null);
      (lv_marineTalker = null);
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      if (((rt.fn.UnitGroupCount(gv_marinesRescued, rt.C.c_unitCountAlive) > 0))) {
        (lv_marineTalker = rt.fn.UnitGroupRandomUnit(gv_marinesRescued, rt.C.c_unitCountAlive));
        rt.fn.libNtve_gf_AttachModelToUnit(lv_marineTalker, "TalkIcon", "Origin");
        (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
        rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/829A73B4"), null, lv_marineTalker);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Rebel00034", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libNtve_gf_KillModel(lv_talkIcon);
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Raynor00035", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.TriggerExecute(gt_Colonist1Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist2Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist3Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist4Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist5Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist6Q, true, false);
        rt.fn.TriggerExecute(gt_Colonist7Q, true, false);
      } else {
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_RebelsRescuedQ_Init(): any {
      (gt_RebelsRescuedQ = rt.fn.TriggerCreate("gt_RebelsRescuedQ_Func"));
    }
    function* gt_Colonist1Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(599));
      let __guard_22 = 0;
      while (true) {
        if (++__guard_22 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_23 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_23 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/FA29FBD9"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian400043", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist1Q_Init(): any {
      (gt_Colonist1Q = rt.fn.TriggerCreate("gt_Colonist1Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist1Q, false);
    }
    function* gt_Colonist2Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(552));
      let __guard_24 = 0;
      while (true) {
        if (++__guard_24 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_25 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_25 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/25E4FBE5"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian300013", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist2Q_Init(): any {
      (gt_Colonist2Q = rt.fn.TriggerCreate("gt_Colonist2Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist2Q, false);
    }
    function* gt_Colonist3Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(551));
      let __guard_26 = 0;
      while (true) {
        if (++__guard_26 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_27 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_27 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/29D14701"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian500023", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist3Q_Init(): any {
      (gt_Colonist3Q = rt.fn.TriggerCreate("gt_Colonist3Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist3Q, false);
    }
    function* gt_Colonist4Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(379));
      let __guard_28 = 0;
      while (true) {
        if (++__guard_28 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_29 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_29 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/BE45965F"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian200012", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist4Q_Init(): any {
      (gt_Colonist4Q = rt.fn.TriggerCreate("gt_Colonist4Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist4Q, false);
    }
    function* gt_Colonist5Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(291));
      let __guard_30 = 0;
      while (true) {
        if (++__guard_30 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_31 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_31 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/8EDE287C"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian600024", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist5Q_Init(): any {
      (gt_Colonist5Q = rt.fn.TriggerCreate("gt_Colonist5Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist5Q, false);
    }
    function* gt_Colonist6Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(600));
      let __guard_32 = 0;
      while (true) {
        if (++__guard_32 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_33 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_33 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 7.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/A5344D12"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian200044", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist6Q_Init(): any {
      (gt_Colonist6Q = rt.fn.TriggerCreate("gt_Colonist6Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist6Q, false);
    }
    function* gt_Colonist7Q_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_colonist: any = null;
      let lv_talkIcon: any = null;
      (lv_colonist = null);
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (lv_colonist = rt.fn.UnitFromId(737));
      let __guard_34 = 0;
      while (true) {
        if (++__guard_34 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_colonist), false))) {
          return true;
        } else {
        }
        let __guard_35 = 0;
        while ((!((rt.eq(gv_inCinematic, false))))) {
          if (++__guard_35 > 50000) break;
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        }
        if ((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 5.0), rt.fn.UnitFilter(0, 0, (((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
          (yield* rt.gen.TriggerQueueEnter());
          if (((rt.eq(rt.fn.UnitIsAlive(lv_colonist), true)) && (rt.eq(gv_gameOver, false)))) {
            rt.fn.libNtve_gf_AttachModelToUnit(lv_colonist, "TalkIcon", "Origin");
            (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
            rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(lv_colonist), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
            rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/4CD2C215"), null, lv_colonist);
            rt.fn.libNtve_gf_MakeUnitFacePoint(lv_colonist, rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(lv_colonist), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_colonist), 8.0), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterGround)), 0, ((((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))) | ((1 << rt.C.c_targetFilterCloaked))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), 0.5);
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
            rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
            (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Civilian400045", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
            rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
            rt.fn.libNtve_gf_KillModel(lv_talkIcon);
          } else {
          }
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_Colonist7Q_Init(): any {
      (gt_Colonist7Q = rt.fn.TriggerCreate("gt_Colonist7Q_Func"));
      rt.fn.TriggerEnable(gt_Colonist7Q, false);
    }
    function* gt_DominonGuardsInitialization_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      gf_AddDominionGuard(rt.fn.UnitFromId(230), rt.fn.RegionFromId(15));
      gf_AddDominionGuard(rt.fn.UnitFromId(232), rt.fn.RegionFromId(15));
      gf_AddDominionGuard(rt.fn.UnitFromId(229), rt.fn.RegionFromId(15));
      gf_AddDominionGuard(rt.fn.UnitFromId(433), rt.fn.RegionFromId(20));
      gf_AddDominionGuard(rt.fn.UnitFromId(445), rt.fn.RegionFromId(20));
      gf_AddDominionGuard(rt.fn.UnitFromId(570), rt.fn.RegionFromId(20));
      rt.fn.TriggerExecute(gt_DominionGuards1, true, false);
      rt.fn.TriggerExecute(gt_DominionGuards2, true, false);
      return true;
    }
    function gt_DominonGuardsInitialization_Init(): any {
      (gt_DominonGuardsInitialization = rt.fn.TriggerCreate("gt_DominonGuardsInitialization_Func"));
    }
    function* gt_DominionGuards1_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoC991D86D_ae: any = 0;
      let autoC991D86D_ai: any = 0;
      let auto5C1CF069_ae: any = 0;
      let auto5C1CF069_ai: any = 0;
      let auto988C8ED7_ae: any = 0;
      let auto988C8ED7_ai: any = 0;
      let lv_i: any = 0;
      let lv_stopTrigger: any = false;
      let lv_target: any = null;
      (lv_i = 0);
      (lv_stopTrigger = false);
      (lv_target = null);
      if ((!runActions)) {
        return true;
      }
      let __guard_36 = 0;
      while (true) {
        if (++__guard_36 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        (lv_stopTrigger = true);
        (autoC991D86D_ae = gv_dominionGuardsSize);
        (autoC991D86D_ai = 1);
        (lv_i = 1);
        let __guard_37 = 0;
        while (((((autoC991D86D_ai >= 0) && (lv_i <= autoC991D86D_ae))) || (((autoC991D86D_ai <= 0) && (lv_i >= autoC991D86D_ae))))) {
          if (++__guard_37 > 50000) break;
          if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(15))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
            (lv_stopTrigger = false);
            break;
          } else {
          }
          if (rt.eq(lv_i, autoC991D86D_ae)) {
            break;
          }
          (lv_i = (lv_i + autoC991D86D_ai));
        }
        if ((rt.eq(lv_stopTrigger, true))) {
          return true;
        } else {
        }
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(15), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
          (lv_target = rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.RegionGetCenter(rt.fn.RegionFromId(15)), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(15), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))));
          (auto988C8ED7_ae = gv_dominionGuardsSize);
          (auto988C8ED7_ai = 1);
          (lv_i = 1);
          let __guard_38 = 0;
          while (((((auto988C8ED7_ai >= 0) && (lv_i <= auto988C8ED7_ae))) || (((auto988C8ED7_ai <= 0) && (lv_i >= auto988C8ED7_ae))))) {
            if (++__guard_38 > 50000) break;
            if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(15))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
              rt.fn.UnitIssueOrder(gv_dominionGuards[lv_i].lv_unit, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), lv_target), rt.C.c_orderQueueReplace);
            } else {
            }
            if (rt.eq(lv_i, auto988C8ED7_ae)) {
              break;
            }
            (lv_i = (lv_i + auto988C8ED7_ai));
          }
        } else {
          (auto5C1CF069_ae = gv_dominionGuardsSize);
          (auto5C1CF069_ai = 1);
          (lv_i = 1);
          let __guard_39 = 0;
          while (((((auto5C1CF069_ai >= 0) && (lv_i <= auto5C1CF069_ae))) || (((auto5C1CF069_ai <= 0) && (lv_i >= auto5C1CF069_ae))))) {
            if (++__guard_39 > 50000) break;
            if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(15))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
              rt.fn.UnitIssueOrder(gv_dominionGuards[lv_i].lv_unit, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), gv_dominionGuards[lv_i].lv_position), rt.C.c_orderQueueReplace);
            } else {
            }
            if (rt.eq(lv_i, auto5C1CF069_ae)) {
              break;
            }
            (lv_i = (lv_i + auto5C1CF069_ai));
          }
        }
      }
      return true;
    }
    function gt_DominionGuards1_Init(): any {
      (gt_DominionGuards1 = rt.fn.TriggerCreate("gt_DominionGuards1_Func"));
    }
    function* gt_DominionGuards2_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let auto9C1A122B_ae: any = 0;
      let auto9C1A122B_ai: any = 0;
      let autoE0E543B7_ae: any = 0;
      let autoE0E543B7_ai: any = 0;
      let autoD2FCF587_ae: any = 0;
      let autoD2FCF587_ai: any = 0;
      let lv_i: any = 0;
      let lv_stopTrigger: any = false;
      let lv_target: any = null;
      (lv_i = 0);
      (lv_stopTrigger = false);
      (lv_target = null);
      if ((!runActions)) {
        return true;
      }
      let __guard_40 = 0;
      while (true) {
        if (++__guard_40 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        (lv_stopTrigger = true);
        (auto9C1A122B_ae = gv_dominionGuardsSize);
        (auto9C1A122B_ai = 1);
        (lv_i = 1);
        let __guard_41 = 0;
        while (((((auto9C1A122B_ai >= 0) && (lv_i <= auto9C1A122B_ae))) || (((auto9C1A122B_ai <= 0) && (lv_i >= auto9C1A122B_ae))))) {
          if (++__guard_41 > 50000) break;
          if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(20))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
            (lv_stopTrigger = false);
            break;
          } else {
          }
          if (rt.eq(lv_i, auto9C1A122B_ae)) {
            break;
          }
          (lv_i = (lv_i + auto9C1A122B_ai));
        }
        if ((rt.eq(lv_stopTrigger, true))) {
          return true;
        } else {
        }
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(20), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
          (lv_target = rt.fn.UnitGetPosition(rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.RegionGetCenter(rt.fn.RegionFromId(20)), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(15), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))));
          (autoD2FCF587_ae = gv_dominionGuardsSize);
          (autoD2FCF587_ai = 1);
          (lv_i = 1);
          let __guard_42 = 0;
          while (((((autoD2FCF587_ai >= 0) && (lv_i <= autoD2FCF587_ae))) || (((autoD2FCF587_ai <= 0) && (lv_i >= autoD2FCF587_ae))))) {
            if (++__guard_42 > 50000) break;
            if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(20))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
              rt.fn.UnitIssueOrder(gv_dominionGuards[lv_i].lv_unit, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), lv_target), rt.C.c_orderQueueReplace);
            } else {
            }
            if (rt.eq(lv_i, autoD2FCF587_ae)) {
              break;
            }
            (lv_i = (lv_i + autoD2FCF587_ai));
          }
        } else {
          (autoE0E543B7_ae = gv_dominionGuardsSize);
          (autoE0E543B7_ai = 1);
          (lv_i = 1);
          let __guard_43 = 0;
          while (((((autoE0E543B7_ai >= 0) && (lv_i <= autoE0E543B7_ae))) || (((autoE0E543B7_ai <= 0) && (lv_i >= autoE0E543B7_ae))))) {
            if (++__guard_43 > 50000) break;
            if (((rt.eq(gv_dominionGuards[lv_i].lv_interestArea, rt.fn.RegionFromId(20))) && (rt.eq(rt.fn.UnitIsAlive(gv_dominionGuards[lv_i].lv_unit), true)))) {
              rt.fn.UnitIssueOrder(gv_dominionGuards[lv_i].lv_unit, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), gv_dominionGuards[lv_i].lv_position), rt.C.c_orderQueueReplace);
            } else {
            }
            if (rt.eq(lv_i, autoE0E543B7_ae)) {
              break;
            }
            (lv_i = (lv_i + autoE0E543B7_ai));
          }
        }
      }
      return true;
    }
    function gt_DominionGuards2_Init(): any {
      (gt_DominionGuards2 = rt.fn.TriggerCreate("gt_DominionGuards2_Func"));
    }
    function* gt_HellionAttack_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupLoopBegin(gv_hellions);
      let __guard_44 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_44 > 50000) break;
        rt.fn.UnitSetOwner(rt.fn.UnitGroupLoopCurrent(), gv_pLAYER_02_DOMINION, true);
        rt.fn.AISetUnitScriptControlled(rt.fn.UnitGroupLoopCurrent(), false);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.AIAttackWaveUseGroup(gv_pLAYER_02_DOMINION, gv_hellions);
      rt.fn.AIAttackWaveSetGatherPoint(gv_pLAYER_02_DOMINION, rt.fn.PointFromId(496));
      rt.fn.AIAttackWaveSetTargetPatrol(gv_pLAYER_02_DOMINION, 0);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER_02_DOMINION, rt.fn.PointFromId(406), false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER_02_DOMINION, rt.fn.PointFromId(1142), false);
      rt.fn.AIAttackWaveAddWaypoint(gv_pLAYER_02_DOMINION, rt.fn.PointFromId(1143), false);
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, 0, true));
      return true;
    }
    function gt_HellionAttack_Init(): any {
      (gt_HellionAttack = rt.fn.TriggerCreate("gt_HellionAttack_Func"));
    }
    function* gt_HellionQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitTypeTestFlag(rt.fn.UnitGetType(rt.fn.EventUnit()), rt.C.c_unitFlagMissile), false))))) {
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
      rt.fn.TriggerExecute(gt_HellionAttack, true, false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(gv_hellions), true))) {
        return true;
      } else {
      }
      rt.fn.UnitGroupLoopBegin(gv_hellions);
      let __guard_45 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_45 > 50000) break;
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), 8.0), rt.fn.UnitFilter(0, 0, ((((1 << rt.C.c_targetFilterAir)) | ((1 << rt.C.c_targetFilterStructure))) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
      rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Adjutant00031", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_HellionQ_Init(): any {
      (gt_HellionQ = rt.fn.TriggerCreate("gt_HellionQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_HellionQ, null, rt.fn.RegionFromId(5), true);
    }
    function* gt_MineGuardsActivate_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let autoB7737390_n: any = 0;
      let autoB7737390_i: any = 0;
      if (testConds) {
        if ((!((rt.eq(gv_mineGuardsState, 0))))) {
          return false;
        }
        if ((!((rt.eq(gv_mineGuardsDefeated, false))))) {
          return false;
        }
        if ((!(((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(40), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_mineGuardsState = 1);
      rt.fn.TriggerExecute(gt_MineGuardsLoop, true, false);
      rt.fn.UnitGroupClear(gv_mineGuardGroup);
      rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitGroup(null, gv_pLAYER_02_DOMINION, rt.fn.RegionFromId(40), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), gv_mineGuardGroup);
      (gv_guardsKilled = 0);
      (autoB7737390_n = gv_mineGuardPairs);
      (autoB7737390_i = 1);
      let __guard_46 = 0;
      while ((autoB7737390_i <= autoB7737390_n)) {
        if (++__guard_46 > 50000) break;
        rt.fn.libNtve_gf_CreateUnitsAtPoint2(2, "Marine", 0, gv_pLAYER_05_PATROL, rt.fn.RegionGetCenter(rt.fn.RegionFromId(9)));
        rt.fn.libNtve_gf_AddUnitGroupToUnitGroup(rt.fn.UnitLastCreatedGroup(), gv_mineGuardGroup);
        rt.fn.UnitGroupIssueOrder(rt.fn.UnitLastCreatedGroup(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.PointFromId(620)), rt.C.c_orderQueueReplace);
        (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        (autoB7737390_i = (autoB7737390_i + 1));
      }
      (gv_marineTaunter = rt.fn.UnitGroupRandomUnit(gv_mineGuardGroup, rt.C.c_unitCountAlive));
      rt.fn.TriggerExecute(gt_MarineTauntQ, true, false);
      (gv_mineGuardsState = 2);
      return true;
    }
    function gt_MineGuardsActivate_Init(): any {
      (gt_MineGuardsActivate = rt.fn.TriggerCreate("gt_MineGuardsActivate_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_MineGuardsActivate, 1.0, rt.C.c_timeGame);
    }
    function* gt_MineGuardsLoop_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.Wait(0.5, rt.C.c_timeGame));
      let __guard_47 = 0;
      while (true) {
        if (++__guard_47 > 50000) break;
        if ((rt.eq(gv_mineGuardsDefeated, true))) {
          return true;
        } else {
        }
        if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
          break;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(gv_mineGuardGroup);
        let __guard_48 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_48 > 50000) break;
          rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("attack", 0), rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(25), rt.fn.UnitFilter(0, 0, 0, ((1 << ((rt.C.c_targetFilterDead - 32))))), 0))), rt.C.c_orderQueueReplace);
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      (gv_mineGuardsState = 3);
      rt.fn.UnitGroupLoopBegin(gv_mineGuardGroup);
      let __guard_49 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_49 > 50000) break;
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.PointFromId(620)), rt.C.c_orderQueueReplace);
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(9))), rt.C.c_orderQueueAddToEnd);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      let __guard_50 = 0;
      while (true) {
        if (++__guard_50 > 50000) break;
        if (((!rt.eq(gv_mineGuardsState, 3)))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(gv_mineGuardGroup);
        let __guard_51 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_51 > 50000) break;
          if ((rt.eq(rt.fn.RegionContainsPoint(rt.fn.RegionCircle(rt.fn.RegionGetCenter(rt.fn.RegionFromId(9)), 2.0), rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent())), true))) {
            rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("attack", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(9))), rt.C.c_orderQueueReplace);
          } else {
          }
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      return true;
    }
    function gt_MineGuardsLoop_Init(): any {
      (gt_MineGuardsLoop = rt.fn.TriggerCreate("gt_MineGuardsLoop_Func"));
    }
    function* gt_MineGuardsDefeated_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_currentMiner: any = null;
      (lv_currentMiner = null);
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_05_PATROL))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupHasUnit(gv_mineGuardGroup, rt.fn.EventUnit()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_guardsKilled = ((gv_guardsKilled + 1)));
      if ((rt.eq(gv_guardsKilled, ((gv_mineGuardPairs * 2))))) {
        (gv_mineGuardsDefeated = true);
        (gv_mineGuardsState = 0);
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      } else {
      }
      if ((((gv_guardsKilled < ((gv_mineGuardPairs * 2)))) && (rt.eq(rt.fn.UnitGroupCount(gv_mineGuardGroup, rt.C.c_unitCountAlive), 0)))) {
        (gv_mineGuardsState = 0);
      } else {
      }
      return true;
    }
    function gt_MineGuardsDefeated_Init(): any {
      (gt_MineGuardsDefeated = rt.fn.TriggerCreate("gt_MineGuardsDefeated_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_MineGuardsDefeated, null);
    }
    function* gt_Despawning_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_mineGuardsState, 3))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_05_PATROL))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupHasUnit(gv_mineGuardGroup, rt.fn.EventUnit()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitGroupRemove(gv_mineGuardGroup, rt.fn.EventUnit());
      rt.fn.UnitRemove(rt.fn.EventUnit());
      if ((rt.eq(rt.fn.UnitGroupCount(gv_mineGuardGroup, rt.C.c_unitCountAlive), 0))) {
        (gv_mineGuardsState = 0);
      } else {
      }
      return true;
    }
    function gt_Despawning_Init(): any {
      (gt_Despawning = rt.fn.TriggerCreate("gt_Despawning_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_Despawning, null, rt.fn.RegionFromId(9), true);
    }
    function* gt_MarineTauntQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_talkIcon: any = null;
      (lv_talkIcon = null);
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.TriggerQueueEnter());
      if (((rt.eq(rt.fn.UnitIsAlive(gv_marineTaunter), true)) && (rt.eq(gv_gameOver, false)))) {
        rt.fn.libNtve_gf_AttachModelToUnit(gv_marineTaunter, "TalkIcon", "Origin");
        (lv_talkIcon = rt.fn.libNtve_gf_ActorLastCreated());
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(gv_marineTaunter), rt.C.c_animNameDefault, "Talk", rt.C.c_animFlagNonLooping, rt.C.c_animTimeDefault);
        rt.fn.UIAlertUnit("Transmission", gv_pLAYER_01_USER, rt.fn.StringExternal("Param/Value/CBC05FCF"), null, gv_marineTaunter);
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02DominionMarine500014", 0), rt.C.c_transmissionDurationAdd, 1.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.libNtve_gf_KillModel(lv_talkIcon);
      } else {
      }
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_MarineTauntQ_Init(): any {
      (gt_MarineTauntQ = rt.fn.TriggerCreate("gt_MarineTauntQ_Func"));
    }
    function* gt_BunkerDeathQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_tempPoint: any = null;
      (lv_tempPoint = null);
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.EventUnit(), rt.fn.UnitFromId(5)))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (lv_tempPoint = rt.fn.UnitGetPosition(rt.fn.EventUnit()));
      let __guard_52 = 0;
      while (true) {
        if (++__guard_52 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_02_DOMINION, rt.fn.RegionCircle(lv_tempPoint, 6.0), rt.fn.UnitFilter(0, 0, (((1 << rt.C.c_targetFilterStructure)) | ((1 << rt.C.c_targetFilterMissile))), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) {
          (yield* rt.gen.TriggerQueueEnter());
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
          rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
          (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Tychus00009", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
          rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
          rt.fn.TriggerQueueExit();
          break;
        } else {
        }
      }
      return true;
    }
    function gt_BunkerDeathQ_Init(): any {
      (gt_BunkerDeathQ = rt.fn.TriggerCreate("gt_BunkerDeathQ_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_BunkerDeathQ, null);
    }
    function* gt_BarracksFactoryQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_02_DOMINION))))) {
          return false;
        }
        if ((!((((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Barracks")) || (rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "Factory"))))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      if ((((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("Barracks", gv_pLAYER_02_DOMINION, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0)) && (rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup("Factory", gv_pLAYER_02_DOMINION, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive), 0))) && ((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_02_DOMINION, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(((1 << rt.C.c_targetFilterPreventDefeat)), 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 1)))) {
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
        (yield* rt.gen.Wait(2.0, rt.C.c_timeReal));
        (yield* rt.gen.TriggerQueueEnter());
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(1);
        rt.fn.libLbty_gf_PlayTransmissionCueSound(rt.fn.PlayerGroupAll());
        (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Tychus00052", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
        rt.fn.libCamp_gf_SetAllSoundChannelVolumesCampaign(2);
        rt.fn.TriggerQueueExit();
      } else {
      }
      return true;
    }
    function gt_BarracksFactoryQ_Init(): any {
      (gt_BarracksFactoryQ = rt.fn.TriggerCreate("gt_BarracksFactoryQ_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_BarracksFactoryQ, null);
    }
    function* gt_ArtifactReveal_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionFromId(1), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
        rt.fn.VisRevealerEnable(gv_artifactRevealer, true);
        if (((rt.eq(gv_lowerAnimation, true)) && (rt.eq(gv_inCinematic, false)))) {
          (gv_lowerAnimation = false);
          (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
          rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand Work End", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
          (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
          rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        } else {
        }
      } else {
        rt.fn.VisRevealerEnable(gv_artifactRevealer, false);
      }
      return true;
    }
    function gt_ArtifactReveal_Init(): any {
      (gt_ArtifactReveal = rt.fn.TriggerCreate("gt_ArtifactReveal_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_ArtifactReveal, 1.0, rt.C.c_timeGame);
    }
    function* gt_RockMiners_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_minerGroup: any = null;
      let lv_flee: any = false;
      (lv_minerGroup = rt.fn.UnitGroupEmpty());
      (lv_flee = false);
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
      rt.fn.UnitGroupAdd(lv_minerGroup, rt.fn.UnitFromId(351));
      rt.fn.UnitGroupAdd(lv_minerGroup, rt.fn.UnitFromId(356));
      rt.fn.UnitGroupLoopBegin(lv_minerGroup);
      let __guard_53 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_53 > 50000) break;
        rt.fn.UnitSetState(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitStateFidget, false);
        rt.fn.libNtve_gf_PlayAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault, "Attack", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      let __guard_54 = 0;
      while (true) {
        if (++__guard_54 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(lv_minerGroup), true))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(lv_minerGroup);
        let __guard_55 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_55 > 50000) break;
          if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), 6.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) || ((rt.fn.UnitGetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropLife, rt.C.c_unitPropCurrent) < rt.fn.UnitGetPropertyFixed(rt.fn.UnitGroupLoopCurrent(), rt.C.c_unitPropLifeMax, rt.C.c_unitPropCurrent)))))) {
            (lv_flee = true);
          } else {
          }
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        if ((rt.eq(lv_flee, true))) {
          break;
        } else {
        }
      }
      rt.fn.UnitGroupLoopBegin(lv_minerGroup);
      let __guard_56 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_56 > 50000) break;
        rt.fn.libNtve_gf_ClearAnimation(rt.fn.libNtve_gf_MainActorofUnit(rt.fn.UnitGroupLoopCurrent()), rt.C.c_animNameDefault);
        rt.fn.UnitBehaviorAdd(rt.fn.UnitGroupLoopCurrent(), "Run", rt.fn.UnitGroupLoopCurrent(), 1);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      let __guard_57 = 0;
      while (true) {
        if (++__guard_57 > 50000) break;
        if ((rt.eq(rt.fn.libNtve_gf_UnitGroupIsDead(lv_minerGroup), true))) {
          return true;
        } else {
        }
        rt.fn.UnitGroupLoopBegin(lv_minerGroup);
        let __guard_58 = 0;
        while ((!rt.fn.UnitGroupLoopDone())) {
          if (++__guard_58 > 50000) break;
          rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(16))), rt.C.c_orderQueueReplace);
          rt.fn.UnitGroupLoopStep();
        }
        rt.fn.UnitGroupLoopEnd();
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      return true;
    }
    function gt_RockMiners_Init(): any {
      (gt_RockMiners = rt.fn.TriggerCreate("gt_RockMiners_Func"));
    }
    function* gt_MinerLeft_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_miner: any = null;
      (lv_miner = rt.fn.UnitFromId(1302));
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
      let __guard_59 = 0;
      while (true) {
        if (++__guard_59 > 50000) break;
        (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_miner), 6.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) || ((rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLife, rt.C.c_unitPropCurrent) < rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLifeMax, rt.C.c_unitPropCurrent)))))) {
          break;
        } else {
        }
        if ((rt.eq(rt.fn.RandomInt(1, 4), 1))) {
          rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(6))), rt.C.c_orderQueueReplace);
          (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        } else {
        }
      }
      let __guard_60 = 0;
      while (true) {
        if (++__guard_60 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        rt.fn.UnitBehaviorAdd(lv_miner, "Run", lv_miner, 1);
        rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(16))), rt.C.c_orderQueueReplace);
      }
      return true;
    }
    function gt_MinerLeft_Init(): any {
      (gt_MinerLeft = rt.fn.TriggerCreate("gt_MinerLeft_Func"));
    }
    function* gt_MinerTop_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_miner: any = null;
      (lv_miner = rt.fn.UnitFromId(1301));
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
      let __guard_61 = 0;
      while (true) {
        if (++__guard_61 > 50000) break;
        (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_miner), 6.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) || ((rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLife, rt.C.c_unitPropCurrent) < rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLifeMax, rt.C.c_unitPropCurrent)))))) {
          break;
        } else {
        }
        if ((rt.eq(rt.fn.RandomInt(1, 4), 1))) {
          rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(10))), rt.C.c_orderQueueReplace);
          (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        } else {
        }
      }
      let __guard_62 = 0;
      while (true) {
        if (++__guard_62 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        rt.fn.UnitBehaviorAdd(lv_miner, "Run", lv_miner, 1);
        rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(14))), rt.C.c_orderQueueReplace);
      }
      return true;
    }
    function gt_MinerTop_Init(): any {
      (gt_MinerTop = rt.fn.TriggerCreate("gt_MinerTop_Func"));
    }
    function* gt_MinerRight_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_miner: any = null;
      (lv_miner = rt.fn.UnitFromId(1300));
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
      let __guard_63 = 0;
      while (true) {
        if (++__guard_63 > 50000) break;
        (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.UnitGetPosition(lv_miner), 6.0), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) || ((rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLife, rt.C.c_unitPropCurrent) < rt.fn.UnitGetPropertyFixed(lv_miner, rt.C.c_unitPropLifeMax, rt.C.c_unitPropCurrent)))))) {
          break;
        } else {
        }
        if ((rt.eq(rt.fn.RandomInt(1, 4), 1))) {
          rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionRandomPoint(rt.fn.RegionFromId(13))), rt.C.c_orderQueueReplace);
          (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
        } else {
        }
      }
      let __guard_64 = 0;
      while (true) {
        if (++__guard_64 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if ((rt.eq(rt.fn.UnitIsAlive(lv_miner), false))) {
          return true;
        } else {
        }
        rt.fn.UnitBehaviorAdd(lv_miner, "Run", lv_miner, 1);
        rt.fn.UnitIssueOrder(lv_miner, rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.RegionGetCenter(rt.fn.RegionFromId(17))), rt.C.c_orderQueueReplace);
      }
      return true;
    }
    function gt_MinerRight_Init(): any {
      (gt_MinerRight = rt.fn.TriggerCreate("gt_MinerRight_Func"));
    }
    function* gt_MinerDespawn_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_03_COLONISTS))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "MinerMale"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitRemove(rt.fn.EventUnit());
      return true;
    }
    function gt_MinerDespawn_Init(): any {
      (gt_MinerDespawn = rt.fn.TriggerCreate("gt_MinerDespawn_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_MinerDespawn, null, rt.fn.RegionFromId(16), true);
      rt.fn.TriggerAddEventUnitRegion(gt_MinerDespawn, null, rt.fn.RegionFromId(14), true);
      rt.fn.TriggerAddEventUnitRegion(gt_MinerDespawn, null, rt.fn.RegionFromId(17), true);
    }
    function* gt_StartAI_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.AICampaignStart(gv_pLAYER_02_DOMINION);
      rt.fn.AICampaignStart(gv_pLAYER_04_REBELS);
      rt.fn.TriggerExecute(gt_DominionAttackWaves, true, false);
      return true;
    }
    function gt_StartAI_Init(): any {
      (gt_StartAI = rt.fn.TriggerCreate("gt_StartAI_Func"));
    }
    function* gt_StartUpgradesH_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      (yield* rt.gen.Wait(960.0, rt.C.c_timeAI));
      rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleWeaponsLevel1", 1);
      return true;
    }
    function gt_StartUpgradesH_Init(): any {
      (gt_StartUpgradesH = rt.fn.TriggerCreate("gt_StartUpgradesH_Func"));
    }
    function* gt_StartUpgradesI_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      (yield* rt.gen.Wait(960.0, rt.C.c_timeAI));
      rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleArmorsLevel2", 1);
      rt.fn.TechTreeUpgradeAddLevel(gv_pLAYER_02_DOMINION, "TerranVehicleWeaponsLevel2", 1);
      return true;
    }
    function gt_StartUpgradesI_Init(): any {
      (gt_StartUpgradesI = rt.fn.TriggerCreate("gt_StartUpgradesI_Func"));
    }
    function* gt_DominionAttackWaves_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 2, 4, 5, "Marine");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 225, 180), true));
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 2, 6, 7, "Marine");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 1, "Medic");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 210, 180), true));
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 2, 7, 8, "Marine");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 3, "Medic");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 210, 180), true));
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 2, 0, 0, "Marine");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 5, "Hellion");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 210, 180), true));
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 2, 9, 11, "Marine");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 4, "Medic");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 180, 150), true));
      let __guard_65 = 0;
      while (true) {
        if (++__guard_65 > 50000) break;
        gf_SetAttackWaveParameters();
        rt.fn.AIAttackWaveAddUnits4(0, 2, 8, 9, "Marine");
        rt.fn.AIAttackWaveAddUnits4(0, 0, 3, 4, "Hellion");
        (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 210, 180), true));
        gf_SetAttackWaveParameters();
        rt.fn.AIAttackWaveAddUnits4(0, 2, 7, 8, "Marine");
        rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 2, "Medic");
        rt.fn.AIAttackWaveAddUnits4(0, 0, 2, 3, "Hellion");
        (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(400, 400, 210, 180), true));
      }
      return true;
    }
    function gt_DominionAttackWaves_Init(): any {
      (gt_DominionAttackWaves = rt.fn.TriggerCreate("gt_DominionAttackWaves_Func"));
    }
    function* gt_DominionRebelResponseWave_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      gf_SetAttackWaveParameters();
      rt.fn.AIAttackWaveAddUnits4(0, 4, 5, 6, "Marine");
      rt.fn.AIAttackWaveAddUnits4(0, 0, 0, 1, "Medic");
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 0, 0), true));
      return true;
    }
    function gt_DominionRebelResponseWave_Init(): any {
      (gt_DominionRebelResponseWave = rt.fn.TriggerCreate("gt_DominionRebelResponseWave_Func"));
    }
    function* gt_AttackWaveDivert_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_newAttackGroup: any = null;
      (lv_newAttackGroup = rt.fn.UnitGroupEmpty());
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_02_DOMINION))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitTypeTestFlag(rt.fn.UnitGetType(rt.fn.EventUnit()), rt.C.c_unitFlagMissile), false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitIsAlive(gv_medicBarracks), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(gv_medicBarracks), gv_pLAYER_01_USER))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitGroupLoopBegin(rt.fn.AIWaveGetUnits(rt.fn.AIUnitGetWave(rt.fn.EventUnit())));
      let __guard_66 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_66 > 50000) break;
        rt.fn.UnitGroupAdd(lv_newAttackGroup, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.AIAttackWaveCancel(rt.fn.AIUnitGetWave(rt.fn.EventUnit()));
      rt.fn.AIAttackWaveSetTargetPoint(gv_pLAYER_02_DOMINION, rt.fn.UnitGetPosition(gv_medicBarracks));
      rt.fn.UnitGroupLoopBegin(lv_newAttackGroup);
      let __guard_67 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_67 > 50000) break;
        rt.fn.AIAttackWaveUseUnit(gv_pLAYER_02_DOMINION, rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.AIAttackWaveSend(gv_pLAYER_02_DOMINION, 0, false));
      return true;
    }
    function gt_AttackWaveDivert_Init(): any {
      (gt_AttackWaveDivert = rt.fn.TriggerCreate("gt_AttackWaveDivert_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_AttackWaveDivert, null, rt.fn.RegionFromId(27), true);
    }
    function* gt_AIMinerals_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.PlayerGetPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropMinerals) < 1000))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.PlayerModifyPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropMinerals, rt.C.c_playerPropOperSetTo, 2000);
      return true;
    }
    function gt_AIMinerals_Init(): any {
      (gt_AIMinerals = rt.fn.TriggerCreate("gt_AIMinerals_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIMinerals, gv_pLAYER_02_DOMINION, rt.C.c_playerPropMinerals);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIMinerals, gv_pLAYER_04_REBELS, rt.C.c_playerPropMinerals);
    }
    function* gt_AIGas_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!(((rt.fn.PlayerGetPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropVespene) < 1000))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.PlayerModifyPropertyInt(rt.fn.EventPlayer(), rt.C.c_playerPropVespene, rt.C.c_playerPropOperSetTo, 2000);
      return true;
    }
    function gt_AIGas_Init(): any {
      (gt_AIGas = rt.fn.TriggerCreate("gt_AIGas_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGas, gv_pLAYER_02_DOMINION, rt.C.c_playerPropVespene);
      rt.fn.TriggerAddEventPlayerPropChange(gt_AIGas, gv_pLAYER_04_REBELS, rt.C.c_playerPropVespene);
    }
    function* gt_AICrippled_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TechTreeUnitCount(gv_pLAYER_02_DOMINION, "SupplyDepot", rt.C.c_techCountQueuedOrBetter), 0))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TechTreeUnitCount(gv_pLAYER_02_DOMINION, "SupplyDepotLowered", rt.C.c_techCountQueuedOrBetter), 0))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.TechTreeUnitCount(gv_pLAYER_02_DOMINION, "CommandCenter", rt.C.c_techCountQueuedOrBetter), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerEnable(gt_DominionAttackWaves, false);
      rt.fn.TriggerStop(gt_DominionAttackWaves);
      return true;
    }
    function gt_AICrippled_Init(): any {
      (gt_AICrippled = rt.fn.TriggerCreate("gt_AICrippled_Func"));
      rt.fn.TriggerAddEventUnitDied(gt_AICrippled, null);
    }
    function* gt_CampaignTipsQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateStorymodeTips();
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_CampaignTipsQ_Init(): any {
      (gt_CampaignTipsQ = rt.fn.TriggerCreate("gt_CampaignTipsQ_Func"));
    }
    function* gt_TipTutorialVideosQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.HelpPanelAddTip(rt.fn.PlayerGroupAll(), rt.fn.libNtve_gf_FormatTipTitle(rt.fn.StringExternal("Param/Value/97842D38"), 0), rt.fn.StringExternal("Param/Value/A9228879"), rt.fn.StringExternal("Param/Value/AC22A39E"), "Assets\\Textures\\ui_icon_attention.dds");
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TipTutorialVideosQ_Init(): any {
      (gt_TipTutorialVideosQ = rt.fn.TriggerCreate("gt_TipTutorialVideosQ_Func"));
    }
    function* gt_SCVTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("SCV", gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_68 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_68 > 50000) break;
        rt.fn.UnitFlashSelection(rt.fn.UnitGroupLoopCurrent(), 1.0);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_SCV", 1, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_SCVTipQ_Init(): any {
      (gt_SCVTipQ = rt.fn.TriggerCreate("gt_SCVTipQ_Func"));
    }
    function* gt_VespeneGasTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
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
      if (((((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Refinery", gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0)) || (rt.eq(gv_gameOver, true))))) {
        return true;
      } else {
      }
      if ((rt.eq(gv_refineryButtonPressed, false))) {
        if ((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(1, 1, 0, 0), 1))) {
          rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitFromId(28), "BriefingUnitSelect", "Target");
          (gv_geyserPing = rt.fn.libNtve_gf_ActorLastCreated());
          rt.fn.UISetButtonHighlighted(rt.fn.PlayerGroupActive(), rt.fn.AbilityCommand("TerranBuild", 2), true);
        } else {
        }
      } else {
      }
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_Refinery", 2, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_VespeneGasTipQ_Init(): any {
      (gt_VespeneGasTipQ = rt.fn.TriggerCreate("gt_VespeneGasTipQ_Func"));
    }
    function* gt_TechLabTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!(((rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropVespene) >= 25))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.gen.TriggerQueueEnter());
      if ((rt.eq(gv_gameOver, true))) {
        return true;
      } else {
      }
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_TechLab", 2, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_TechLabTipQ_Init(): any {
      (gt_TechLabTipQ = rt.fn.TriggerCreate("gt_TechLabTipQ_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_TechLabTipQ, gv_pLAYER_01_USER, rt.C.c_playerPropVespene);
    }
    function* gt_MedicTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      let __guard_69 = 0;
      while (true) {
        if (++__guard_69 > 50000) break;
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Medic", gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) >= 1))) {
          (yield* rt.gen.TriggerQueueEnter());
          if ((rt.eq(gv_gameOver, true))) {
            return true;
          } else {
          }
          rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_Medics", 1, rt.fn.PlayerGroupAll());
          (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
          rt.fn.TriggerQueueExit();
          return true;
        } else {
        }
      }
      return true;
    }
    function gt_MedicTipQ_Init(): any {
      (gt_MedicTipQ = rt.fn.TriggerCreate("gt_MedicTipQ_Func"));
    }
    function* gt_ResourceCachesTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitFilterMatch(rt.fn.EventUnit(), gv_pLAYER_01_USER, rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32))))))), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("PalletMinerals", 0, rt.fn.RegionFromId(29), rt.fn.UnitFilter(0, 0, 0, (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_70 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_70 > 50000) break;
        rt.fn.UnitFlashSelection(rt.fn.UnitGroupLoopCurrent(), 5.0);
        rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitGroupLoopCurrent(), "BriefingUnitSelect", "Center");
        rt.fn.ActorSend(rt.fn.libNtve_gf_ActorLastCreated(), "SetScale 0.750000");
        (yield* rt.gen.Wait(0.4, rt.C.c_timeGame));
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("PalletGas", 0, rt.fn.RegionFromId(29), rt.fn.UnitFilter(0, 0, 0, (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_71 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_71 > 50000) break;
        rt.fn.UnitFlashSelection(rt.fn.UnitGroupLoopCurrent(), 5.0);
        rt.fn.libNtve_gf_AttachModelToUnit(rt.fn.UnitGroupLoopCurrent(), "BriefingUnitSelect", "Center");
        rt.fn.ActorSend(rt.fn.libNtve_gf_ActorLastCreated(), "SetScale 0.750000");
        (yield* rt.gen.Wait(0.4, rt.C.c_timeGame));
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_ResourceCaches", 0, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ResourceCachesTipQ_Init(): any {
      (gt_ResourceCachesTipQ = rt.fn.TriggerCreate("gt_ResourceCachesTipQ_Func"));
      rt.fn.TriggerAddEventUnitRegion(gt_ResourceCachesTipQ, null, rt.fn.RegionFromId(29), true);
    }
    function* gt_SupplyTipQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!(((rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed) >= rt.fn.PlayerGetPropertyInt(gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesMade)))))) {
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
      rt.fn.libCamp_gf_CreateTipFromConversationState("StoryTips|Raynor02_Supply", 2, rt.fn.PlayerGroupAll());
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignHintDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_SupplyTipQ_Init(): any {
      (gt_SupplyTipQ = rt.fn.TriggerCreate("gt_SupplyTipQ_Func"));
      rt.fn.TriggerAddEventPlayerPropChange(gt_SupplyTipQ, gv_pLAYER_01_USER, rt.C.c_playerPropSuppliesUsed);
    }
    function* gt_StatMedicTrained_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.UnitGetOwner(rt.fn.EventUnit()), gv_pLAYER_01_USER))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnitProgressUnit()), "Medic"))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      (gv_medicsTrained += 1);
      return true;
    }
    function gt_StatMedicTrained_Init(): any {
      (gt_StatMedicTrained = rt.fn.TriggerCreate("gt_StatMedicTrained_Func"));
      rt.fn.TriggerAddEventUnitTrainProgress(gt_StatMedicTrained, null, rt.C.c_unitProgressStageComplete);
    }
    function* gt_ResourcePalletPickups_Func(testConds: any, runActions: any): Generator<any, any, any> {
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
      if ((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "PalletMinerals"))) {
        (gv_palletsCollected += 1);
      } else {
      }
      if ((rt.eq(rt.fn.UnitGetType(rt.fn.EventUnit()), "PalletGas"))) {
        (gv_palletsCollected += 1);
      } else {
      }
      if (((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 1, 1, 1), 1)) && ((gv_palletsCollected >= gv_numberOfPallets)))) {
        rt.fn.AchievementAward(gv_pLAYER_01_USER, "TRaynor02_2");
        rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      } else {
      }
      return true;
    }
    function gt_ResourcePalletPickups_Init(): any {
      (gt_ResourcePalletPickups = rt.fn.TriggerCreate("gt_ResourcePalletPickups_Func"));
      rt.fn.TriggerAddEventUnitAbility(gt_ResourcePalletPickups, null, rt.fn.AbilityCommand("PickupMinerals100", 0), rt.C.c_unitAbilStageExecute, false);
      rt.fn.TriggerAddEventUnitAbility(gt_ResourcePalletPickups, null, rt.fn.AbilityCommand("PickupGas100", 0), rt.C.c_unitAbilStageExecute, false);
    }
    function* gt_DefeatBaseDead_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(gv_inCinematic, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, null, rt.fn.UnitFilter(((1 << rt.C.c_targetFilterPreventDefeat)), 0, 0, 0), 0), rt.C.c_unitCountAlive), 0))))) {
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
      rt.fn.libCamp_gf_DisplayCampaignMessage(rt.fn.PlayerGroupAll(), 0, rt.fn.StringExternal("Param/Value/30C0C1F4"), 0);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerExecute(gt_Defeat, true, false);
      return true;
    }
    function gt_DefeatBaseDead_Init(): any {
      (gt_DefeatBaseDead = rt.fn.TriggerCreate("gt_DefeatBaseDead_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_DefeatBaseDead, 1.0, rt.C.c_timeGame);
    }
    function* gt_VictoryDominionOutpostCompleted_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(gv_gameOver, false))))) {
          return false;
        }
        if ((!((rt.eq(rt.fn.UnitGroupCount(rt.fn.UnitGroup(null, gv_pLAYER_02_DOMINION, null, rt.fn.UnitFilter(((1 << rt.C.c_targetFilterPreventDefeat)), 0, 0, 0), 0), rt.C.c_unitCountAlive), 0))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (gv_gameOver = true);
      (yield* rt.TriggerExecuteWait(gt_ObjectiveDestroytheDominionBaseComplete, true, true));
      (yield* rt.gen.libCamp_gf_RunMissionVictorySequence(gt_VictoryQ));
      return true;
    }
    function gt_VictoryDominionOutpostCompleted_Init(): any {
      (gt_VictoryDominionOutpostCompleted = rt.fn.TriggerCreate("gt_VictoryDominionOutpostCompleted_Func"));
      rt.fn.TriggerAddEventTimePeriodic(gt_VictoryDominionOutpostCompleted, 1.0, rt.C.c_timeGame);
    }
    function* gt_Victory_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.UnitPauseAll(true);
      if (((rt.eq(rt.fn.ObjectiveGetState(gv_objectiveDominionBase), rt.C.c_objectiveStateCompleted)) && (rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))) {
        rt.fn.AchievementAward(gv_pLAYER_01_USER, "TRaynor02_1");
      } else {
      }
      if (((rt.eq(rt.fn.libNtve_gf_DifficultyValueInt(0, 0, 1, 1), 1)) && ((!rt.eq(rt.fn.TimerGetRemaining(gv_achievementHardTimer), 0.0))))) {
        rt.fn.AchievementAward(gv_pLAYER_01_USER, "TRaynor02_3");
      } else {
      }
      rt.fn.VictoryPanelAddAchievement("TRaynor02_1");
      rt.fn.VictoryPanelAddAchievement("TRaynor02_2");
      rt.fn.VictoryPanelAddAchievement("TRaynor02_3");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsKilledCount");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsTrainedCount");
      rt.fn.VictoryPanelAddTrackedStatistic("UnitsLostCount");
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/6AFBD4E8"), rt.fn.StringExternal("Param/Value/A47B85AE"));
      rt.fn.VictoryPanelAddTrackedStatistic("StructuresBuiltCount");
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/8A2F86ED"), rt.fn.IntToText(gv_medicsTrained));
      rt.fn.VictoryPanelAddCustomStatisticLine(rt.fn.StringExternal("Param/Value/F60E71B0"), (((rt.fn.IntToText(gv_palletsCollected) + rt.fn.StringExternal("Param/Value/E1E7A872")) + rt.fn.IntToText(gv_numberOfPallets))));
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_pLAYER_01_USER, rt.C.c_gameOverVictory));
      return true;
    }
    function gt_Victory_Init(): any {
      (gt_Victory = rt.fn.TriggerCreate("gt_Victory_Func"));
    }
    function* gt_Defeat_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      (yield* rt.gen.libCamp_gf_EndCampaignMission(gv_pLAYER_01_USER, rt.C.c_gameOverDefeat));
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
      rt.fn.TriggerAddEventPlayerLeft(gt_VictoryCheat, gv_pLAYER_01_USER, rt.C.c_gameResultVictory);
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
      rt.fn.TriggerAddEventPlayerLeft(gt_DefeatCheat, gv_pLAYER_01_USER, rt.C.c_gameResultDefeat);
    }
    function* gt_ObjectiveDestroytheDominionBaseCreate_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/F014BD9E"), rt.fn.StringExternal("Param/Value/1834D61B"), rt.C.c_objectiveStateActive, true);
      (gv_objectiveDominionBase = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(3, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/DE4A6E49"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      return true;
    }
    function gt_ObjectiveDestroytheDominionBaseCreate_Init(): any {
      (gt_ObjectiveDestroytheDominionBaseCreate = rt.fn.TriggerCreate("gt_ObjectiveDestroytheDominionBaseCreate_Func"));
    }
    function* gt_ObjectiveDestroytheDominionBaseDiscoverQ_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      (yield* rt.TriggerExecuteWait(gt_ObjectiveDestroytheDominionBaseCreate, true, true));
      (yield* rt.gen.TriggerQueueEnter());
      rt.fn.VisRevealArea(gv_pLAYER_01_USER, rt.fn.RegionFromId(8), 8.0, false);
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.PointFromId(553), rt.fn.ColorWithAlpha(0.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      (gv_dominionBasePing = rt.fn.PingLastCreated());
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/C2FBFDD1"));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.TriggerQueueExit();
      return true;
    }
    function gt_ObjectiveDestroytheDominionBaseDiscoverQ_Init(): any {
      (gt_ObjectiveDestroytheDominionBaseDiscoverQ = rt.fn.TriggerCreate("gt_ObjectiveDestroytheDominionBaseDiscoverQ_Func"));
    }
    function* gt_ObjectiveDestroytheDominionBaseComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveDestroytheDominionBaseCreate, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveDominionBase, rt.C.c_objectiveStateCompleted);
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      rt.fn.PingDestroy(gv_dominionBasePing);
      return true;
    }
    function gt_ObjectiveDestroytheDominionBaseComplete_Init(): any {
      (gt_ObjectiveDestroytheDominionBaseComplete = rt.fn.TriggerCreate("gt_ObjectiveDestroytheDominionBaseComplete_Func"));
    }
    function* gt_ObjectiveRebelsCreate_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.ObjectiveCreate(rt.fn.StringExternal("Param/Value/CF60F8FD"), rt.fn.StringExternal("Param/Value/5E553DF6"), rt.C.c_objectiveStateActive, false);
      (gv_objectiveRebels = rt.fn.ObjectiveLastCreated());
      rt.fn.libCamp_gf_RegisterMissionObjective(4, rt.fn.ObjectiveLastCreated(), rt.fn.StringExternal("Param/Value/2C1A7BF3"));
      rt.fn.libNtve_gf_CreatePingFacingAngle(rt.fn.PlayerGroupAll(), "PingObjective", rt.fn.PointFromId(577), rt.fn.ColorWithAlpha(100.00, 100.00, 0.00, 0.00), 0.0, 270.0);
      (gv_rebelPing = rt.fn.PingLastCreated());
      rt.fn.PingSetTooltip(rt.fn.PingLastCreated(), rt.fn.StringExternal("Param/Value/2192741C"));
      return true;
    }
    function gt_ObjectiveRebelsCreate_Init(): any {
      (gt_ObjectiveRebelsCreate = rt.fn.TriggerCreate("gt_ObjectiveRebelsCreate_Func"));
    }
    function* gt_ObjectiveRebelsDiscover_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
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
      (yield* rt.TriggerExecuteWait(gt_ObjectiveRebelsCreate, true, true));
      (yield* rt.gen.Wait(rt.C.libCamp_gv_campaignObjectiveDelay, rt.C.c_timeReal));
      return true;
    }
    function gt_ObjectiveRebelsDiscover_Init(): any {
      (gt_ObjectiveRebelsDiscover = rt.fn.TriggerCreate("gt_ObjectiveRebelsDiscover_Func"));
    }
    function* gt_ObjectiveRebelsComplete_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveRebelsCreate, true, false);
      rt.fn.ObjectiveShow(gv_objectiveRebels, rt.fn.PlayerGroupAll(), true);
      rt.fn.ObjectiveSetState(gv_objectiveRebels, rt.C.c_objectiveStateCompleted);
      rt.fn.PingDestroy(gv_rebelPing);
      return true;
    }
    function gt_ObjectiveRebelsComplete_Init(): any {
      (gt_ObjectiveRebelsComplete = rt.fn.TriggerCreate("gt_ObjectiveRebelsComplete_Func"));
    }
    function* gt_ObjectiveRebelsFailed_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if (testConds) {
        if ((!((rt.eq(rt.fn.TriggerIsEnabled(rt.fn.TriggerGetCurrent()), true))))) {
          return false;
        }
        if ((!(((!rt.eq(rt.fn.ObjectiveGetState(gv_objectiveRebels), rt.C.c_objectiveStateCompleted)))))) {
          return false;
        }
      }
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerEnable(rt.fn.TriggerGetCurrent(), false);
      rt.fn.TriggerExecute(gt_ObjectiveRebelsCreate, true, false);
      rt.fn.ObjectiveSetState(gv_objectiveRebels, rt.C.c_objectiveStateFailed);
      rt.fn.PingDestroy(gv_rebelPing);
      return true;
    }
    function gt_ObjectiveRebelsFailed_Init(): any {
      (gt_ObjectiveRebelsFailed = rt.fn.TriggerCreate("gt_ObjectiveRebelsFailed_Func"));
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
      rt.fn.AITimePause(true);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.GameSetBackground(rt.C.c_backgroundFixed, "MarSaraSkyBox", 100.0);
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
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup("SCV", gv_pLAYER_02_DOMINION, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_72 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_72 > 50000) break;
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingUnit(rt.fn.AbilityCommand("SCVHarvest", 0), rt.fn.libNtve_gf_ClosestUnitToPoint(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), rt.fn.UnitGroup("MineralField", 0, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(155), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(187), ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00001", 0)) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00002", 0)))), (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor02_00");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingRaynor00001", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00001", 0)), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingTychus00002", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00002", 0)), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00001", 0)) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00002", 0)))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene00_Init(): any {
      (gt_BriefingScene00 = rt.fn.TriggerCreate("gt_BriefingScene00_Func"));
    }
    function* gt_BriefingScene01_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(194), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor02_01");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingTychus00003", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      rt.fn.TriggerExecute(gt_LowerCrane, true, false);
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(200), ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00003", 0)) + ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00004", (-1))) - 1.0)))), (-1), 10, true);
      (yield* rt.gen.Wait(((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00003", 0)) - 0.0)), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingRaynor00004", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00004", 0)), rt.C.c_timeReal));
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingTychus00005", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00005", 0)), rt.C.c_timeReal));
      (yield* rt.gen.Wait(((0.5 * ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00003", 0)) + ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00004", 0)) + rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingTychus00005", 0)))))))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene01_Init(): any {
      (gt_BriefingScene01 = rt.fn.TriggerCreate("gt_BriefingScene01_Func"));
    }
    function* gt_BriefingScene02_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(202), 0.0, (-1), 10, true);
      (yield* rt.gen.Wait(0.1, rt.C.c_timeReal));
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(434), ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00006", 0)) - 1.0)), (-1), 10, true);
      rt.fn.MovieStartRecording("Briefing_Video_TRaynor02_02");
      rt.fn.SoundPlay(rt.fn.SoundLink("TRaynor02BriefingRaynor00006", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      (yield* rt.gen.Wait(((1.5 * rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02BriefingRaynor00006", 0)))), rt.C.c_timeReal));
      (yield* rt.gen.Wait(5.0, rt.C.c_timeReal));
      rt.fn.MovieStopRecording();
      return true;
    }
    function gt_BriefingScene02_Init(): any {
      (gt_BriefingScene02 = rt.fn.TriggerCreate("gt_BriefingScene02_Func"));
    }
    function* gt_LowerCrane_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand Work End", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      return true;
    }
    function gt_LowerCrane_Init(): any {
      (gt_LowerCrane = rt.fn.TriggerCreate("gt_LowerCrane_Func"));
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
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      rt.fn.ActorSend(rt.fn.ActorFrom("::global.artifact"), "SetVisibility 1");
      rt.fn.libNtve_gf_CinematicMode(true, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.libNtve_gf_GlobalCinematicSetting(true);
      rt.fn.UnitClearSelection(gv_pLAYER_01_USER);
      rt.fn.PlayerSetState(gv_pLAYER_01_USER, rt.C.c_playerStateXPGain, false);
      rt.fn.GameTimeOfDayPause(true);
      rt.fn.GameSetBackground(rt.C.c_backgroundFixed, "MarSaraSkyBox", 100.0);
      rt.fn.AITimePause(true);
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_73 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_73 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroup(null, gv_pLAYER_01_USER, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_74 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_74 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupAlliance(gv_pLAYER_02_DOMINION, rt.C.c_unitAllianceAlly, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_75 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_75 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.UnitGroupLoopBegin(rt.fn.UnitGroupAlliance(gv_pLAYER_02_DOMINION, rt.C.c_unitAllianceAlly, rt.fn.RegionEntireMap(), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0));
      let __guard_76 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_76 > 50000) break;
        rt.fn.UnitRemove(rt.fn.UnitGroupLoopCurrent());
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      return true;
    }
    function gt_VictorySetup_Init(): any {
      (gt_VictorySetup = rt.fn.TriggerCreate("gt_VictorySetup_Func"));
    }
    function* gt_VictoryCinematic_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let lv_i: any = 0;
      let lv_craneMarines: any = null;
      let lv_portrait: any = 0;
      (lv_i = 0);
      (lv_craneMarines = rt.fn.UnitGroupEmpty());
      (lv_portrait = rt.C.c_invalidPortraitId);
      if ((!runActions)) {
        return true;
      }
      rt.fn.PlayerScoreValueEnable(gv_pLAYER_01_USER, "UnitsTrainedCount", false);
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(1308));
      rt.fn.UnitGroupAdd(lv_craneMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(1309));
      rt.fn.UnitGroupAdd(lv_craneMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(1310));
      rt.fn.UnitGroupAdd(lv_craneMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(1311));
      rt.fn.UnitGroupAdd(lv_craneMarines, rt.fn.UnitLastCreated());
      rt.fn.libNtve_gf_CreateUnitsAtPoint2(1, "Marine", 0, gv_pLAYER_01_USER, rt.fn.PointFromId(1312));
      rt.fn.UnitGroupAdd(lv_craneMarines, rt.fn.UnitLastCreated());
      rt.fn.TriggerExecute(gt_VictoryMarinePatrol, true, false);
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(748), 0.0, (-1), 10, true);
      rt.fn.TriggerSkippableBegin(rt.fn.PlayerGroupAll(), 0, null, true, false);
      (gv_victoryCinematicCompleted = false);
      rt.fn.CinematicFade(true, 1.0, rt.C.c_fadeStyleNormal, rt.fn.ColorWithAlpha(0.00, 0.00, 0.00, 0.00), 0.0, false);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      rt.fn.SoundtrackPlay(rt.fn.PlayerGroupAll(), rt.C.c_soundtrackCategoryMusic, "TRaynor02MusicOutro", rt.C.c_soundtrackCueAny, rt.C.c_soundtrackIndexAny, true);
      rt.fn.UnitGroupLoopBegin(lv_craneMarines);
      let __guard_77 = 0;
      while ((!rt.fn.UnitGroupLoopDone())) {
        if (++__guard_77 > 50000) break;
        rt.fn.UnitIssueOrder(rt.fn.UnitGroupLoopCurrent(), rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), rt.fn.libNtve_gf_PointOffsetTowardsPoint(rt.fn.UnitGetPosition(rt.fn.UnitGroupLoopCurrent()), 1.0, rt.fn.Point(47.0, 77.0))), rt.C.c_orderQueueReplace);
        rt.fn.UnitGroupLoopStep();
      }
      rt.fn.UnitGroupLoopEnd();
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(579), ((rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02Adjutant00066", 0)) - 1.0)), (-1), 10, true);
      (yield* rt.gen.Wait(1.0, rt.C.c_timeReal));
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Adjutant00066", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
      rt.fn.TriggerExecute(gt_RaiseCrane, true, false);
      rt.fn.CameraApplyInfo(gv_pLAYER_01_USER, rt.fn.CameraInfoFromId(580), rt.fn.SoundLengthSync(rt.fn.SoundLink("TRaynor02Tychus00067", 0)), (-1), 10, true);
      (yield* rt.gen.libCamp_gf_SendTransmissionCampaign(null, rt.fn.SoundLink("TRaynor02Tychus00067", 0), rt.C.c_transmissionDurationAdd, 0.0, true));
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
      let lv_fadeDuratioin: any = 0;
      (lv_fadeDuratioin = 0.0);
      if ((!runActions)) {
        return true;
      }
      rt.fn.TriggerExecute(gt_Victory, true, false);
      return true;
    }
    function gt_VictoryCleanup_Init(): any {
      (gt_VictoryCleanup = rt.fn.TriggerCreate("gt_VictoryCleanup_Func"));
    }
    function* gt_RaiseCrane_Func(testConds: any, runActions: any): Generator<any, any, any> {
      if ((!runActions)) {
        return true;
      }
      rt.fn.libNtve_gf_SetAllSoundChannelVolumes(2, rt.fn.PlayerGroupAll(), 0.0);
      rt.fn.SoundChannelSetVolume(rt.fn.PlayerGroupAll(), rt.C.c_soundCategoryVoice, 100.0, 0.0);
      rt.fn.SoundChannelSetVolume(rt.fn.PlayerGroupAll(), rt.C.c_soundCategoryDialogue, 100.0, 0.0);
      (yield* rt.gen.Wait(2.0, rt.C.c_timeGame));
      rt.fn.SoundPlay(rt.fn.SoundLink("Doodad_TRaynor02DigSiteCraneRaise", 0), rt.fn.PlayerGroupAll(), 100.0, 0.0);
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand Work Start", (rt.C.c_animFlagPlayForever | rt.C.c_animFlagNonLooping), rt.C.c_animTimeDefault);
      (yield* rt.gen.Wait(5.0, rt.C.c_timeGame));
      rt.fn.libNtve_gf_PlayAnimationOnDoodadsInRegion(rt.fn.RegionEntireMap(), "TRaynor02MineLift", rt.C.c_animNameDefault, "Stand Work", rt.C.c_animFlagPlayForever, rt.C.c_animTimeDefault);
      return true;
    }
    function gt_RaiseCrane_Init(): any {
      (gt_RaiseCrane = rt.fn.TriggerCreate("gt_RaiseCrane_Func"));
    }
    function* gt_VictoryMarinePatrol_Func(testConds: any, runActions: any): Generator<any, any, any> {
      let init_i: any = 0;
      let auto9137C3C2_ae: any = 0;
      let auto9137C3C2_ai: any = 0;
      let autoD9070CF7_ae: any = 0;
      let autoD9070CF7_ai: any = 0;
      let auto275BE933_ae: any = 0;
      let auto275BE933_ai: any = 0;
      let lv_marineUnits: any = Array.from({length: (5) + 1}, () => null);
      let lv_marinePoints1: any = Array.from({length: (5) + 1}, () => null);
      let lv_marinePoints2: any = Array.from({length: (5) + 1}, () => null);
      let lv_i: any = 0;
      (init_i = 0);
      let __guard_78 = 0;
      while ((init_i <= 4)) {
        if (++__guard_78 > 50000) break;
        (lv_marineUnits[init_i] = null);
        (init_i = (init_i + 1));
      }
      (init_i = 0);
      let __guard_79 = 0;
      while ((init_i <= 4)) {
        if (++__guard_79 > 50000) break;
        (lv_marinePoints1[init_i] = null);
        (init_i = (init_i + 1));
      }
      (init_i = 0);
      let __guard_80 = 0;
      while ((init_i <= 4)) {
        if (++__guard_80 > 50000) break;
        (lv_marinePoints2[init_i] = null);
        (init_i = (init_i + 1));
      }
      (lv_i = 0);
      if ((!runActions)) {
        return true;
      }
      (auto9137C3C2_ae = 4);
      (auto9137C3C2_ai = 1);
      (lv_i = 1);
      let __guard_81 = 0;
      while (((((auto9137C3C2_ai >= 0) && (lv_i <= auto9137C3C2_ae))) || (((auto9137C3C2_ai <= 0) && (lv_i >= auto9137C3C2_ae))))) {
        if (++__guard_81 > 50000) break;
        (lv_marinePoints1[lv_i] = rt.fn.PointWithOffsetPolar(rt.fn.PointFromId(1306), 1.0, ((rt.fn.IntToFixed(lv_i) * 90.0))));
        (lv_marinePoints2[lv_i] = rt.fn.PointWithOffsetPolar(rt.fn.PointFromId(1307), 1.0, ((rt.fn.IntToFixed(lv_i) * 90.0))));
        rt.fn.UnitCreate(1, "Marine", 0, gv_pLAYER_01_USER, lv_marinePoints1[1], 225.0);
        (lv_marineUnits[lv_i] = rt.fn.UnitLastCreated());
        if (rt.eq(lv_i, auto9137C3C2_ae)) {
          break;
        }
        (lv_i = (lv_i + auto9137C3C2_ai));
      }
      let __guard_82 = 0;
      while (true) {
        if (++__guard_82 > 50000) break;
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Marine", gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.PointFromId(1306), 1.5), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
          (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
          (autoD9070CF7_ae = 4);
          (autoD9070CF7_ai = 1);
          (lv_i = 1);
          let __guard_83 = 0;
          while (((((autoD9070CF7_ai >= 0) && (lv_i <= autoD9070CF7_ae))) || (((autoD9070CF7_ai <= 0) && (lv_i >= autoD9070CF7_ae))))) {
            if (++__guard_83 > 50000) break;
            rt.fn.UnitIssueOrder(lv_marineUnits[lv_i], rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), lv_marinePoints2[lv_i]), rt.C.c_orderQueueReplace);
            if (rt.eq(lv_i, autoD9070CF7_ae)) {
              break;
            }
            (lv_i = (lv_i + autoD9070CF7_ai));
          }
        } else {
        }
        if (((rt.fn.UnitGroupCount(rt.fn.UnitGroup("Marine", gv_pLAYER_01_USER, rt.fn.RegionCircle(rt.fn.PointFromId(1307), 1.5), rt.fn.UnitFilter(0, 0, ((1 << rt.C.c_targetFilterMissile)), (((1 << ((rt.C.c_targetFilterDead - 32)))) | ((1 << ((rt.C.c_targetFilterHidden - 32)))))), 0), rt.C.c_unitCountAlive) > 0))) {
          (yield* rt.gen.Wait(3.0, rt.C.c_timeGame));
          (auto275BE933_ae = 4);
          (auto275BE933_ai = 1);
          (lv_i = 1);
          let __guard_84 = 0;
          while (((((auto275BE933_ai >= 0) && (lv_i <= auto275BE933_ae))) || (((auto275BE933_ai <= 0) && (lv_i >= auto275BE933_ae))))) {
            if (++__guard_84 > 50000) break;
            rt.fn.UnitIssueOrder(lv_marineUnits[lv_i], rt.fn.OrderTargetingPoint(rt.fn.AbilityCommand("move", 0), lv_marinePoints1[lv_i]), rt.C.c_orderQueueReplace);
            if (rt.eq(lv_i, auto275BE933_ae)) {
              break;
            }
            (lv_i = (lv_i + auto275BE933_ai));
          }
        } else {
        }
        (yield* rt.gen.Wait(1.0, rt.C.c_timeGame));
      }
      return true;
    }
    function gt_VictoryMarinePatrol_Init(): any {
      (gt_VictoryMarinePatrol = rt.fn.TriggerCreate("gt_VictoryMarinePatrol_Func"));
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
      gt_InitialOrderGiven_Init();
      gt_TutorialReviewQ_Init();
      gt_BuildMarinesandSCVsQ_Init();
      gt_ProdQ_Init();
      gt_SupplySafetyQ_Init();
      gt_SupplySafetyCreateDrop_Init();
      gt_SupplySafetyTXT_Init();
      gt_SupplySafetyTXTkiller_Init();
      gt_DropshipRemover_Init();
      gt_SCVSafetySpawnQ_Init();
      gt_SCVSafetyCreateDrop_Init();
      gt_SCVSafetyTXT_Init();
      gt_SCVSafetyTXTkiller_Init();
      gt_SCVCargoUnload_Init();
      gt_SupplyDepotLoweredRaised_Init();
      gt_SupplyDepotBuilt_Init();
      gt_BarracksBuilt_Init();
      gt_SCVTrained_Init();
      gt_MedicTrained_Init();
      gt_BuildRefineryButtonPressed_Init();
      gt_BuildSCVButtonPressed_Init();
      gt_BuildMarineButtonPressed_Init();
      gt_DominionAttackerSquads_Init();
      gt_MedicEnergy_Init();
      gt_RebelsTriggeredProximity_Init();
      gt_RebelsTriggeredMarineCount_Init();
      gt_RebelsTriggeredQ_Init();
      gt_RebelsCompleteQ_Init();
      gt_RebelsDestroyed_Init();
      gt_RebelsRescuedQ_Init();
      gt_Colonist1Q_Init();
      gt_Colonist2Q_Init();
      gt_Colonist3Q_Init();
      gt_Colonist4Q_Init();
      gt_Colonist5Q_Init();
      gt_Colonist6Q_Init();
      gt_Colonist7Q_Init();
      gt_DominonGuardsInitialization_Init();
      gt_DominionGuards1_Init();
      gt_DominionGuards2_Init();
      gt_HellionAttack_Init();
      gt_HellionQ_Init();
      gt_MineGuardsActivate_Init();
      gt_MineGuardsLoop_Init();
      gt_MineGuardsDefeated_Init();
      gt_Despawning_Init();
      gt_MarineTauntQ_Init();
      gt_BunkerDeathQ_Init();
      gt_BarracksFactoryQ_Init();
      gt_ArtifactReveal_Init();
      gt_RockMiners_Init();
      gt_MinerLeft_Init();
      gt_MinerTop_Init();
      gt_MinerRight_Init();
      gt_MinerDespawn_Init();
      gt_StartAI_Init();
      gt_StartUpgradesH_Init();
      gt_StartUpgradesI_Init();
      gt_DominionAttackWaves_Init();
      gt_DominionRebelResponseWave_Init();
      gt_AttackWaveDivert_Init();
      gt_AIMinerals_Init();
      gt_AIGas_Init();
      gt_AICrippled_Init();
      gt_CampaignTipsQ_Init();
      gt_TipTutorialVideosQ_Init();
      gt_SCVTipQ_Init();
      gt_VespeneGasTipQ_Init();
      gt_TechLabTipQ_Init();
      gt_MedicTipQ_Init();
      gt_ResourceCachesTipQ_Init();
      gt_SupplyTipQ_Init();
      gt_StatMedicTrained_Init();
      gt_ResourcePalletPickups_Init();
      gt_DefeatBaseDead_Init();
      gt_VictoryDominionOutpostCompleted_Init();
      gt_Victory_Init();
      gt_Defeat_Init();
      gt_VictoryCheat_Init();
      gt_DefeatCheat_Init();
      gt_ObjectiveDestroytheDominionBaseCreate_Init();
      gt_ObjectiveDestroytheDominionBaseDiscoverQ_Init();
      gt_ObjectiveDestroytheDominionBaseComplete_Init();
      gt_ObjectiveRebelsCreate_Init();
      gt_ObjectiveRebelsDiscover_Init();
      gt_ObjectiveRebelsComplete_Init();
      gt_ObjectiveRebelsFailed_Init();
      gt_BriefingQ_Init();
      gt_BriefingScene00_Init();
      gt_BriefingScene01_Init();
      gt_BriefingScene02_Init();
      gt_LowerCrane_Init();
      gt_VictoryQ_Init();
      gt_VictorySetup_Init();
      gt_VictoryCinematic_Init();
      gt_VictoryCinematicEnd_Init();
      gt_VictoryCleanup_Init();
      gt_RaiseCrane_Init();
      gt_VictoryMarinePatrol_Init();
    }
    function InitMap(): any {
      InitLibs();
      InitGlobals();
      InitTriggers();
    }

    const triggerHandlers: Record<string, (testConds: boolean, runActions: boolean) => Generator<any, any, any>> = {
      'gt_AICrippled_Func': gt_AICrippled_Func,
      'gt_AIGas_Func': gt_AIGas_Func,
      'gt_AIMinerals_Func': gt_AIMinerals_Func,
      'gt_ArtifactReveal_Func': gt_ArtifactReveal_Func,
      'gt_AttackWaveDivert_Func': gt_AttackWaveDivert_Func,
      'gt_BarracksBuilt_Func': gt_BarracksBuilt_Func,
      'gt_BarracksFactoryQ_Func': gt_BarracksFactoryQ_Func,
      'gt_BriefingQ_Func': gt_BriefingQ_Func,
      'gt_BriefingScene00_Func': gt_BriefingScene00_Func,
      'gt_BriefingScene01_Func': gt_BriefingScene01_Func,
      'gt_BriefingScene02_Func': gt_BriefingScene02_Func,
      'gt_BuildMarineButtonPressed_Func': gt_BuildMarineButtonPressed_Func,
      'gt_BuildMarinesandSCVsQ_Func': gt_BuildMarinesandSCVsQ_Func,
      'gt_BuildRefineryButtonPressed_Func': gt_BuildRefineryButtonPressed_Func,
      'gt_BuildSCVButtonPressed_Func': gt_BuildSCVButtonPressed_Func,
      'gt_BunkerDeathQ_Func': gt_BunkerDeathQ_Func,
      'gt_CampaignTipsQ_Func': gt_CampaignTipsQ_Func,
      'gt_Colonist1Q_Func': gt_Colonist1Q_Func,
      'gt_Colonist2Q_Func': gt_Colonist2Q_Func,
      'gt_Colonist3Q_Func': gt_Colonist3Q_Func,
      'gt_Colonist4Q_Func': gt_Colonist4Q_Func,
      'gt_Colonist5Q_Func': gt_Colonist5Q_Func,
      'gt_Colonist6Q_Func': gt_Colonist6Q_Func,
      'gt_Colonist7Q_Func': gt_Colonist7Q_Func,
      'gt_DefeatBaseDead_Func': gt_DefeatBaseDead_Func,
      'gt_DefeatCheat_Func': gt_DefeatCheat_Func,
      'gt_Defeat_Func': gt_Defeat_Func,
      'gt_Despawning_Func': gt_Despawning_Func,
      'gt_DominionAttackWaves_Func': gt_DominionAttackWaves_Func,
      'gt_DominionAttackerSquads_Func': gt_DominionAttackerSquads_Func,
      'gt_DominionGuards1_Func': gt_DominionGuards1_Func,
      'gt_DominionGuards2_Func': gt_DominionGuards2_Func,
      'gt_DominionRebelResponseWave_Func': gt_DominionRebelResponseWave_Func,
      'gt_DominonGuardsInitialization_Func': gt_DominonGuardsInitialization_Func,
      'gt_DropshipRemover_Func': gt_DropshipRemover_Func,
      'gt_HellionAttack_Func': gt_HellionAttack_Func,
      'gt_HellionQ_Func': gt_HellionQ_Func,
      'gt_Init01Technology_Func': gt_Init01Technology_Func,
      'gt_Init02Players_Func': gt_Init02Players_Func,
      'gt_Init03Units_Func': gt_Init03Units_Func,
      'gt_Init04Music_Func': gt_Init04Music_Func,
      'gt_Init05Environment_Func': gt_Init05Environment_Func,
      'gt_Init06Difficulties_Func': gt_Init06Difficulties_Func,
      'gt_Init07Help_Func': gt_Init07Help_Func,
      'gt_InitialOrderGiven_Func': gt_InitialOrderGiven_Func,
      'gt_Initialization_Func': gt_Initialization_Func,
      'gt_IntroSequence_Func': gt_IntroSequence_Func,
      'gt_LowerCrane_Func': gt_LowerCrane_Func,
      'gt_MarineTauntQ_Func': gt_MarineTauntQ_Func,
      'gt_MedicEnergy_Func': gt_MedicEnergy_Func,
      'gt_MedicTipQ_Func': gt_MedicTipQ_Func,
      'gt_MedicTrained_Func': gt_MedicTrained_Func,
      'gt_MineGuardsActivate_Func': gt_MineGuardsActivate_Func,
      'gt_MineGuardsDefeated_Func': gt_MineGuardsDefeated_Func,
      'gt_MineGuardsLoop_Func': gt_MineGuardsLoop_Func,
      'gt_MinerDespawn_Func': gt_MinerDespawn_Func,
      'gt_MinerLeft_Func': gt_MinerLeft_Func,
      'gt_MinerRight_Func': gt_MinerRight_Func,
      'gt_MinerTop_Func': gt_MinerTop_Func,
      'gt_ObjectiveDestroytheDominionBaseComplete_Func': gt_ObjectiveDestroytheDominionBaseComplete_Func,
      'gt_ObjectiveDestroytheDominionBaseCreate_Func': gt_ObjectiveDestroytheDominionBaseCreate_Func,
      'gt_ObjectiveDestroytheDominionBaseDiscoverQ_Func': gt_ObjectiveDestroytheDominionBaseDiscoverQ_Func,
      'gt_ObjectiveRebelsComplete_Func': gt_ObjectiveRebelsComplete_Func,
      'gt_ObjectiveRebelsCreate_Func': gt_ObjectiveRebelsCreate_Func,
      'gt_ObjectiveRebelsDiscover_Func': gt_ObjectiveRebelsDiscover_Func,
      'gt_ObjectiveRebelsFailed_Func': gt_ObjectiveRebelsFailed_Func,
      'gt_ProdQ_Func': gt_ProdQ_Func,
      'gt_RaiseCrane_Func': gt_RaiseCrane_Func,
      'gt_RebelsCompleteQ_Func': gt_RebelsCompleteQ_Func,
      'gt_RebelsDestroyed_Func': gt_RebelsDestroyed_Func,
      'gt_RebelsRescuedQ_Func': gt_RebelsRescuedQ_Func,
      'gt_RebelsTriggeredMarineCount_Func': gt_RebelsTriggeredMarineCount_Func,
      'gt_RebelsTriggeredProximity_Func': gt_RebelsTriggeredProximity_Func,
      'gt_RebelsTriggeredQ_Func': gt_RebelsTriggeredQ_Func,
      'gt_ResourceCachesTipQ_Func': gt_ResourceCachesTipQ_Func,
      'gt_ResourcePalletPickups_Func': gt_ResourcePalletPickups_Func,
      'gt_RockMiners_Func': gt_RockMiners_Func,
      'gt_SCVCargoUnload_Func': gt_SCVCargoUnload_Func,
      'gt_SCVSafetyCreateDrop_Func': gt_SCVSafetyCreateDrop_Func,
      'gt_SCVSafetySpawnQ_Func': gt_SCVSafetySpawnQ_Func,
      'gt_SCVSafetyTXT_Func': gt_SCVSafetyTXT_Func,
      'gt_SCVSafetyTXTkiller_Func': gt_SCVSafetyTXTkiller_Func,
      'gt_SCVTipQ_Func': gt_SCVTipQ_Func,
      'gt_SCVTrained_Func': gt_SCVTrained_Func,
      'gt_StartAI_Func': gt_StartAI_Func,
      'gt_StartGame_Func': gt_StartGame_Func,
      'gt_StartUpgradesH_Func': gt_StartUpgradesH_Func,
      'gt_StartUpgradesI_Func': gt_StartUpgradesI_Func,
      'gt_StatMedicTrained_Func': gt_StatMedicTrained_Func,
      'gt_SupplyDepotBuilt_Func': gt_SupplyDepotBuilt_Func,
      'gt_SupplyDepotLoweredRaised_Func': gt_SupplyDepotLoweredRaised_Func,
      'gt_SupplySafetyCreateDrop_Func': gt_SupplySafetyCreateDrop_Func,
      'gt_SupplySafetyQ_Func': gt_SupplySafetyQ_Func,
      'gt_SupplySafetyTXT_Func': gt_SupplySafetyTXT_Func,
      'gt_SupplySafetyTXTkiller_Func': gt_SupplySafetyTXTkiller_Func,
      'gt_SupplyTipQ_Func': gt_SupplyTipQ_Func,
      'gt_TechLabTipQ_Func': gt_TechLabTipQ_Func,
      'gt_TipTutorialVideosQ_Func': gt_TipTutorialVideosQ_Func,
      'gt_TutorialReviewQ_Func': gt_TutorialReviewQ_Func,
      'gt_VespeneGasTipQ_Func': gt_VespeneGasTipQ_Func,
      'gt_VictoryCheat_Func': gt_VictoryCheat_Func,
      'gt_VictoryCinematicEnd_Func': gt_VictoryCinematicEnd_Func,
      'gt_VictoryCinematic_Func': gt_VictoryCinematic_Func,
      'gt_VictoryCleanup_Func': gt_VictoryCleanup_Func,
      'gt_VictoryDominionOutpostCompleted_Func': gt_VictoryDominionOutpostCompleted_Func,
      'gt_VictoryMarinePatrol_Func': gt_VictoryMarinePatrol_Func,
      'gt_VictoryQ_Func': gt_VictoryQ_Func,
      'gt_VictorySetup_Func': gt_VictorySetup_Func,
      'gt_Victory_Func': gt_Victory_Func,
    }
    rt.registerHandlers(triggerHandlers)
    return {
      initMap() { InitMap() },
    }
  },
}
