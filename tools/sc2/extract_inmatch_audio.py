#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: Extracts & transcodes missing in-match StarCraft II audio from local CASC
(`参考/sc2-casc`) and local storm study media (`experiments/environment-03/media`) into
compact MP3 assets and lazy runtime chunks under `src/presentation/sc2/packs/`:

1. In-match racial soundtracks & victory/defeat stingers:
   - `src/presentation/sc2/packs/music-{terran,zerg,protoss}.ts`
2. Battlefield tileset ambience, weather loops, lightning thunder & proximity world loops:
   - `src/presentation/sc2/packs/sfx-ambience.ts`
3. 3-Race bilingual (zhTW + enUS) faction advisor alerts (Adjutant / Queen / Executor):
   - `src/presentation/sc2/packs/advisor-{zh,en}-{terran,zerg,protoss}.ts`
4. Missing weapon (`ThermalLances`), active ability, warp-in, burrow, cloak & transport SFX:
   - `src/presentation/sc2/packs/sfx-abilities.ts`
5. Missing Protoss Adept bilingual unit voice packs:
   - `src/presentation/sc2/packs/voice-{zh,en}-adept.ts`
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASC_TOOL = ROOT / "参考/tools/casc_tool"
CASC_DIR = ROOT / "参考/sc2-casc"
FFMPEG = Path("/opt/homebrew/bin/ffmpeg") if Path("/opt/homebrew/bin/ffmpeg").exists() else Path("ffmpeg")

OUT_ASSETS = ROOT / "assets/placeholder-sc2"
PACKS_DIR = ROOT / "src/presentation/sc2/packs"

# 1. In-Match Racial Music & Stingers
MUSIC_SPECS: dict[str, dict[str, list[tuple[str, float | None]]]] = {
    "terran": {
        "tracks": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-01.ogg", 96.0),
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/terransc2-02.ogg", 96.0),
        ],
        "victory": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/ui_stinger_victorypanel01.ogg", 12.0),
        ],
        "defeat": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/ui_stinger_defeatpanelgeneric.ogg", 12.0),
        ],
    },
    "zerg": {
        "tracks": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/zergsc2-01.ogg", 92.0),
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/zergsc2-02.ogg", 96.0),
        ],
        "victory": [
            ("mods/swarm.sc2mod/base.sc2assets/assets/music/zexpedition02musiccutscene_missionvictorystinger.ogg", 12.0),
        ],
        "defeat": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/ui_stinger_fail01.ogg", 12.0),
        ],
    },
    "protoss": {
        "tracks": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/protosssc2-01.ogg", 96.0),
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/protosssc2-02.ogg", 96.0),
        ],
        "victory": [
            ("mods/void.sc2mod/base.sc2assets/assets/music/void_victory_stinger_01.ogg", 12.0),
        ],
        "defeat": [
            ("mods/liberty.sc2mod/base.sc2assets/assets/music/ui_stinger_fail02.ogg", 12.0),
        ],
    },
}

# 2. Ambience, Weather & Proximity World Object Loops
# Tuple: (source_path, is_local_repo_file, max_duration_sec, is_loop, channels, bitrate)
AMBIENCE_SPECS: dict[str, list[tuple[str, bool, float | None, bool, int, str]]] = {
    "amb_clear": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambience_marsara.ogg", False, 30.0, True, 2, "56k"),
    ],
    "amb_lush": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambience_belshir.ogg", False, 30.0, True, 2, "56k"),
    ],
    "amb_rain": [
        ("mods/swarm.sc2mod/base.sc2assets/assets/sounds/ambience_rainquad_loop.ogg", False, 24.0, True, 2, "56k"),
    ],
    "amb_snow": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambience_niflheim.ogg", False, 28.0, True, 2, "56k"),
    ],
    "amb_wind": [
        ("experiments/environment-03/media/wind.wav", True, 16.0, True, 2, "56k"),
    ],
    "amb_sand": [
        ("experiments/environment-03/media/sand.wav", True, 16.0, True, 2, "56k"),
    ],
    "amb_water": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/emitter_watercalm0.ogg", False, 14.0, True, 1, "48k"),
    ],
    "amb_vespene": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/units/vespenegeyser/vespenegeyser_ambience0.wav", False, 12.0, True, 1, "48k"),
    ],
    "amb_creep": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/effects/zerg_colonyinfestationloop0.wav", False, 10.0, True, 1, "48k"),
    ],
    "amb_fire": [
        ("mods/void.sc2mod/base.sc2assets/assets/sounds/fire_korhal_steady_loop_01.ogg", False, 12.0, True, 1, "48k"),
    ],
    "thunder": [
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambientoneshot_thunder1.ogg", False, 6.0, False, 2, "56k"),
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambientoneshot_thunder2.ogg", False, 6.0, False, 2, "56k"),
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambientoneshot_thunder4.ogg", False, 7.0, False, 2, "56k"),
        ("mods/liberty.sc2mod/base.sc2assets/assets/sounds/uni/ambience/tilesets/ambientoneshot_thunder7.ogg", False, 6.0, False, 2, "56k"),
    ],
}

