"""Grava as frases da navegação em inglês com a voz do tutorial (Cori, Piper, domínio público).
Uso:  python voz/gerar.py frases.json PASTA_DO_PIPER FFMPEG
frases.json = resultado de nvAll('en') no app; PASTA_DO_PIPER tem en_GB-cori-high.onnx (+ .json).
Precisa de piper-tts e numpy."""
import json, os, re, subprocess, sys
import numpy as np
from piper import PiperVoice
frases, modelo, ff = sys.argv[1:4]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'en')
os.makedirs(out, exist_ok=True)
P = PiperVoice.load(os.path.join(modelo, 'en_GB-cori-high.onnx'))
slug = lambda t: re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
for t in json.load(open(frases, encoding='utf-8')):
    c = list(P.synthesize(t))
    r = c[0].sample_rate
    a = np.concatenate([x.audio_float_array for x in c]).astype(np.float32)
    i = np.where(np.abs(a) > .008)[0]
    a = a[max(0, i[0] - int(r * .02)):i[-1] + int(r * .08)]
    a = np.clip(a * (.16 / np.sqrt(np.mean(a[np.abs(a) > .01] ** 2))), -.97, .97)   # alto, para ouvir na rua
    subprocess.run([ff, '-v', 'error', '-y', '-f', 's16le', '-ar', str(r), '-ac', '1', '-i', '-', '-b:a', '48k',
                    os.path.join(out, slug(t) + '.mp3')], input=(a * 32767).astype('<i2').tobytes(), check=True)
