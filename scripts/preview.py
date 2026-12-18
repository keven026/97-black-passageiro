# Junta tudo em um único HTML (dist/preview.html) para pré-visualização.
import re, pathlib, base64
r = pathlib.Path(__file__).resolve().parent.parent
h = (r/'index.html').read_text()
h = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>'+(r/m.group(1)).read_text()+'</style>', h)
h = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>'+(r/m.group(1)).read_text()+'</script>', h)
h = re.sub(r'src="(src/assets/images/[^"]+)"', lambda m: 'src="data:image/'+m.group(1).rsplit('.',1)[1].replace('jpg','jpeg')+';base64,'+base64.b64encode((r/m.group(1)).read_bytes()).decode()+'"', h)
(r/'dist').mkdir(exist_ok=True); (r/'dist/preview.html').write_text(h)