# 3. Bilingual 3-Race Faction Advisor Alerts
ADVISOR_PATHS: dict[str, dict[str, str]] = {
    "terran": {
        "minerals": "localizeddata/sounds/terranunitvo/adjutant/alert_terranneedmoreminerals.ogg",
        "gas": "localizeddata/sounds/terranunitvo/adjutant/alert_terranneedmoregas.ogg",
        "supply": "localizeddata/sounds/terranunitvo/adjutant/alert_terranneedmorefood.ogg",
        "energy": "localizeddata/sounds/terranunitvo/adjutant/alert_terrannotenoughenergy.ogg",
        "build_error": "localizeddata/sounds/terranunitvo/adjutant/alert_terranbuilderror.ogg",
        "place_geyser": "localizeddata/sounds/terranunitvo/adjutant/alert_terranplaceonvespenegeyser.ogg",
        "place_rule": "localizeddata/sounds/terranunitvo/adjutant/alert_terranunacceptablelandingzone.ogg",
        "base_attack": "localizeddata/sounds/terranunitvo/adjutant/alert_terranbaseunderattack.ogg",
        "economy_attack": "localizeddata/sounds/terranunitvo/adjutant/alert_terraneconomyunderattack.ogg",
        "forces_attack": "localizeddata/sounds/terranunitvo/adjutant/alert_terranforcesunderattack.ogg",
        "upgrade_done": "localizeddata/sounds/terranunitvo/adjutant/alert_terranupgradecomplete.ogg",
        "research_done": "localizeddata/sounds/terranunitvo/adjutant/alert_terranresearchcomplete.ogg",
        "special_done": "localizeddata/sounds/terranunitvo/adjutant/alert_terranaddoncomplete.ogg",
        "minerals_depleted": "localizeddata/sounds/terranunitvo/adjutant/alert_terranmineralsdepleted.ogg",
        "gas_depleted": "localizeddata/sounds/terranunitvo/adjutant/alert_terranvespenegeyserexhausted.ogg",
    },
    "zerg": {
        "minerals": "localizeddata/sounds/zergunitvo/queen/alert_zergneedmoreminerals.ogg",
        "gas": "localizeddata/sounds/zergunitvo/queen/alert_zergneedmoregas.ogg",
        "supply": "localizeddata/sounds/zergunitvo/queen/alert_zergneedmorefood.ogg",
        "energy": "localizeddata/sounds/zergunitvo/queen/alert_zergnotenoughenergy.ogg",
        "build_error": "localizeddata/sounds/zergunitvo/queen/alert_zergbuilderror.ogg",
        "place_geyser": "localizeddata/sounds/zergunitvo/queen/alert_zergplaceonvespenegeyser.ogg",
        "place_rule": "localizeddata/sounds/zergunitvo/queen/alert_zergplaceoncreep.ogg",
        "base_attack": "localizeddata/sounds/zergunitvo/queen/alert_zergbaseunderattack.ogg",
        "economy_attack": "localizeddata/sounds/zergunitvo/queen/alert_zergeconomyunderattack.ogg",
        "forces_attack": "localizeddata/sounds/zergunitvo/queen/alert_zergforcesunderattack.ogg",
        "upgrade_done": "localizeddata/sounds/zergunitvo/queen/alert_zergevolutioncomplete.ogg",
        "research_done": "localizeddata/sounds/zergunitvo/queen/alert_zergmutationcomplete.ogg",
        "special_done": "localizeddata/sounds/zergunitvo/queen/alert_zergmetamorphosiscomplete.ogg",
        "minerals_depleted": "localizeddata/sounds/zergunitvo/queen/alert_zergmineralsdepleted.ogg",
        "gas_depleted": "localizeddata/sounds/zergunitvo/queen/alert_zergvespenegeyserexhausted.ogg",
    },
    "protoss": {
        "minerals": "localizeddata/sounds/protossunitvo/executor/alert_protossneedmoreminerals.ogg",
        "gas": "localizeddata/sounds/protossunitvo/executor/alert_protossneedmoregas.ogg",
        "supply": "localizeddata/sounds/protossunitvo/executor/alert_protossneedmorefood.ogg",
        "energy": "localizeddata/sounds/protossunitvo/executor/alert_protossnotenoughenergy.ogg",
        "build_error": "localizeddata/sounds/protossunitvo/executor/alert_protossbuilderror.ogg",
        "place_geyser": "localizeddata/sounds/protossunitvo/executor/alert_protossplaceonvespenegeyser.ogg",
        "place_rule": "localizeddata/sounds/protossunitvo/executor/alert_protossprotossplaceinpowerfield.ogg",
        "base_attack": "localizeddata/sounds/protossunitvo/executor/alert_protossbaseunderattack.ogg",
        "economy_attack": "localizeddata/sounds/protossunitvo/executor/alert_protosseconomyunderattack.ogg",
        "forces_attack": "localizeddata/sounds/protossunitvo/executor/alert_protossforcesunderattack.ogg",
        "upgrade_done": "localizeddata/sounds/protossunitvo/executor/alert_protossupgradecomplete.ogg",
        "research_done": "localizeddata/sounds/protossunitvo/executor/alert_protossresearchcomplete.ogg",
        "special_done": "localizeddata/sounds/protossunitvo/executor/alert_protossprotosswarpincomplete.ogg",
        "minerals_depleted": "localizeddata/sounds/protossunitvo/executor/alert_protossmineralsdepleted.ogg",
        "gas_depleted": "localizeddata/sounds/protossunitvo/executor/alert_protossvespenegeyserexhausted.ogg",
    },
}

