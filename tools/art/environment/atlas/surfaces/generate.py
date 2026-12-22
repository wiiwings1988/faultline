"""Build the three production atlases. Sources stay uncoupled from the game build."""
from pathlib import Path
import json
import numpy as np
from PIL import Image

from fields import Field,S
from organic import soil,gravel,foliage,paving
from geology import water,space,lava,bedrock,sediment,tar,ice,snow
from panels import metalwork,temple

ROOT=Path(__file__).resolve().parents[5]
DEST=ROOT/'assets/environment/atlas/01'
SLOT=512
GRID=6
GUTTER=(SLOT-S)//2


def render(key):
    f=Field(key)
    group=int(key[1:3])
    if group in (1,2,7):return soil(f,key)
    if group==3:return water(f,key)
    if group in (4,18):return foliage(f,key)
    if group==5:return gravel(f,key)
    if group==8:return space(f)
    if group in (6,9,10,11,12,13,14):return metalwork(f,key)
    if group in (15,16):return lava(f,key)
    if group in (17,21,23,27):return bedrock(f,key)
    if group==19:return paving(f,key)
    if group==20:return temple(f,key)
    if group in (22,28):return sediment(f,key)
    if group==24:return tar(f)
    if group==25:return ice(f)
    if group==26:return snow(f,key)
    raise ValueError(key)


def main():
    items=json.loads(Path(__file__).with_name('items.json').read_text())
    DEST.mkdir(exist_ok=True,parents=True)
    channels=('color','normal','mask')
    atlases=[Image.new('RGB',(GRID*SLOT,)*2) for _ in channels]
    for n,key in enumerate(sorted(items)):
        print(key,items[key],flush=True)
        for image,pixels in zip(atlases,render(key),strict=True):
            guarded=np.pad(pixels,((GUTTER,GUTTER),(GUTTER,GUTTER),(0,0)),mode='wrap')
            image.paste(Image.fromarray(guarded),(n%GRID*SLOT,n//GRID*SLOT))
    for image,channel,quality in zip(atlases,channels,(94,95,94)):
        output=DEST/('surface-'+channel+'.jpg')
        image.save(output,quality=quality,optimize=True,subsampling=0)
        print(output.relative_to(ROOT),output.stat().st_size)


if __name__=='__main__':
    main()
