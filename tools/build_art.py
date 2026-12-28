"""assets/source/*.png -> assets/img/*.webp : trim, slice sheets, scale. Safe to re-run."""
from PIL import Image, ImageDraw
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
big={'en_binsworth','en_bathilda','en_undeliverable','en_doghouse','en_luggage','en_yak','en_tibbs','en_inkwell','en_glacier'}
# These two were drawn with white eyes, which vanish on a pale face.
eyes={'en_inkwell':[(345,271),(549.5,279.3)],'en_glacier':[(317.3,252.7),(433.5,256.4)]}
for k,f in one.items():
    im=clean(rgba(f))
    for x,y in eyes.get(k,[]):
        big_im=im.crop((int(x)-10,int(y)-10,int(x)+11,int(y)+11)).resize((168,168),Image.LANCZOS); cx,cy=(x-int(x)+10)*8,(y-int(y)+10)*8
        ImageDraw.Draw(big_im).ellipse((cx-42,cy-42,cx+42,cy+42),fill=(16,15,19,255)); im.paste(big_im.resize((21,21),Image.LANCZOS),(int(x)-10,int(y)-10))
    save(trim(im),k,760 if k in big else 560); done.append(k)
# --- backgrounds
for k,f in {'bg_lane':T/'A0-background.png','bg_marsh':S/'bg_marsh.png','bg_frost':S/'bg_frost.png','bg_office':S/'bg_office.png'}.items():
    if have(f): Image.open(f).convert('RGB').save(O/f'{k}.webp',quality=88,method=6); done.append(k)
if have(S/'logo.png'): save(trim(clean(rgba(S/'logo.png'))),'logo',900); done.append('logo')
# --- sheets: every blob goes to the grid cell that holds its centre of mass
def sheet(f,keys,cols,rows,mx,scale=None,fix=lambda a:a):
    """`scale` keeps all cells at one size (poses of one character) instead of fitting each to `mx`. None as a key skips a cell."""
    if not have(f): return
    im=clean(rgba(f)); a=fix(np.array(im)); done_cells={}; m=a[...,3]>20
    grow=ndi.binary_dilation(m,iterations=3); lab,n=ndi.label(grow); H,W=m.shape
    cell={}
    for i,(cy,cx) in enumerate(ndi.center_of_mass(m,lab,range(1,n+1)),1): cell.setdefault(int(cy//(H/rows))*cols+int(cx//(W/cols)),[]).append(i)
    for c,key in enumerate(keys):
        if key is None: continue
        if c not in cell: print('!! empty cell',f.stem,c,key); continue
        b=a.copy(); b[~np.isin(lab,cell[c])]=0; done_cells[key]=trim(Image.fromarray(b)); done.append(key)
    k=scale/done_cells[keys[0]].height if scale else None
    for key,im in done_cells.items():
        if k: im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS)
        save(im,key,mx)
st=lambda s:['st_'+x for x in s.split()]
def one_cap(a):
    """The hurt armadillo was drawn with a cap on his head and another in the air. He only owns one."""
    h,w=a.shape[:2]; lab,n=ndi.label(a[...,3]>20)
    for i,o in enumerate(ndi.find_objects(lab),1):
        cy,cx=(o[0].start+o[0].stop)/2,(o[1].start+o[1].stop)/2
        if cy>h/2 and cx<w/3 and (o[0].stop-o[0].start)<h*.15: a[lab==i]=0
    return a
def green_cross(a):
    """The nurse's cross must not be red: a red cross on white is a protected emblem."""
    h,w=a.shape[:2]; r,g,b,al=[a[...,i].astype(int) for i in range(4)]; yy,xx=np.mgrid[:h,:w]
    red=(al>200)&(r-g>45)&(r>150)&(yy<h*.5)&(xx<w*.5); lab,n=ndi.label(ndi.binary_dilation(red,iterations=2))
    for i in range(1,n+1):
        m=red&(lab==i); ys,xs=np.where(m)
        if len(ys)<60: continue
        ring=ndi.binary_dilation(m,iterations=7)&~ndi.binary_dilation(m,iterations=3)&(al>200)
        if np.median(a[ring][:,:3].min(axis=1))<205: continue  # cheeks sit on green, the crosses on white
        t=((r-g)[m]/ (r-g)[m].max()).clip(0,1)[:,None]; a[m,:3]=(a[m,:3]*(1-t)+np.array([96,150,112])*t).astype(np.uint8)
    return a
sheet(S/'sheet1.png',st('papercut tailwind bulkmail window mailstorm doubleknock rushhour seconddelivery signature'),3,3,300)
sheet(S/'sheet2.png',st('sameday corners roughly glass thissideup shatter bubblewrap soup cardboard'),3,3,300)
sheet(S/'sheet3.png',st('moneyback coverage drippy wick museum flammable royalseal stagefright returned'),3,3,300)
sheet(S/'sheet4.png',st('postmortem extrastiff certified')+['ic_'+x for x in 'coin heart atk def reroll bolt'.split()],3,3,300)
sheet(S/'sheet5_gear.png',['gear_'+x for x in 'cap cone beanie satchel cart lunchbox rubberband bell sparetail'.split()],3,3,300)
sheet(S/'strip_fx.png',['ic_letter','ic_bigparcel','ic_wax'],3,1,460)
sheet(S/'sheet6_gear.png',['gear_'+x for x in 'helmet partyhat nightcap thermos strongbox toolbox matchbox stopwatch magnet'.split()],3,3,300)
sheet(S/'sheet7_stamps.png',st('chainletter tracked fingers postagedue warmhands ghostwriter')+['ic_goal','ic_party','ic_lock'],3,3,300)
# --- several characters in one picture
sheet(S/'cast_commons.png',['en_'+x for x in 'gnome bin nettle clam coldcase caroler'.split()],3,2,560)
sheet(S/'cast_elites.png',['en_'+x for x in 'mower heron walrus'.split()],3,1,760)
sheet(S/'cast_companions.png',['comp_'+x for x in 'frog skunk crab ladybird'.split()],2,2,560,fix=green_cross)
for who in ('armadillo','pigeon'): # poses in the order they were drawn; the sixth is asleep and not used yet
    key={'armadillo':'arma','pigeon':'pigeon'}[who]
    sheet(S/f'hero_{who}_sheet.png',[f'{key}_{x}' for x in 'idle throw dead hurt cheer'.split()]+[None],3,2,900,scale=520,fix=one_cap if who=='armadillo' else lambda a:a)
print(len(done),'written'); print('\n'.join(d for d in done if d.startswith('hero')))
