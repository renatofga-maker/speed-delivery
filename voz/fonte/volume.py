# deixa as gravações de voz/<lang> altas para ouvir no carro de janela aberta: realce nas frequências que furam o vento,
# compressor e limitador. Uso: python volume.py en   (parte sempre da gravação de volume normal; não rode duas vezes)
import sys,glob,subprocess,shutil,numpy as np
ff=shutil.which('ffmpeg') or 'C:/Users/Renat/AppData/Local/Programs/Shotcut/ffmpeg.exe';R=24000
CH='highpass=f=150,equalizer=f=2800:t=q:w=1:g=5,acompressor=threshold=-24dB:ratio=4:attack=4:release=90:makeup=2'
def limit(a,c=.97,w=240):
    n=np.minimum(1,c/np.maximum(np.abs(a),1e-9));m=n.copy()
    for k in range(1,w): m[:-k]=np.minimum(m[:-k],n[k:]);m[k:]=np.minimum(m[k:],n[:-k])
    return np.clip(a*np.convolve(np.pad(m,w//2,mode='edge'),np.ones(w)/w,'same')[w//2:-(w//2)],-c,c)
active=lambda a:np.sqrt(np.mean(a[np.abs(a)>.02]**2))
F=glob.glob(f'voz/{sys.argv[1]}/*.mp3');old=[];new=[]
for f in F:
    a=np.frombuffer(subprocess.run([ff,'-v','error','-i',f,'-af',CH,'-f','f32le','-ac','1','-ar',str(R),'-'],capture_output=True,check=True).stdout,np.float32).astype(np.float64)
    o=np.frombuffer(subprocess.run([ff,'-v','error','-i',f,'-f','f32le','-ac','1','-ar',str(R),'-'],capture_output=True,check=True).stdout,np.float32)
    g=1.0
    for _ in range(4):
        b=limit(a*g*(.36/active(a)));g*=.36/active(b)
    b=limit(a*g*(.36/active(a)));old.append(active(o));new.append(active(b))
    subprocess.run([ff,'-v','error','-y','-f','f32le','-ar',str(R),'-ac','1','-i','-','-b:a','80k',f],input=b.astype(np.float32).tobytes(),check=True)
db=lambda x:20*np.log10(np.median(x))
print(len(F),'arquivos; volume',round(db(old),1),'->',round(db(new),1),'dB')
