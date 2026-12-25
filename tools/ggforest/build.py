"""Writes assets/ggforest.js from the R files in tools/ggforest. Run from the repository's folder after editing them."""
import json
out = ["// Generated from tools/ggforest/*.R by tools/ggforest/build.py: do not edit by hand."]
for name, start in (('ggforest', 'export default ['), ('onpage', 'export const ON_PAGE = ['), ('names', 'export const NAMES_APART = ['), ('network', 'export const NETWORK = [')):
    code = open(f'tools/ggforest/{name}.R', encoding='utf-8').read().rstrip('\n')
    out += [start] + ["  " + json.dumps(line, ensure_ascii=False) + "," for line in code.split('\n')] + ["].join('\\n');", ""]
    print(name, len(code), 'characters')
open('assets/ggforest.js', 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
