"""Build the local review page. No game code or assets are embedded here."""
from pathlib import Path
from urllib.parse import urlencode
import json
import subprocess

HERE=Path(__file__).resolve().parent
OUT=HERE.parents[3]/'outputs/terrain-benchmarks'

def chapter(at,title,section,note,world):
    return dict(at=at,title=title,section=section,note=note,url='../../StarCraft3.html?'+urlencode(world))

def main():
    script=json.loads((HERE/'shots/benchmark/reel.json').read_text())['parts']
    scenes=[]
    for plan,take in zip(script,json.loads((OUT/'sc2/timeline.json').read_text()),strict=True):
        assert plan['shot']==take['source']
        id=plan['shot'].split('/')[0].removeprefix('film-')
        o=take['shot']
        target=dict(map=id,view=o['view'],weather=o.get('weather','clear'),daytime=o.get('daytime','day'),ai='none',fog=0)
        if id=='organic':target.update(map='meinhoff',race='zerg')
        scenes.append(chapter(take['at'],take['title'],take['section'],take['note'],target))
    data=json.loads((OUT/'wc3/comparison.json').read_text())
    wcPlan=json.loads((HERE.parent/'wc3maps/glacial.edit.json').read_text())['parts']
    wc=[]
    for item,label in zip(data,wcPlan,strict=True):
        assert item['name']==label['name']
        o=item['shot']
        wc.append(chapter(item['at'],label['site'],label['condition'],label['note'],
            dict(map='glacial',view=o['view'],weather=o.get('weather','clear'),daytime='day',ai='none',fog=0)))
    walks=[chapter(0,'南坡往返','联盟人族','实际点选人族农民，从低处上坡，再原路返回。两段独立录像在转向处重新取景。',dict(map='glacial',view='ridge',ai='none',weather='clear',daytime='day',fog=0))]
    storm=[chapter(0,'雷雨与湿面','梅茵霍夫','约 5 秒处可看到闪电照亮金属坡口。对应记录中的场景闪光峰值发生在 5.12 秒。',dict(map='meinhoff',view='pass',ai='none',weather='rain',daytime='nightfall',fog=0))]
    reels=[
        ['SC2 巡览','sc2/terrain-benchmarks.mp4','sc2/cover.jpg',scenes],
        ['WC3 前后对照','wc3/comparison.mp4','wc3/cover.jpg',wc],
        ['农民过坡','wc3/walk.mp4','wc3/walk.jpg',walks],
        ['雷雨','sc2/storm.mp4','sc2/storm.jpg',storm],
    ]
    for (_,file,poster,_),at in zip(reels,[1.7,2,2,5.11],strict=True):
        subprocess.run(['ffmpeg','-y','-nostdin','-v','error','-ss',str(at),'-i',OUT/file,
                        '-frames:v','1','-q:v','2',OUT/poster],check=True)
    html=(HERE/'review.html.in').read_text().replace('/*DATA*/',json.dumps(reels,ensure_ascii=False).replace('</','<\\/'))
    (OUT/'review.html').write_text(html)

if __name__=='__main__':main()
