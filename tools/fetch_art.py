"""Download finished ElevenLabs renders seen in this session's transcript, by canvas label.
Reads the image links the connector returned, saves originals to assets/source/<label>.png."""
import json,re,sys,subprocess,concurrent.futures as cf
from pathlib import Path
R=Path(__file__).resolve().parent.parent; O=R/'assets/source'
T=Path(sys.argv[1]).read_text()
label=dict(re.findall(r'"id\\*":\\*"([A-Za-z0-9]{20})\\*",\\*"label\\*":\\*"([\w -]+?)\\*"',T))
gen={}
for g,n,u in re.findall(r'\\*"generation_id\\*":\\*"([A-Za-z0-9]{20})\\*",\\*"node_id\\*":\\*"([A-Za-z0-9]{20})\\*",\\*"status\\*":\\*"completed\\*".{0,200}?\\*"full_res_url\\*":\\*"(https://elevenlabsusercontent\.com/[^"\\]+)',T):
    gen[n]=(g,u.replace('\\u0026','&'))
jobs=[(label.get(n,n),g,u) for n,(g,u) in gen.items()]
man=O/'manifest.json'; M=json.loads(man.read_text()) if man.exists() else {}
def get(j):
    l,g,u=j; l=l.replace(' ','_')
    if M.get(l)==g and (O/f'{l}.png').exists(): return None
    r=subprocess.run(['curl','-sS','--fail','--max-time','40','-o',str(O/f'{l}.png'),u],capture_output=True,text=True)
    return l,g,r.returncode,r.stderr.strip()
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(get,jobs):
        if r:
            l,g,c,e=r; print('ok ' if c==0 else 'FAIL',l,e)
            if c==0: M[l]=g
man.write_text(json.dumps(M,indent=1,sort_keys=True))
