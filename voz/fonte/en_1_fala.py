# passo 1 (ambiente do Piper): fala escocesa de origem (Alba, pronúncia en-gb-scotland). uso: sco1.py textos.json pasta_saida pasta_modelos
import sys,json,wave,numpy as np
from piper import PiperVoice
T,out,dl=sys.argv[1:4]
P=PiperVoice.load(dl+'/en_GB-alba-medium.onnx');P.config.espeak_voice='en-gb-scotland'
unk=set()
for k,t in json.load(open(T,encoding='utf-8')).items():
    unk|={p for s in P.phonemize(t) for p in s if p not in P.config.phoneme_id_map}
    C=list(P.synthesize(t));r=C[0].sample_rate
    a=np.concatenate([np.concatenate([x.audio_float_array,np.zeros(int(r*.25),np.float32)]) for x in C])
    w=wave.open(f'{out}/{k}.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(r);w.writeframes((np.clip(a,-1,1)*32767).astype('<i2').tobytes());w.close()
print('unknown phonemes:',unk)
