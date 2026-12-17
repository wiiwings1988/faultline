"""Offline albedo migration; the shipping build reads only the versioned PNG."""
import base64, hashlib, io, json
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[4]
sourceImage=Path(__file__).with_name('source-soil.png')
image=Image.open(sourceImage).resize((512,512),Image.Resampling.LANCZOS).convert('RGB')
pixels=image.load();original=image.copy().load();size=512
for y in range(size):
 for x in range(size):
  sx=size-x-1;sy=size-y-1;wx=abs(x/(size-1)-.5);wy=abs(y/(size-1)-.5)
  pixels[x,y]=tuple(round(original[x,y][c]*(1-wx)*(1-wy)+original[sx,y][c]*wx*(1-wy)+original[x,sy][c]*(1-wx)*wy+original[sx,sy][c]*wx*wy) for c in range(3))
out=root/'assets/environment/terrain/01';out.mkdir(parents=True,exist_ok=True)
image.save(out/'basalt-albedo.png')
provenance={'source':'out/Faultline-Weather-02.html / sources.land','sourceSha256':'83b4c5b86d192bec67c2d426adb6026e1c9802eed919fc59953fa1d898b33462','crop':[630,310,510,380],'size':512,'operation':'playable-soil crop with periodic mirror-seam blend; no painted skyline or objects','author':'project-owned environment study','runtime':'versioned PNG only; no dependency on source HTML','rebuildSource':'tools/art/environment/terrain/source-soil.png','rebuildSourceSha256':hashlib.sha256(sourceImage.read_bytes()).hexdigest()}
(out/'provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n')
