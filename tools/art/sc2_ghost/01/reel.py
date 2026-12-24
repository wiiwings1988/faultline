"""Pack the 24 fps offline renders; optional left column comes from source_reel.py."""
from pathlib import Path
import argparse, tempfile, subprocess, os

root=Path(__file__).resolve().parents[4]
work=root/'.work/ghost-01'
out=root/'docs/units/sc2_ghost'

def encode(frames,sidecar):
    final=out/('Ghost-01A-Mocap.mp4' if sidecar else 'Ghost-01A-Upper.mp4')
    cmd=['ffmpeg','-v','error','-nostdin','-y']
    def track(path):
        cmd.extend(['-framerate','24','-start_number','1','-i',str(path/'%04d.png')])
    if sidecar:track(work/'source')
    track(frames)
    if sidecar:
        cmd+=['-filter_complex','[0:v][1:v]hstack=inputs=2:shortest=1,format=yuv420p[program]','-map','[program]']
    cmd+=['-c:v','libx264','-pix_fmt','yuv420p','-preset','medium','-crf','15',
        '-frames:v','252','-an','-movflags','+faststart','-metadata','title=断层前线 · 幽灵 01A 上半身试装',
        '-metadata','comment=Torso motion cues: CMU Graphics Lab, NSF EIA-0196217, BVH conversion Bruce Hahne.']
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        staged=Path(tmp)/final.name
        subprocess.run(cmd+[str(staged)],check=True)
        os.replace(staged,final)
        print(final)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--frames',type=Path,default=work/'frames')
    ap.add_argument('--compare',action='store_true')
    opts=ap.parse_args()
    encode(opts.frames,False)
    if opts.compare:encode(opts.frames,True)

if __name__=='__main__':main()
