import json
import sys

# Inserts a suite entry (from a JSON file) at the end of the registry `suites` block, text-wise.
path = 'tests/registry.json'
suite_id = sys.argv[1]
entry = json.loads(open(sys.argv[2], encoding='utf-8-sig').read())
text = open(path, encoding='utf-8').read()
anchor = '\n  },\n  "files": {'
start = text.index('"suites": {')
end = text.index(anchor, start)
body = json.dumps({suite_id: entry}, indent=2, ensure_ascii=False)[1:-1].strip('\n')
body = '\n'.join('  ' + line for line in body.split('\n'))
text = text[:end] + ',\n' + body + text[end:]
open(path, 'w', encoding='utf-8', newline='').write(text)
