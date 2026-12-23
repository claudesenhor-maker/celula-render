"""Baixa itens CC0 do Poly Haven. Uso: python -I polyhaven.py DESTINO tipo:nome:res ... (tipo = model|tex|hdri)"""
import json,sys,os,urllib.request as u,time
H={'User-Agent':'generic-client'}
def get(x):
    for t in range(6):
        try: return u.urlopen(u.Request(x,headers=H),timeout=120).read()
        except Exception as e: print('repete',e); time.sleep(3)
    raise SystemExit('falhou '+x)
def baixa(url,d):
    if os.path.exists(d) and os.path.getsize(d): return
    os.makedirs(os.path.dirname(d),exist_ok=True); b=get(url); open(d,'wb').write(b); print(d,len(b),flush=True)
D=sys.argv[1]
for it in sys.argv[2:]:
    tipo,nome,res=it.split(':'); f=json.loads(get('https://api.polyhaven.com/files/'+nome)); base=os.path.join(D,nome)
    if tipo=='hdri': baixa(f['hdri'][res]['hdr']['url'],os.path.join(D,f'{nome}_{res}.hdr'))
    elif tipo=='model':
        b=f['blend'][res]['blend']; baixa(b['url'],os.path.join(base,nome+'.blend'))
        for k,v in b['include'].items():
            assert '..' not in k; baixa(v['url'],os.path.join(base,k))
    else:
        for ch,al in (('Diffuse','diff'),('nor_gl','nor'),('Rough','rough'),('Displacement','disp'),('AO','ao')):
            if ch in f:
                x=f[ch][res]; e='jpg' if 'jpg' in x else 'png'; baixa(x[e]['url'],os.path.join(base,f'{al}.{e}'))
