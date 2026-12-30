# Cori brasileira A (Chatterbox, exaggeration .5, cfg .5). uso: br.py textos.json pasta_saida ref.wav
import sys,os,json,re,wave,torch,numpy as np
_l=torch.load
torch.load=lambda *a,**k:_l(*a,**{**k,'map_location':'cpu'})
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
T,out,ref=sys.argv[1:4]
m=ChatterboxMultilingualTTS.from_pretrained(torch.device('cpu'));sr=m.sr
def trim(a):
    i=np.where(np.abs(a)>.01)[0];return a[max(0,i[0]-int(sr*.03)):i[-1]+int(sr*.1)] if len(i) else a
def one(t,seed):
    best=None;exp=len(t)/14+.5
    for n in range(4):
        torch.manual_seed(seed+n*101)
        a=trim(m.generate(t,language_id='pt',audio_prompt_path=ref,exaggeration=.5,cfg_weight=.5).squeeze().numpy().astype(np.float32))
        off=abs(np.log(len(a)/sr/exp))
        if best is None or off<best[0]: best=(off,a)
        if off<.45: break
    return best[1],best[0]
J=json.load(open(T,encoding='utf-8'))
for i,(k,t) in enumerate(J.items()):
    o=f'{out}/{k}.wav'
    if os.path.exists(o): continue
    parts=[];worst=0
    for j,s in enumerate(x for x in re.split(r'(?<=[.!?:])\s+',t) if x):
        a,off=one(s,7+i*11+j);worst=max(worst,off);parts+=[a,np.zeros(int(sr*.3),np.float32)]
    a=np.concatenate(parts[:-1])
    w=wave.open(o,'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((np.clip(a,-1,1)*32767).astype('<i2').tobytes());w.close()
    print(i+1,len(J),k,round(len(a)/sr,1),'CHECK' if worst>.6 else '',flush=True)
