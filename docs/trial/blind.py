import json, random, sys, re, os
from collections import Counter
S = sys.argv[1]; repo = sys.argv[2]
runs = [json.loads(l) for l in open(os.path.join(S, 'trial-results', f'{repo}-runs.jsonl'), encoding='utf-8')]
ok = [r for r in runs if r['status'] == 'ok']
keys = json.load(open(os.path.join(S, 'trial-keys', f'questions-{repo}.json'), encoding='utf-8'))
c = Counter((r['q'], r['cond']) for r in ok)
print(repo, 'ok', len(ok), 'cells', len(c), 'min/max per cell', min(c.values()), max(c.values()),
      'short answers', sum(1 for r in ok if len(r['answer']) < 40))
rng = random.Random(20261211)
mapping = {}; out = []
# strip condition tells: repo folder names and page paths
tell = re.compile(r'(fastify|xalgo)-(pages|code)')
for q in keys['questions']:
    rs = [r for r in ok if r['q'] == q['id']]
    rng.shuffle(rs)
    items = []
    for i, r in enumerate(rs):
        lab = f"{q['id']}-{chr(65 + i)}"
        mapping[lab] = {'cond': r['cond'], 'rep': r['rep']}
        a = tell.sub('REPO', r['answer'])
        a = re.sub(r'docs/pages/[\w./-]+', '[design note]', a)
        items.append({'label': lab, 'answer': a})
    out.append({'id': q['id'], 'question': q['question'], 'key_points': q['key_points'],
                'common_wrong_answers': q.get('common_wrong_answers', []), 'evidence': q.get('evidence'),
                'answers': items})
os.makedirs(os.path.join(S, 'grading'), exist_ok=True)
json.dump(out, open(os.path.join(S, 'grading', f'{repo}-blind.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
json.dump(mapping, open(os.path.join(S, 'trial-keys', f'{repo}-mapping.json'), 'w'), indent=1)
