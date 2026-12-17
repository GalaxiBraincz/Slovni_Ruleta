#!/usr/bin/env python3
"""Build site/data/words.txt (front-coded) and site/data/hints.json
from the open-source FrequencyWords Czech list (hermitdave/FrequencyWords, CC-BY-SA)."""
import json, re, sys, urllib.request, collections

SRC = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/cs/cs_full.txt'
MIN_FREQ = 5
WORD = re.compile(r'^[a-záčďéěíňóřšťúůýž]{2,}$')
LETTERS = 'a b c č d e f g h i j k l m n o p r ř s š t u v z ž'.split()

path = sys.argv[1] if len(sys.argv) > 1 else None
raw = open(path, encoding='utf8').read() if path else urllib.request.urlopen(SRC).read().decode('utf8')

ranked = []  # most frequent first
for line in raw.splitlines():
    parts = line.split()
    if len(parts) == 2 and WORD.match(parts[0]) and int(parts[1]) >= MIN_FREQ:
        ranked.append(parts[0])

words = sorted(set(ranked))
out, prev = [], ''
for w in words:
    n = 0
    while n < min(len(prev), len(w), 35) and prev[n] == w[n]:
        n += 1
    out.append(chr(48 + n) + w[n:])
    prev = w
open('site/data/words.txt', 'w', encoding='utf8').write('\n'.join(out))

hints = collections.defaultdict(list)
for w in ranked:
    if 4 <= len(w) <= 9 and w[0] in LETTERS and len(hints[w[0]]) < 150:
        hints[w[0]].append(w)
json.dump(hints, open('site/data/hints.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(words), 'words;', {k: len(v) for k, v in hints.items()})
