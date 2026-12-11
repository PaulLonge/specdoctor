import json, sys, os
from collections import defaultdict
S = sys.argv[1]; repo = sys.argv[2]
g = json.load(open(os.path.join(S, 'grading', f'{repo}-grades.json'), encoding='utf-8'))
m = json.load(open(os.path.join(S, 'trial-keys', f'{repo}-mapping.json'), encoding='utf-8'))
runs = [json.loads(l) for l in open(os.path.join(S, 'trial-results', f'{repo}-runs.jsonl'), encoding='utf-8')]
base = [json.loads(l) for l in open(os.path.join(S, 'trial-results', 'baseline.jsonl'), encoding='utf-8')]
B = sum(b['tokens'] for b in base) / len(base)
cost = {(r['q'], r['cond'], r['rep']): r for r in runs if r['status'] == 'ok'}
agg = defaultdict(lambda: defaultdict(list)); perq = defaultdict(lambda: defaultdict(list))
for lab, gr in g.items():
    q = lab.split('-')[0]; c = m[lab]['cond']; r = cost[(q, c, m[lab]['rep'])]
    pts = gr['points']; score = sum(pts) / len(pts)
    a = agg[c]
    a['score'].append(score); a['correct'].append(gr['verdict'] == 'correct'); a['wrongclaims'].append(len(gr['wrong']))
    a['tok'].append(r['tokens'] - B); a['tools'].append(r['tool_uses']); a['sec'].append(r['duration_ms'] / 1000)
    p = perq[q][c]; p.append((score, r['tokens'] - B, r['tool_uses'], r['duration_ms'] / 1000))
mean = lambda x: sum(x) / len(x)
print(f'baseline tokens {B:.0f}')
for c in ('pages', 'code'):
    a = agg[c]
    print(f"{c:5} n={len(a['score'])} keypts={mean(a['score'])*100:.1f}% correct={sum(a['correct'])}/{len(a['correct'])} "
          f"wrongclaims={sum(a['wrongclaims'])} tok-over-base={mean(a['tok'])/1000:.1f}k tools={mean(a['tools']):.1f} sec={mean(a['sec']):.1f}")
for q in sorted(perq, key=lambda s: int(s[1:])):
    row = []
    for c in ('pages', 'code'):
        v = perq[q][c]
        row.append(f"{c} {mean([x[0] for x in v])*100:4.0f}% {mean([x[1] for x in v])/1000:5.1f}k {mean([x[2] for x in v]):4.1f}t {mean([x[3] for x in v]):5.1f}s")
    print(q, ' | '.join(row))