# 4. Missing Weapon (`ThermalLances`) & Active Ability / Tactical Action SFX
ABILITY_SPECS: dict[str, list[str]] = {
    "colossus_attack_launch": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/colossus/colossus_attacklaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/colossus/colossus_attacklaunch1.wav",
    ],
    "colossus_attack_impact": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/colossus/colossus_attackimpact0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/colossus/colossus_attackimpact1.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/colossus/colossus_attackimpact2.wav",
    ],
    "blink": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/stalker/stalker_blink0.wav",
        "campaigns/void.sc2campaign/base.sc2assets/assets/sounds/stalkershakuras_blinkshieldrestore_launch01_1ch.wav",
    ],
    "adept_transfer": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/adept_psionictransferlaunch_01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/adept_psionictransferteleport_01.wav",
    ],
    "psi_storm": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/hightemplar/hightemplar_psionicstormlaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/hightemplar/hightemplar_psionicstormimpact0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/hightemplar/hightemplar_psionicstormimpact1.wav",
    ],
    "archon_warp": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/hightemplar/hightemplar_archonwarp0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/hightemplar/hightemplar_archonbirth0.wav",
    ],
    "psionic_shock": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/disruptor_overcharge_start_01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/disruptor_discharge_01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/disruptor_discharge_02.wav",
    ],
    "queen_inject": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/queen/queen_spawnlarvalaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/queen/queen_spawnlarvalaunch1.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/queen/queen_spawnlarvalarvabirth0.wav",
    ],
    "fungal_growth": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/infestor/infestor_fungalgrowthlaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/infestor/infestor_fungalgrowthimpact0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/infestor/infestor_fungalgrowthimpact1.wav",
    ],
    "corrosive_bile": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/ravager_corrosivebile_attacklaunch01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/ravager_corrosivebile_attacklaunch02.wav",
    ],
    "corrosive_bile_impact": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/ravager_corrosivebile_explosion01.wav",
    ],
    "tactical_jump": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/unused/battlecruiser_hyperspacein01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/unused/battlecruiser_hyperspacein02.wav",
    ],
    "auto_turret_drop": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/raven/raven_autoturret_releaseimpact0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/raven/raven_autoturret_releaseimpact1.wav",
    ],
    "anti_armor": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/raven/raven_hunterseekerlaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/raven/raven_hunterseekerlaunch1.wav",
    ],
    "kd8_launch": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/reaper/reaper_d8chargeattacklaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/reaper/reaper_d8chargeattacklaunch1.wav",
    ],
    "kd8_explode": [
        "mods/void.sc2mod/base.sc2assets/assets/sounds/reaper_kd8chargeexplosion01.wav",
        "mods/void.sc2mod/base.sc2assets/assets/sounds/reaper_kd8chargeexplosion02.wav",
    ],
    "warp_in": [
        "mods/core.sc2mod/base.sc2assets/assets/sounds/ui_ac_warpin01.wav",
        "mods/core.sc2mod/base.sc2assets/assets/sounds/ui_ac_warpin02.wav",
        "mods/core.sc2mod/base.sc2assets/assets/sounds/ui_ac_warpin03.wav",
    ],
    "burrow_down": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/burrowing/zerg_burrowsmall0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/burrowing/zerg_burrowlarge0.wav",
    ],
    "burrow_up": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/sharedeffects/burrowing/zerg_unburrowsmall0.wav",
        "mods/swarm.sc2mod/base.sc2assets/assets/sounds/widowmine_unburrow00.wav",
    ],
    "cloak_on": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/abilities/terran_cloakon.wav",
    ],
    "cloak_off": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/sharedeffects/abilities/terran_cloakoff.wav",
    ],
    "medivac_load": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/medivac/medivac_load0.wav",
    ],
    "medivac_unload": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/medivac/medivac_unload0.wav",
    ],
    "overlord_load": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/overlord/overlord_load0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/overlord/overlord_load1.wav",
    ],
    "overlord_unload": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/overlord/overlord_unload0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/overlord/overlord_unload1.wav",
    ],
    "afterburners": [
        "mods/swarm.sc2mod/base.sc2assets/assets/sounds/medivac_afterburneron_01.wav",
        "mods/swarm.sc2mod/base.sc2assets/assets/sounds/medivac_afterburneron_02.wav",
    ],
    "medivac_heal": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/terran/medivac/medivac_healstart.wav",
    ],
    "chrono_boost": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/nexus/nexus_chronoboostlaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/nexus/nexus_chronoboostimpact0.wav",
    ],
    "guardian_shield": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sentry/sentry_guardianshieldlaunch0.wav",
    ],
    "force_field": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sentry/sentry_forcefieldlaunch.wav",
    ],
    "void_beam": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/voidray/voidray_weaponstart.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/protoss/sentry/sentry_weaponstart.wav",
    ],
    "lurker_spine": [
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/lurker/lurker_attacklaunch0.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/lurker/lurker_attacklaunch1.wav",
        "mods/liberty.sc2mod/base.sc2assets/assets/sounds/zerg/lurker/lurker_attacklaunch2.wav",
    ],
}

