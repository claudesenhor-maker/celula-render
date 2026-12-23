"""Baixa so' os itens usados de dentro dos pacotes CC0 do MakeHuman (leitura parcial do zip).
Uso: python -I baixa_cc0.py DESTINO listar|prefixo..."""
import io,sys,os,zipfile,urllib.request,time
U='asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'
HOSTS=['https://files2.makehumancommunity.org/','https://files.makehumancommunity.org/']
class R(io.RawIOBase):
    def __init__(s,u):
        s.u=u;s.p=0;s.c={}
        s.n=int(urllib.request.urlopen(urllib.request.Request(HOSTS[0]+u,method='HEAD'),timeout=60).headers['Content-Length'])
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):
        s.p=o if w==0 else (s.p+o if w==1 else s.n+o);return s.p
    def _b(s,i,B=1<<20):
        if i not in s.c:
            for t in range(12):
                try:
                    r=urllib.request.Request(HOSTS[t%2]+s.u,headers={'Range':'bytes=%d-%d'%(i*B,min(s.n,(i+1)*B)-1)})
                    with urllib.request.urlopen(r,timeout=90) as f: d=f.read()
                    if len(d)==min(s.n,(i+1)*B)-i*B: s.c={k:v for k,v in list(s.c.items())[-6:]};s.c[i]=d;break
                except Exception as e: print('repete',e,flush=True);time.sleep(4)
            else: raise SystemExit('falhou')
        return s.c[i]
    def readinto(s,b):
        if s.p>=s.n:return 0
        B=1<<20;i=s.p//B;d=s._b(i)[s.p-i*B:][:len(b)];b[:len(d)]=d;s.p+=len(d);return len(d)
z=zipfile.ZipFile(io.BufferedReader(R(U),1<<16))
if sys.argv[2]=='listar':
    for i in z.infolist(): print(i.compress_size,i.filename)
else:
    for i in z.infolist():
        d=os.path.join(sys.argv[1],i.filename)
        if any(i.filename.startswith(p) for p in sys.argv[2:]) and not i.is_dir() and '..' not in i.filename and not i.filename.endswith('.thumb') and not(os.path.exists(d) and os.path.getsize(d)==i.file_size):
            z.extract(i,sys.argv[1]);print(i.filename,i.file_size,flush=True)
