"""Synthetic ZIP fixtures only. No network or protected content."""
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
from pathlib import Path
import sys
p=Path(sys.argv[1])
p.mkdir(parents=True,exist_ok=True)
def bundle(name, rows):
    with ZipFile(p/name,'w',compression=ZIP_DEFLATED) as z:
        for k,v in rows:z.writestr(k,v)
bundle('ok.zip',[('index.html','<html></html>'),('assets/app.js','(()=>{})()'),('assets/pic.svg','<svg/>')])
bundle('traversal.zip',[('index.html','ok'),('../outside.js','evil')])
bundle('no-root.zip',[('wrapped/index.html','ok')])
bundle('native.zip',[('index.html','ok'),('payload.so','not real')])
bundle('zip-dupe.zip',[('index.html','ok'),('foo.js','one'),('FOO.js','two')])
bundle('zip-many.zip',[('index.html','ok')]+[(f'asset{i}.js','x') for i in range(512)])
with ZipFile(p/'zip-expanded.zip','w',compression=ZIP_DEFLATED) as z:
    z.writestr('index.html','ok')
    with z.open('asset.json','w') as out:
        block=b'a'*(1024*1024)
        for _ in range(65):out.write(block)
link=ZipInfo('evil.js');link.create_system=3;link.external_attr=(0o120777<<16)
bundle('symlink.zip',[('index.html','ok'),(link,'../other.js')])
v=bytearray((p/'ok.zip').read_bytes());i=v.index(b'index.html');v[i:i+10]=b'other.htmX';(p/'mismatch.zip').write_bytes(v)
(p/'trailing.zip').write_bytes((p/'ok.zip').read_bytes()+b'junk')
bundle('doubleslash.zip',[('index.html','ok'),('assets//item.js','bad')])
bundle('hidden.zip',[('index.html','ok'),('.secret.json','bad')])
bundle('dotdot.zip',[('index.html','ok'),('assets/../item.js','bad')])
