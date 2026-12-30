# passo 2 (ambiente do Chatterbox): troca o timbre para o da Cori, mantendo o sotaque. uso: sco2.py pasta_origem pasta_saida ref.wav
import sys,os,glob,wave,torch,numpy as np
_l=torch.load
torch.load=lambda *a,**k:_l(*a,**{**k,'map_location':'cpu'})
from chatterbox.vc import ChatterboxVC
src,out,ref=sys.argv[1:4]
m=ChatterboxVC.from_pretrained(torch.device('cpu'));m.set_target_voice(ref)
F=sorted(glob.glob(src+'/*.wav'))
for i,f in enumerate(F):
    o=out+'/'+os.path.basename(f)
    if os.path.exists(o): continue
    a=m.generate(f).squeeze().numpy().astype(np.float32)
    w=wave.open(o,'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(m.sr);w.writeframes((np.clip(a,-1,1)*32767).astype('<i2').tobytes());w.close()
    if i%20==0: print(i,len(F),flush=True)
print('done',len(F))
