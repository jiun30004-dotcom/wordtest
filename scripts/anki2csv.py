#!/usr/bin/env python3
"""Anki 컬렉션 → 앱 CSV. 폴더별로 파일 하나씩 만든다 (세트명은 DAYxx).
사용: python3 scripts/anki2csv.py <collection.anki2> <출력 폴더>
Anki 는 복사본으로 읽으므로 원본은 건드리지 않는다."""
import sqlite3, sys, re, csv, html, shutil, tempfile, os
src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(outdir, exist_ok=True)
tmp = os.path.join(tempfile.mkdtemp(), 'c.db'); shutil.copy(src, tmp)
db = sqlite3.connect(tmp)
def clean(s):
    s = re.sub(r'\[sound:[^\]]*\]', '', s); s = re.sub(r'<br\s*/?>', ' ', s); s = re.sub(r'<[^>]+>', '', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()
rows = sorted(db.execute("select d.name, n.flds, n.id from cards c join notes n on n.id=c.nid join decks d on d.id=c.did").fetchall(),
              key=lambda r: (r[0], r[2]))
def write(name, data):
    path = os.path.join(outdir, name)
    with open(path, 'w', newline='', encoding='utf-8-sig') as fh:
        w = csv.writer(fh); w.writerow(['foreign', 'korean', 'unit', 'example', 'example_ko']); w.writerows(data)
    print(name, len(data), 'words,', len({r[2] for r in data}), 'sets')
out = {'800점': [], '900점': [], '예문': []}
seen = set()
for dname, flds, _ in rows:
    parts = dname.replace('\x1f', '::').split('::'); f = flds.split('\x1f')
    if parts[:2] == ['English', 'TOEIC Voca'] and len(parts) == 4 and parts[2] in out:
        word, ko = clean(f[0]), clean(f[1])
        if word and ko and (word, dname) not in seen:
            seen.add((word, dname)); out[parts[2]].append([word, ko, parts[3], '', ''])
    elif parts[:2] == ['English', 'TOEIC Voca+Sentence'] and len(parts) == 3:
        m = re.search(r'<b>(.*?)</b>', f[0]); word = clean(m.group(1)) if m else ''
        if word and clean(f[1]):
            out['예문'].append([word, clean(f[1]), parts[2], clean(f[0]), clean(f[2]) if len(f) > 2 else ''])
# 예문 포함 덱과 완전히 같은 단어는 800점·900점 쪽에서 뺀다
dup = {r[0].lower() for r in out['예문']}
for k in ('800점', '900점'):
    removed = [r[0] for r in out[k] if r[0].lower() in dup]
    out[k] = [r for r in out[k] if r[0].lower() not in dup]
    print(k, '중복 제거:', removed)
write('TOEIC_800점.csv', out['800점']); write('TOEIC_900점.csv', out['900점']); write('TOEIC_예문포함.csv', out['예문'])