# 5. Protoss Adept Bilingual Unit Voice Packs (`voice-zh-adept.ts`, `voice-en-adept.ts`)
ADEPT_VO_SPECS: dict[str, dict[str, list[str]]] = {
    "zh": {
        "ready": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_ready00.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_ready01.ogg",
        ],
        "select": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_what00.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_what01.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_what02.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_what03.ogg",
        ],
        "move": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_yes00.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_yes01.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_yes02.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_yes03.ogg",
        ],
        "attack": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_attack00.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_attack01.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_attack02.ogg",
        ],
        "repeat": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed00.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed01.ogg",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed02.ogg",
        ],
        "death": [
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_death00.wav",
            "mods/void.sc2mod/zhtw.sc2assets/localizeddata/sounds/vo/protoss/adept_death_np00.wav",
        ],
    },
    "en": {
        "ready": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_ready00.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_ready01.ogg",
        ],
        "select": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_what00.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_what01.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_what02.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_what03.ogg",
        ],
        "move": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_yes00.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_yes01.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_yes02.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_yes03.ogg",
        ],
        "attack": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_attack00.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_attack01.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_attack02.ogg",
        ],
        "repeat": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed00.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed01.ogg",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_pissed02.ogg",
        ],
        "death": [
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_death00.wav",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_death01.wav",
            "mods/void.sc2mod/enus.sc2assets/localizeddata/sounds/vo/protoss/adept_death02.wav",
        ],
    },
}


