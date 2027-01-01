"""Verify the real recordings, then assemble silent review strips. No source frame is painted over."""
import argparse,json,os,sys,subprocess,hashlib
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
def read(p):return json.loads(p.read_text())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(p,obj):p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
def require(value,text):
    if not value:raise ValueError(text)
def run(cmd):subprocess.run(cmd,check=True)
def probe(path):
    raw=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,codec_name,width,height:packet=pts_time','-of','json',path]))
    require(len(raw['streams'])==1 and raw['streams'][0]['codec_type']=='video','silent video required')
    stream=raw['streams'][0];pts=[float(x['pts_time'])for x in raw['packets']]
    run(['ffmpeg','-nostdin','-v','error','-xerror','-i',path,'-map','0:v:0','-fps_mode','passthrough','-enc_time_base:v','1:1000','-f','null','-'])
    return dict(codec=stream['codec_name'],size=[stream['width'],stream['height']],frames=len(pts),lastPTS=max(pts),sha256=digest(path))

def verify(source,meta,mode):
    v=probe(source);s=meta['settings'];t=s['surface']['treatment'];p=meta['shot']
    require(not meta['errors'] and s['clip']['ticks']>0 and t['size']==v['size']==[1920,1080] and v['codec']=='vp9','runtime capture')
    require(v['lastPTS']>=p['seconds']-.2 and v['frames']>=p['seconds']*20,'short recording')
    require(s['surface']['art']==(1 if mode=='old' else 2),'surface revision')
    require(t['mode']==p.get('mode','production') and (t['mode']!='basic' or min(t['basicFrames'])>0),'light path')
    require(s['weather']==s['clip']['weather']==p.get('weather','clear') and s['daytime']==s['clip']['daytime']=='day','day/weather drift')
    return dict(**v,ticks=s['clip']['ticks'],treatment=t['mode'],weather=s['weather'],art=s['surface']['art'],pngSHA256=digest(source.with_suffix('.png')))

def compare(root,a,b):
    x,y=[read(root/'raw'/(k+'.json'))for k in (a,b)]
    for attr in ('scale','pitch','span','aspect'):
        require(x['settings'][attr]==y['settings'][attr],'lens mismatch')
    for attr in ('seconds','pan'):
        require(x['shot'][attr]==y['shot'][attr],'pan mismatch')
    same=a.split('/')[0]==b.split('/')[0]
    if same:require(x['settings']['center']==y['settings']['center'] and x['shot']['center']==y['shot']['center'],'camera mismatch')
    return dict(sameMap=same,centers=[t['shot']['center']for t in (x,y)],pitch=x['settings']['pitch'],scale=x['settings']['scale'],pan=x['shot']['pan'],seconds=x['shot']['seconds'])

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('out',type=Path);cli.add_argument('--font',default='/System/Library/Fonts/STHeiti Medium.ttc')
    cli.add_argument('--selected',nargs='*',type=int)
    cli.add_argument('--summary',type=int,default=7)
    args=cli.parse_args();root=args.out.resolve()
    pairs=read(root/'shots/pairs.json');jobs={m['id']:m for m in read(root/'pipeline/jobs.json')}
    folder=root/'compare';folder.mkdir(exist_ok=True)
    captions=folder/'labels';captions.mkdir(exist_ok=True)
    font=ImageFont.truetype(args.font,27);big=ImageFont.truetype(args.font,33)
    logs={};receipt=[]
    for i,(name,a,b,l,r,note,ref) in enumerate(pairs,1):
        if args.selected and i not in args.selected:continue
        ID=f'{i:02d}'
        camera=compare(root,a,b)
        paths=[root/'raw'/(k+'.webm') for k in (a,b)]
        title=jobs[b.split('/')[0]]['title'] if camera['sameMap'] else '同一 Tileset'
        strip=Image.new('RGB',(2560,88),'#0c161d')
        draw=ImageDraw.Draw(strip)
        for offset,label,side,color in [(0,l,'A','#90b5cb'),(1280,r,'B','#8de5bd')]:
            draw.rounded_rectangle((offset+26,20,offset+75,68),radius=10,fill=color)
            draw.text((offset+51,44),side,font=big,fill='#0c161d',anchor='mm')
            draw.text((offset+94,44),label,font=big,fill='white',anchor='lm')
            draw.text((offset+1244,44),f'{ID}    {title}    /    {name}',font=font,fill='#a1b8c5',anchor='rm')
        tag=captions/(ID+'.png');strip.save(tag)
        mp4=folder/(ID+'.mp4')
        filt=';'.join(f'[{n}:v]setpts=PTS-STARTPTS,fps=30,scale=1280:720:flags=lanczos,setsar=1,format=yuv420p[v{n}]' for n in range(2))+';[v0][v1]hstack=shortest=1[pair];[2:v]format=yuv420p,setsar=1[top];[top][pair]vstack=shortest=1[out]'
        run(['ffmpeg','-v','error','-nostdin','-xerror','-y','-i',paths[0],'-i',paths[1],'-loop','1','-framerate','30','-i',tag,'-filter_complex',filt,'-map','[out]','-c:v','libx264','-threads','5','-crf','17','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart','-an',mp4])
        run(['ffmpeg','-v','error','-nostdin','-y','-i',mp4,'-frames:v','1','-q:v','2',folder/(ID+'.jpg')])
        receipt.append(dict(id=ID,title=title,name=name,a=a,b=b,left=l,right=r,reference=ref,note=note,camera=camera))
        print('pair',ID,flush=True)
    if args.selected:return
    lst=folder/'sequence.txt'
    lst.write_text(''.join("file '"+r['id']+".mp4'\n" for r in receipt[:args.summary]))
    run(['ffmpeg','-v','error','-xerror','-nostdin','-y','-f','concat','-safe','1','-i',lst,'-c','copy','-an','-movflags','+faststart',root/'review.mp4'])
    save(folder/'index.json',receipt)
    for p in sorted((root/'raw').glob('*/*/*.webm')):
        require((p.parent/'status').read_text().strip()=='0','capture exit')
        logs[str(p.relative_to(root))]=verify(p,read(p.with_suffix('.json')),p.parent.name)
    for p in [*sorted(folder.glob('*.mp4')),root/'review.mp4']:
        meta=probe(p);require(meta['size']==[2560,808]and meta['frames']>170,'pair decode')
        logs[str(p.relative_to(root))]=meta
    save(root/'audit/media.json',logs)
    print('verified',len(logs))
if __name__=='__main__':main()
