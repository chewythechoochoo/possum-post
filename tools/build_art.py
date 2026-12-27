"""assets/source/*.png -> assets/img/*.webp : trim, slice sheets, scale. Safe to re-run."""
from PIL import Image
import numpy as np
from scipy import ndimage as ndi
from pathlib import Path
R=Path(__file__).resolve().parent.parent; S=R/'assets/source'; T=R/'assets/style-tests'; O=R/'assets/img'
def rgba(p): return Image.open(p).convert('RGBA')
def clean(im):
    """Drop stray specks: alpha blobs under 0.02% of the picture."""
    a=np.array(im); m=a[...,3]>20; lab,n=ndi.label(m,np.ones((3,3)))
    if n>1:
        sz=ndi.sum(m,lab,range(1,n+1)); bad=np.isin(lab,[i+1 for i,s in enumerate(sz) if s<m.size*2e-4]); a[bad]=0
    a[a[...,3]<=6]=0
    return Image.fromarray(a)
def trim(im,pad=2):
    b=im.getchannel('A').point(lambda v:255 if v>20 else 0).getbbox()
    return im.crop((max(0,b[0]-pad),max(0,b[1]-pad),min(im.width,b[2]+pad),min(im.height,b[3]+pad)))
def save(im,key,mx):
    im=im.copy(); im.thumbnail((mx,mx),Image.LANCZOS); im.save(O/f'{key}.webp',quality=90,alpha_quality=95,method=6)
done=[]
def have(p): return p.exists()
# --- hero poses share one pixel scale, matched on the satchel, whose real size never changes
hero={'idle':T/'A1-possum.png',**{p:S/f'hero_{p}.png' for p in('throw','dead','hurt','cheer')}}
def satchel(im):
    a=np.array(im).astype(int); r,g,b,al=[a[...,i] for i in range(4)]
    m=(al>200)&(r>75)&(r<140)&(g>40)&(g<95)&(b>25)&(b<75)&(r-b>30); lab,n=ndi.label(m)
    return ndi.sum(m,lab,range(1,n+1)).max()**.5 if n else 0
base=satchel(rgba(hero['idle'])); ref=520/trim(clean(rgba(hero['idle']))).height
for p,f in hero.items():
    if not have(f): continue
    im=clean(rgba(f)); k=ref*(1 if p=='idle' else base/satchel(im)); im=trim(im)
    im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS); im.save(O/f'hero_{p}.webp',quality=90,alpha_quality=95,method=6)
    done.append(f'hero_{p} {im.size} k={k/ref:.2f}')
# --- single sprites
one={'comp_snail':T/'A2-snail.png','en_chompbox':T/'A3-mailbox.png','en_binsworth':T/'A4-raccoon.png'}
for f in S.glob('*.png'):
    if f.stem[:5] in('comp_',) or f.stem[:3]=='en_' or f.stem[:4]=='npc_': one[f.stem]=f
big={'en_binsworth','en_bathilda','en_undeliverable','en_doghouse','en_luggage','en_yak'}
for k,f in one.items():
    save(trim(clean(rgba(f))),k,760 if k in big else 560); done.append(k)
# --- backgrounds
for k,f in {'bg_lane':T/'A0-background.png','bg_marsh':S/'bg_marsh.png','bg_frost':S/'bg_frost.png','bg_office':S/'bg_office.png'}.items():
    if have(f): Image.open(f).convert('RGB').save(O/f'{k}.webp',quality=88,method=6); done.append(k)
if have(S/'logo.png'): save(trim(clean(rgba(S/'logo.png'))),'logo',900); done.append('logo')
# --- sheets: every blob goes to the grid cell that holds its centre of mass
def sheet(f,keys,cols,rows,mx):
    if not have(f): return
    im=clean(rgba(f)); a=np.array(im); m=a[...,3]>20
    grow=ndi.binary_dilation(m,iterations=3); lab,n=ndi.label(grow); H,W=m.shape
    cell={}
    for i,(cy,cx) in enumerate(ndi.center_of_mass(m,lab,range(1,n+1)),1): cell.setdefault(int(cy//(H/rows))*cols+int(cx//(W/cols)),[]).append(i)
    for c,key in enumerate(keys):
        if c not in cell: print('!! empty cell',f.stem,c,key); continue
        b=a.copy(); b[~np.isin(lab,cell[c])]=0; save(trim(Image.fromarray(b)),key,mx); done.append(key)
st=lambda s:['st_'+x for x in s.split()]
sheet(S/'sheet1.png',st('papercut tailwind bulkmail window mailstorm doubleknock rushhour seconddelivery signature'),3,3,300)
sheet(S/'sheet2.png',st('sameday corners roughly glass thissideup shatter bubblewrap soup cardboard'),3,3,300)
sheet(S/'sheet3.png',st('moneyback coverage drippy wick museum flammable royalseal stagefright returned'),3,3,300)
sheet(S/'sheet4.png',st('postmortem extrastiff certified')+['ic_'+x for x in 'coin heart atk def reroll bolt'.split()],3,3,300)
sheet(S/'sheet5_gear.png',['gear_'+x for x in 'cap cone beanie satchel cart lunchbox rubberband bell sparetail'.split()],3,3,300)
sheet(S/'strip_fx.png',['ic_letter','ic_bigparcel','ic_wax'],3,1,460)
print(len(done),'written'); print('\n'.join(d for d in done if d.startswith('hero')))
