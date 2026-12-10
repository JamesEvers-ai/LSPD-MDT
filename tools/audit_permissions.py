"""Static source audit; run from project root. Does not read or change database data."""
from pathlib import Path
import re,json
pat=re.compile(r'''["']([a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]+){1,4})["']''')
verbs={'view','manage','edit','create','delete','approve','archive','test','terminate','reset','assign','deactivate','read','write'}
known=set(pat.findall('\n'.join(x.read_text() for x in Path('supabase').glob('*.sql')))); evidence={}
files=[*Path('functions').rglob('*.js'),*Path('public').rglob('*.js'),*Path('public').rglob('*.html')]
for f in sorted(files):
 if f.name=='permission-usage.js':continue
 for k in set(pat.findall(f.read_text(errors='ignore'))):
  if k in known or k.split('.')[-1] in verbs:evidence.setdefault(k,[]).append(str(f))
Path('functions/_lib/permission-usage.js').write_text('// Generated from static runtime references; absence is not proof of non-use.\nexport const usedPermissionKeys=new Set('+json.dumps(sorted(evidence),indent=2)+');\n')
Path('PERMISSION_AUDIT_V80.md').write_text('# Statische Berechtigungsprüfung v80\n\nKeine Berechtigungen gelöscht. Statische Treffer können auch in alten externen Seitenskripten stehen; dynamische Schlüssel sind gesondert zu prüfen. Die vorhandenen DB-Berechtigungen werden in der Systemverwaltung gegen diese Liste geprüft. Ein fehlender Treffer ist keine Löschfreigabe.\n\n| Schlüssel | Referenzen (Auszug) |\n|---|---|\n'+'\n'.join('| `'+k+'` | '+', '.join('`'+f+'`' for f in fs[:4])+' |' for k,fs in sorted(evidence.items()))+'\n\n## In SQL bekannte Schlüssel ohne statischen Treffer\n'+'\n'.join('- `'+k+'`' for k in sorted(known-set(evidence)) if k.split('.')[-1] in verbs)+'\n')
print(len(evidence),'permission keys with static references')
