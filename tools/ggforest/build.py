"""Writes assets/ggforest.js from tools/ggforest/ggforest.R. Run from the repository's folder after editing the R file."""
import json
code = open('tools/ggforest/ggforest.R', encoding='utf-8').read().rstrip('\n')
out = ["// Generated from tools/ggforest/ggforest.R by tools/ggforest/build.py: do not edit by hand.", "export default ["]
out += ["  " + json.dumps(line, ensure_ascii=False) + "," for line in code.split('\n')]
open('assets/ggforest.js', 'w', encoding='utf-8', newline='\n').write('\n'.join(out + ["].join('\\n');", ""]))
print(len(code), 'characters')
