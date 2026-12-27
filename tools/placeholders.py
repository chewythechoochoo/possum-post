"""Fill assets/img with stand-ins for keys whose final art is not there yet."""
from PIL import Image
from pathlib import Path
R=Path(__file__).resolve().parent.parent; S=R/'assets/style-tests'; O=R/'assets/img'; O.mkdir(exist_ok=True)
stamps='papercut tailwind bulkmail window mailstorm doubleknock rushhour seconddelivery signature sameday corners roughly glass thissideup shatter bubblewrap soup cardboard moneyback coverage drippy wick museum flammable royalseal stagefright returned postmortem extrastiff certified'.split()
enemies='chompbox hedgefund sprinkler doghouse binsworth brollybat newtspaper puddle luggage bathilda snowgrump prickicle sledgoat yak undeliverable'.split()
K={}
for p in 'idle throw dead hurt cheer'.split(): K['hero_'+p]='A1-possum'
for c in 'snail hedgehog moth mole'.split(): K['comp_'+c]='A2-snail'
for e in enemies: K['en_'+e]='A4-raccoon' if e in('doghouse','binsworth','luggage','bathilda','yak','undeliverable') else 'A3-mailbox'
for n in 'campfire vending tortoise fox well beetle badger signpost parcel'.split(): K['npc_'+n]='A2-snail'
for b in 'lane marsh frost office'.split(): K['bg_'+b]='A0-background'
for s in stamps: K['st_'+s]='A2-snail'
for g in 'cap cone beanie satchel cart lunchbox rubberband bell sparetail'.split(): K['gear_'+g]='A2-snail'
for i in 'coin heart atk def reroll letter bigparcel wax bolt'.split(): K['ic_'+i]='A2-snail'
K['logo']='A1-possum'
def load(n,bg):
    i=Image.open(S/(n+'.png'))
    if bg: return i.convert('RGB')
    i=i.convert('RGBA'); return i.crop(i.getchannel('A').point(lambda v:255 if v>20 else 0).getbbox())
cache={n:load(n,n.endswith('background')) for n in set(K.values())}
made=0
for k,n in K.items():
    f=O/(k+'.webp')
    if f.exists(): continue
    im=cache[n].copy(); im.thumbnail((256,256) if k[:2] in('st','ge','ic') else (1024,1024) if k[:2]=='bg' else (640,640))
    im.save(f,quality=86,method=4); made+=1
print(len(K),'keys,',made,'placeholders')
