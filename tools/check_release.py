#!/usr/bin/env python3
"""Validate JS syntax, template registry, local asset links and build metadata."""
from pathlib import Path
from html.parser import HTMLParser
import subprocess, re, json, tempfile, sys
ROOT = Path(__file__).resolve().parents[1]
class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False); self.scripts=[]; self.assets=[]; self.buf=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='script':
            if a.get('src'): self.assets.append(a['src'])
            elif a.get('type','').lower() in ('','text/javascript','application/javascript','module'): self.buf=[]
        if tag=='link' and a.get('href') and a.get('rel')=='stylesheet': self.assets.append(a['href'])
    def handle_data(self,data):
        if self.buf is not None:self.buf.append(data)
    def handle_endtag(self,tag):
        if tag=='script' and self.buf is not None:self.scripts.append(''.join(self.buf));self.buf=None
errors=[]
def check_js(path,label):
    r=subprocess.run(['node','--check',str(path)],capture_output=True,text=True)
    if r.returncode:errors.append(f'{label}: {r.stderr}')
js=sorted([*ROOT.glob('functions/**/*.js'),*ROOT.glob('public/**/*.js')]); inline=0
for p in js:check_js(p,p.relative_to(ROOT))
with tempfile.TemporaryDirectory() as tmp:
    for p in sorted(ROOT.glob('public/**/*.html')):
        parser=Page();parser.feed(p.read_text(encoding='utf-8'))
        for i,source in enumerate(parser.scripts):
            inline+=1; q=Path(tmp)/'inline.js';q.write_text(source,encoding='utf-8');check_js(q,f'{p.relative_to(ROOT)} inline {i+1}')
        for url in parser.assets:
            if url.startswith('/') and not url.startswith('//') and not (ROOT/'public'/url.split('?')[0].lstrip('/')).is_file():errors.append(f'{p.relative_to(ROOT)} missing asset {url}')
cloud=(ROOT/'public/js/cloud-api.js').read_text();index=(ROOT/'public/index.html').read_text()
registry={a or b:c for a,b,c in re.findall(r'(?:"(Page_[^"]+)"|(Page_\w+))\s*:\s*"([^"\n]+\.html)"',cloud)}
for key,value in registry.items():
    if not (ROOT/'public/pages'/value).is_file():errors.append(f'{key}: missing page {value}')
nav=index[index.index('const NAVIGATION ='):]
for key in set(re.findall(r'(?:file|"file"):\s*"(Page_[^"]+)"',nav)):
    if key not in registry:errors.append(f'Navigation references unknown {key}')
if len(set(registry.values()))!=31:errors.append('Expected 31 distinct internal pages')
version=json.loads((ROOT/'package.json').read_text())['version'].split('.')[1]
if f'MDT v{version}' not in index or f'/pages/${{filename}}?v={version}' not in cloud:errors.append('Version mismatch')
print(f'Checked {len(js)} external JS files, {inline} inline scripts, {len(set(registry.values()))} templates, local script/style assets.')
if errors:
    print('\n'.join(errors),file=sys.stderr);sys.exit(1)
print('PASS release checks')
