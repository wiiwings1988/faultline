"""Cut and master existing Sound studio takes. Run from the project root.
Keep the private WAV/DAT pairs in .work/weather-advisor/{race}_{lang}[2]/.
The game only needs the final mono MP3s and the four lazy pack modules.
"""
from pathlib import Path
import subprocess

root = Path('.work/weather-advisor')
# Every edit is a cut within one actor's recordings. Timings in seconds.
cuts = {
    'terran_zh': [
        [(.40, 1.32), (2.31, 4.98)],
        [(6.26, 7.05), (31.74, 33.50)],
        [(10.23, 11.29, 2), (11.73, 14.22, 2)],
        [(18.32, 19.35), (20.33, 22.85)],
        [(24.25, 25.68), (14.31, 16.9)],
        [(30.31, 31.10), (2.31, 4.98)],
        [(36.35, 37.5), (20.34, 22.85)],
        [(35.27, 36.39, 2), (36.91, 39.12, 2)],
        [(6.29, 7.05), (20.33, 22.85)],
    ],
    'zerg_zh': [
        [(.34, 1.67), (31.96, 34.94)],
        [(6.34, 7.73), (8.19, 10.94)],
        [(12.33, 13.66), (14.36, 16.91)],
        [(15.13, 16.31, 2), (26.04, 29.01)],
        [(35.23, 35.50, 2), (20.268, 20.54, 2), (20.898, 21.67, 2), (26.04, 29.01)],
        [(30.29, 31.61), (31.96, 34.94)],
        [(30.20, 34.17, 2)],
        [(42.25, 43.43), (31.96, 34.94)],
        [(6.34, 7.73), (31.48, 34.17, 2)],
    ],
    'terran_en': [
        [(.36, 1.41), (2.52, 4.92)],
        [(6.27, 7.39), (8.47, 10.87)],
        [(12.30, 13.28), (14.29, 16.94)],
        [(18.26, 19.30), (20.01, 22.85)],
        [(24.28, 25.44), (26.28, 28.96)],
        [(30.30, 31.68), (32.40, 34.95)],
        [(36.27, 37.7), (38.02, 40.96)],
        [(42.29, 43.48), (45.08, 46.92)],
        [(6.27, 7.39), (38.02, 40.96)],
    ],
    'zerg_en': [
        [(.27, 1.70), (2.22, 4.97)],
        [(6.25, 7.47), (8.20, 10.96)],
        [(12.25, 13.33), (13.80, 16.91)],
        [(18.16, 19.62), (20.28, 22.94)],
        [(24.29, 25.60), (26.12, 29.02)],
        [(30.24, 31.67), (32.00, 34.96)],
        [(36.32, 37.66), (37.96, 40.98)],
        [(42.35, 43.84), (32.00, 34.96)],
        [(6.25, 7.47), (37.96, 40.98)],
    ],
}
keys = ['clear', 'drizzle', 'rain', 'snow', 'sand', 'wind', 'thaw', 'shift', 'sleet']
for bank, parts in cuts.items():
    race, lang = bank.split('_')
    folder = Path('assets/weather-advisor/01') / lang / race
    folder.mkdir(parents=True, exist_ok=True)
    imports, rows = [], []
    for key, utterance in zip(keys, parts, strict=True):
        data = bytearray()
        for start, end, *take in utterance:
            src, = (root / (bank + ('2' if take else ''))).glob('music-*.wav')
            data += subprocess.check_output(['ffmpeg','-v','error','-ss',str(start),'-i',str(src),
                '-t',str(end - start),'-af',f'afade=t=in:d=0.006,afade=t=out:st={end-start-.006}:d=0.006','-ac','1','-ar','48000','-f','s16le','-'])
        # Light comms presence vs a lower, doubled organic voice.
        color = ('highpass=f=155,lowpass=f=7900,equalizer=f=2500:t=q:w=1:g=2,atempo=1.08'
                 if race == 'terran' else
                 'asetrate=41300,aresample=48000,atempo=1.24,highpass=f=78,lowpass=f=7200,aecho=0.82:0.86:24|57:0.24|0.12')
        target = folder / (key + '.mp3')
        subprocess.run(['ffmpeg','-v','error','-y','-ar','48000','-ac','1','-f','s16le','-i','-',
            '-af',color+',loudnorm=I=-17:TP=-2:LRA=7','-ar','32000','-codec:a','libmp3lame','-q:a','2',str(target)],
            input=data, check=True)
        imports.append(f"import {key} from '../../../../{target}'")
        rows.append(f'  weather_{key}: [{key}],')
    pack = Path(f'src/presentation/sc2/packs/advisor-{lang}-{race}-weather.ts')
    pack.write_text('// Original weather calls. Rebuild with tools/audio/weather-advisor.py\n' +
                    '\n'.join(imports) + '\n\nexport default {\n' + '\n'.join(rows) + '\n} as const\n')
