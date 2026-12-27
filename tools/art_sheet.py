"""Contact sheet of every game image -> docs/art-sheet.png"""
from PIL import Image, ImageDraw
from pathlib import Path
R=Path(__file__).resolve().parent.parent; O=R/'assets/img'
ks=[k for k in sorted(p.stem for p in O.glob('*.webp')) if not k.startswith('bg_')]
n=12; c=150; h=((len(ks)+n-1)//n)*(c+16); W=Image.new('RGB',(n*c,h+330),(150,190,200)); d=ImageDraw.Draw(W)
for i,k in enumerate(ks):
    im=Image.open(O/f'{k}.webp').convert('RGBA'); im.thumbnail((c-10,c-10)); x,y=(i%n)*c,(i//n)*(c+16)
    W.paste(im,(x+(c-im.width)//2,y+c-5-im.height),im); d.text((x+6,y+c),k,fill='black')
for i,b in enumerate(('bg_lane','bg_marsh','bg_frost','bg_office')):
    im=Image.open(O/f'{b}.webp'); im.thumbnail((400,310)); W.paste(im,(120+i*430,h+10))
W.save(R/'docs/art-sheet.png')
