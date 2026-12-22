"""Offline D01-D21 atlas authoring. Run from any directory with python3 -B."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
import json

from kit import Model,Glb
import flora, strata, relics

HERE=Path(__file__).resolve().parent
TARGET=HERE.parents[4]/'assets/environment/atlas/01/nature.glb'

def main():
    glb=Glb()
    names=json.loads((HERE/'items.json').read_text(encoding='utf8'))
    for item,title in names.items():
        group,k=map(int,item[1:].split('-'))
        model=Model(item)
        author=flora if group<8 else relics if group in (14,15,16) else strata
        author.build(model,group,k)
        glb.emit(model,title)
    glb.save(TARGET)

if __name__=='__main__':main()
