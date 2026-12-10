#!/usr/bin/env python3
"""Run compatible regression groups sequentially; no secrets or external DB needed."""
from pathlib import Path
import subprocess, sys, os, argparse
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--browser',action='store_true');args=parser.parse_args()
# v64-api.py assumes the old, pre-v71 organization names; preserved as historical evidence,
# but superseded for current hierarchy by v72 and v77. It fails on unmodified v79 as well.
api=['dispatch-sync-v57-api','personnel-finance-api','dashboard-records-api','v55-api','v65-api','v67-api','v72-api','v74-api','v75-catalog-api','v75-armory-regression','v77-hierarchy-api','v79-academy-api']
tasks=[['node','tests/v80-core.mjs'],['node','tests/v80-client-cache.mjs'],['node','tests/v81-personnel-api.mjs'],['node','tests/v82-academy-ai.mjs'],['node','tests/v83-command-api.mjs'],['node','tests/v84-workspace-api.mjs']]+[[sys.executable,'tests/'+n+'.py'] for n in api]
if args.browser: tasks += [[sys.executable,'tests/v80-system-browser.py'],[sys.executable,'tests/v79-academy-browser-local.py'],[sys.executable,'tests/v81-personnel-browser.py'],[sys.executable,'tests/v81-personnel-full-browser.py'],[sys.executable,'tests/v82-browser.py'],[sys.executable,'tests/v82-full-browser.py'],[sys.executable,'tests/v83-full-browser.py'],[sys.executable,'tests/v84-workspace-browser.py']]
fail=[]
for cmd in tasks:
    print('\n=== '+cmd[-1]+' ===',flush=True)
    try:
        code=subprocess.run(cmd,cwd=ROOT,timeout=90,env={**os.environ,'PYTHONUNBUFFERED':'1'}).returncode
    except subprocess.TimeoutExpired:code=124
    if code:fail.append((cmd[-1],code))
print(f'\n{len(tasks)-len(fail)}/{len(tasks)} test groups passed')
for name,code in fail:print(f'FAIL {name}: {code}')
sys.exit(1 if fail else 0)
