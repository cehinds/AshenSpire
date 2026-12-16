import json
import sys

path = 'tests/fixtures/checker-cases.json'
cases = json.loads(open(sys.argv[1], encoding='utf-8-sig').read())
data = json.loads(open(path, encoding='utf-8').read())
names = {case['name'] for case in cases}
data['checkers'] = [case for case in data['checkers'] if case['name'] not in names] + cases
open(path, 'w', encoding='utf-8', newline='\n').write(json.dumps(data, indent=2, ensure_ascii=False) + '\n')

