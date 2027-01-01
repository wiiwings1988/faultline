import json,sys
from pathlib import Path
root=Path(sys.argv[1]).resolve()
data=Path(__file__).with_name('player.html').read_text()
for name,p in [('__PAIRS__','compare/index.json'),('__REFS__','references/frames.json')]:
    data=data.replace(name,json.dumps(json.loads((root/p).read_text()),ensure_ascii=False).replace('</','<\\/'))
(root/'index.html').write_text(data)
