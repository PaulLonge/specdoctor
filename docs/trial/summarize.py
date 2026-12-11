"""Recompute the trial tables from the files in this folder: python summarize.py"""
import json, os
from collections import defaultdict
D = os.path.dirname(os.path.abspath(__file__))
load = lambda f: json.load(open(os.path.join(D, f), encoding='utf-8'))
lines = lambda f: [json.loads(l) for l in open(os.path.join(D, f), encoding='utf-8') if l.strip()]
mean = lambda x: sum(x) / len(x)
base = mean([b['tokens'] for b in lines('runs-baseline.jsonl')])
print(f'start-up cost (3 null runs): {base:.0f} tokens; subtracted from every run below\n')
for repo in ('fastify', 'xalgo'):
    g, m = load(f'grades-{repo}.json'), load(f'mapping-{repo}.json')
    cost = {(r['q'], r['cond'], r['rep']): r for r in lines(f'runs-{repo}.jsonl') if r['status'] == 'ok'}
    a = defaultdict(lambda: defaultdict(list))
    for lab, gr in g.items():
        c = m[lab]['cond']; r = cost[(lab.split('-')[0], c, m[lab]['rep'])]
        a[c]['keypts'].append(mean(gr['points'])); a[c]['verdict'].append(gr['verdict'])
        a[c]['wrong'].append(len(gr['wrong'])); a[c]['tok'].append(r['tokens'] - base)
        a[c]['tools'].append(r['tool_uses']); a[c]['sec'].append(r['duration_ms'] / 1000)
    print(f'## {repo}')
    print('| | fully correct | partial | wrong | wrong claims | key points | tokens | tool calls | seconds |')
    print('|---|---|---|---|---|---|---|---|---|')
    for c in ('pages', 'code'):
        x = a[c]; v = x['verdict']; n = len(v)
        print(f"| {c} | {v.count('correct')}/{n} | {v.count('partial')} | {v.count('wrong')} | {sum(x['wrong'])} | "
              f"{mean(x['keypts'])*100:.1f}% | {mean(x['tok'])/1000:.1f}k | {mean(x['tools']):.1f} | {mean(x['sec']):.1f} |")
    print()