def probe_duration(src: Path) -> float:
    ffprobe = FFMPEG.parent / "ffprobe" if FFMPEG.parent != Path(".") else Path("ffprobe")
    cmd = [
        str(ffprobe),
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(src),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return float(res.stdout.strip())


def transcode_mp3(
    src: Path,
    dst: Path,
    *,
    channels: int = 1,
    sample_rate: int = 24000,
    bitrate: str = "48k",
    max_duration: float | None = None,
    fade_loop: bool = False,
) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    dur = probe_duration(src)
    target_dur = min(dur, max_duration) if max_duration is not None else dur

    af_filters: list[str] = []
    if fade_loop and target_dur > 3.0:
        fade_in = min(0.8, target_dur * 0.08)
        fade_out = min(1.4, target_dur * 0.12)
        af_filters.append(f"afade=t=in:st=0:d={fade_in:.2f}")
        af_filters.append(f"afade=t=out:st={max(0.1, target_dur - fade_out):.2f}:d={fade_out:.2f}")

    cmd = [str(FFMPEG), "-y", "-v", "error", "-i", str(src)]
    if max_duration is not None and dur > max_duration:
        cmd += ["-t", f"{target_dur:.2f}"]
    if af_filters:
        cmd += ["-af", ",".join(af_filters)]
    cmd += [
        "-ac", str(channels),
        "-ar", str(sample_rate),
        "-c:a", "libmp3lame",
        "-b:a", bitrate,
        str(dst),
    ]
    subprocess.run(cmd, check=True)


def write_pack_ts(pack_path: Path, header_comment: str, groups: dict[str, list[Path]], reuse_groups: dict[str, str] | None = None) -> None:
    lines = [f"// PLACEHOLDER_SC2: {header_comment}"]
    var_by_key: dict[str, list[str]] = {}
    idx = 0
    for key, files in groups.items():
        vars_for_key: list[str] = []
        for f in files:
            rel = os.path.relpath(f, pack_path.parent).replace("\\", "/")
            var = f"clip_{idx}"
            idx += 1
            lines.append(f"import {var} from '{rel}'")
            vars_for_key.append(var)
        var_by_key[key] = vars_for_key

    lines.append("")
    lines.append("export default {")
    for key, vars_for_key in var_by_key.items():
        lines.append(f"  {key}: [{', '.join(vars_for_key)}],")
    if reuse_groups:
        for alias_key, src_key in reuse_groups.items():
            lines.append(f"  {alias_key}: [{', '.join(var_by_key[src_key])}],")
    lines.append("} as const")
    lines.append("")
    pack_path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    casc_paths: set[str] = set()
    for race_spec in MUSIC_SPECS.values():
        for entries in race_spec.values():
            for p, _ in entries:
                casc_paths.add(p)
    for entries in AMBIENCE_SPECS.values():
        for p, is_local, *_ in entries:
            if not is_local:
                casc_paths.add(p)
    for lang_code, casc_locale in [("zh", "zhtw.sc2assets"), ("en", "enus.sc2assets")]:
        for race, mapping in ADVISOR_PATHS.items():
            for rel in mapping.values():
                casc_paths.add(f"mods/liberty.sc2mod/{casc_locale}/{rel}")
    for paths in ABILITY_SPECS.values():
        for p in paths:
            casc_paths.add(p)
    for lang_map in ADEPT_VO_SPECS.values():
        for paths in lang_map.values():
            for p in paths:
                casc_paths.add(p)

    with tempfile.TemporaryDirectory(prefix="sc2_audio_extract_") as tmp_str:
        tmp_dir = Path(tmp_str)
        list_txt = tmp_dir / "paths.txt"
        raw_out = tmp_dir / "raw"
        raw_out.mkdir(parents=True, exist_ok=True)
        sorted_paths = sorted(casc_paths)
        list_txt.write_text("\n".join(sorted_paths) + "\n", encoding="utf-8")

        print(f"Extracting {len(sorted_paths)} CASC audio files...")
        subprocess.run(
            [str(CASC_TOOL), "batch", str(CASC_DIR), str(list_txt), str(raw_out)],
            check=True,
        )

        def resolve_extracted(casc_rel: str) -> Path:
            exact = raw_out / casc_rel
            if exact.exists():
                return exact
            # Case-insensitive fallback walk
            lower_target = casc_rel.lower()
            for cand in raw_out.rglob("*"):
                if cand.is_file() and cand.relative_to(raw_out).as_posix().lower() == lower_target:
                    return cand
            raise FileNotFoundError(f"Missing extracted CASC file: {casc_rel}")

        # 1. Music packs
        for race, spec in MUSIC_SPECS.items():
            groups: dict[str, list[Path]] = {}
            for key, entries in spec.items():
                out_files: list[Path] = []
                for i, (casc_rel, max_dur) in enumerate(entries):
                    src = resolve_extracted(casc_rel)
                    dst = OUT_ASSETS / "music" / race / f"{key}_{i}.mp3"
                    transcode_mp3(
                        src,
                        dst,
                        channels=2,
                        sample_rate=32000,
                        bitrate="64k",
                        max_duration=max_dur,
                        fade_loop=(key == "tracks"),
                    )
                    out_files.append(dst)
                groups[key] = out_files
            write_pack_ts(
                PACKS_DIR / f"music-{race}.ts",
                f"Lazy in-match {race.capitalize()} soundtrack & victory/defeat stingers",
                groups,
            )

        # 2. Ambience & Weather pack
        amb_groups: dict[str, list[Path]] = {}
        for key, entries in AMBIENCE_SPECS.items():
            out_files = []
            for i, (rel_path, is_local, max_dur, is_loop, ch, br) in enumerate(entries):
                src = (ROOT / rel_path) if is_local else resolve_extracted(rel_path)
                suffix = f"_{i}" if len(entries) > 1 else ""
                dst = OUT_ASSETS / "ambience" / f"{key}{suffix}.mp3"
                transcode_mp3(
                    src,
                    dst,
                    channels=ch,
                    sample_rate=32000 if ch == 2 else 24000,
                    bitrate=br,
                    max_duration=max_dur,
                    fade_loop=is_loop,
                )
                out_files.append(dst)
            amb_groups[key] = out_files
        write_pack_ts(
            PACKS_DIR / "sfx-ambience.ts",
            "Lazy battlefield tileset ambience, weather beds, thunder & proximity loops",
            amb_groups,
        )

        # 3. 3-Race Bilingual Advisor packs
        for lang, casc_locale in [("zh", "zhtw.sc2assets"), ("en", "enus.sc2assets")]:
            for race, mapping in ADVISOR_PATHS.items():
                adv_groups: dict[str, list[Path]] = {}
                for key, rel in mapping.items():
                    src = resolve_extracted(f"mods/liberty.sc2mod/{casc_locale}/{rel}")
                    dst = OUT_ASSETS / "advisor" / lang / race / f"{key}.mp3"
                    transcode_mp3(src, dst, channels=1, sample_rate=24000, bitrate="48k")
                    adv_groups[key] = [dst]
                write_pack_ts(
                    PACKS_DIR / f"advisor-{lang}-{race}.ts",
                    f"Lazy {race.capitalize()} ({lang}) tactical advisor alerts",
                    adv_groups,
                )

        # 4. Ability & Missing Weapon SFX pack
        abil_groups: dict[str, list[Path]] = {}
        for key, paths in ABILITY_SPECS.items():
            out_files = []
            for i, casc_rel in enumerate(paths):
                src = resolve_extracted(casc_rel)
                dst = OUT_ASSETS / "abilities" / f"{key}_{i}.mp3"
                transcode_mp3(src, dst, channels=1, sample_rate=24000, bitrate="48k", max_duration=4.5)
                out_files.append(dst)
            abil_groups[key] = out_files
        write_pack_ts(
            PACKS_DIR / "sfx-abilities.ts",
            "Lazy multi-variant SC2 ability, warp-in, burrow, cloak, transport & ThermalLances SFX pack",
            abil_groups,
        )

        # 5. Protoss Adept Bilingual Unit Voice packs
        for lang, cue_map in ADEPT_VO_SPECS.items():
            vo_groups: dict[str, list[Path]] = {}
            for cue, paths in cue_map.items():
                out_files = []
                for i, casc_rel in enumerate(paths):
                    src = resolve_extracted(casc_rel)
                    dst = OUT_ASSETS / "terran" / "voices" / lang / "adept" / f"{cue}-{i + 1:02d}.mp3"
                    transcode_mp3(src, dst, channels=1, sample_rate=24000, bitrate="48k")
                    out_files.append(dst)
                vo_groups[cue] = out_files
            write_pack_ts(
                PACKS_DIR / f"voice-{lang}-adept.ts",
                f"Lazy Protoss Adept ({lang}) unit voice pack",
                vo_groups,
                reuse_groups={"stop": "select", "hold": "select", "burnt": "death", "exploded": "death"},
            )

    # Print summary of generated assets
    for sub in ["music", "ambience", "advisor", "abilities"]:
        folder = OUT_ASSETS / sub
        files = list(folder.rglob("*.mp3"))
        total_kb = sum(f.stat().st_size for f in files) / 1024
        print(f"  {sub:10s}: {len(files):3d} files, {total_kb:7.1f} KB")
    print("Done generating all packs!")


if __name__ == "__main__":
    main()
