// PLACEHOLDER_SC2 / PLACEHOLDER_WC3 · local jukebox only. Track IDs are
// shared by the build and player. The source recordings stay outside src.
// Match the existing Jem's Tune master (-19 LUFS at .41) at playback time.
function master(id,title,lufs,format='ogg'){
  return {
    packId:'presentation/sc2/packs/bgm-record-'+id+'.js',
    title,format,origin:format==='ogg'?'自由之翼':'魔兽争霸 III',
    gain:.41*Math.pow(10,(-19-lufs)/20)
  }
}

export const localRecords={
  rumble:master('rumble','Rumble',-13.5),
  scribblin:master('scribblin','Scribblin’',-12.9),
  dimlights:master('dimlights','Dim Lights',-12.9),
  terranupthenight:master('terranupthenight','Terran Up the Night',-9.1),
  zergshotgunyou:master('zergshotgunyou','A Zerg, a Shotgun, and You',-13.8),
  sweethomealabama:master('sweethomealabama','Sweet Home Alabama',-12.8),
  suspiciousminds:master('suspiciousminds','Suspicious Minds',-13),
  rawpower:master('rawpower','Raw Power',-11),
  americantrilogy:master('americantrilogy','An American Trilogy',-12.5),
  freebird:master('freebird','Free Bird',-12.9),
  comradeship:master('comradeship','战友情谊',-13.2,'flac'),
  bloodelftheme:master('bloodelftheme','血精灵主题曲',-13.3,'flac')
}
