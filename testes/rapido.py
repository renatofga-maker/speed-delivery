"""Roda a regressão em partes ao mesmo tempo (bem mais rápido). Uso: python testes/rapido.py [partes]"""
import os, re, subprocess, sys, tempfile, time

AQUI = os.path.dirname(os.path.abspath(__file__))
N = int(sys.argv[1]) if len(sys.argv) > 1 else max(2, min(6, (os.cpu_count() or 4) // 2))


def abrir(k):
    f = tempfile.TemporaryFile()
    p = subprocess.Popen([sys.executable, os.path.join(AQUI, 'regressao.py'), f'--parte={k}/{N}'],
                         stdout=f, stderr=subprocess.STDOUT, env={**os.environ, 'PYTHONUTF8': '1'})
    return p, f


if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
t0 = time.time()
ok = ruim = 0
quebrou = []
falhas = []
for k, (p, f) in enumerate([abrir(k) for k in range(1, N + 1)], 1):
    p.wait()
    f.seek(0)
    txt = f.read().decode('utf-8', 'replace').replace('\r\n', '\n')
    fim = re.search(r'^(\d+) ok, (\d+) falharam', txt, re.M)
    if not fim:
        quebrou.append(f'parte {k}/{N} não terminou:\n{txt[-1500:]}')
        continue
    ok += int(fim[1])
    ruim += int(fim[2])
    for m in re.finditer(r'^FALHOU.*(\n        .*)*', txt, re.M):
        falhas.append(m[0].split()[1])
for q in quebrou:
    print(q)
if falhas:  # com o computador cheio um teste de tempo pode falhar: confere sozinho
    print('conferindo sozinho:', ' '.join(falhas), flush=True)
    r = subprocess.run([sys.executable, os.path.join(AQUI, 'regressao.py'), *falhas],
                       capture_output=True, env={**os.environ, 'PYTHONUTF8': '1'})
    txt = r.stdout.decode('utf-8', 'replace').replace('\r\n', '\n')
    fim = re.search(r'^(\d+) ok, (\d+) falharam', txt, re.M)
    if not fim:
        quebrou.append('conferência não terminou')
        print(txt[-1500:])
    else:
        ok += int(fim[1])
        ruim = int(fim[2])
        for m in re.finditer(r'^FALHOU.*(\n        .*)*', txt, re.M):
            print(m[0])
print(f'\n{ok} ok, {ruim} falharam · {N} partes · {time.time() - t0:.0f} s')
sys.exit(1 if ruim or quebrou else 0)
