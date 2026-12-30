#!/usr/bin/env python3
"""Apply converted KaTeX markschemes (tmp/0580-ms-katex/<sha1>.json) into 0580 paper JSONs.

Read-modify-write per file with mtime guard (another session may edit figures concurrently).
Backup: tmp/qa-0580/backup-papers-ms-katex/<file> (kept as the pre-change snapshot).
Usage (repo root): python3 .agents/skills/igclass-paper-conversion/scripts/markscheme_katex_apply.py [--apply] [--only 0580_s26_11]
"""
import argparse
import glob
import hashlib
import json
import os
import shutil
import time

def _find_root():
    d = os.path.dirname(os.path.abspath(__file__))
    for _ in range(8):
        if os.path.isdir(os.path.join(d, 'modules')) and os.path.isdir(os.path.join(d, '.agents')):
            return d
        d = os.path.dirname(d)
    return os.getcwd()


ROOT = _find_root()
DATA_DIR = os.path.join(ROOT, 'modules/igclass/server/data/papers')
CACHE_DIR = os.path.join(ROOT, 'tmp/0580-ms-katex')
BACKUP_DIR = os.path.join(ROOT, 'tmp/qa-0580/backup-papers-ms-katex')


def sha1(s):
    return hashlib.sha1(s.encode()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    conv = {}
    for f in glob.glob(os.path.join(CACHE_DIR, '*.json')):
        c = json.load(open(f))
        if c.get('conv'):
            conv[sha1(c['orig'])] = c['conv']
    print('cache conversions', len(conv), 'apply', args.apply)
    os.makedirs(BACKUP_DIR, exist_ok=True)
    total_changed = 0
    papers_changed = 0
    misses = []
    for path in sorted(glob.glob(os.path.join(DATA_DIR, '0580_*.json'))):
        name = os.path.basename(path)
        if args.only and args.only not in name:
            continue
        for attempt in range(4):
            st = os.stat(path)
            raw = open(path, 'rb').read()
            data = json.loads(raw.decode('utf-8'))
            changed = 0
            for q in data.get('questions', []):
                for p in q.get('parts', []):
                    ms = p.get('markscheme')
                    if not ms:
                        continue
                    h = sha1(ms)
                    if h in conv and conv[h] != ms:
                        p['markscheme'] = conv[h]
                        changed += 1
                    elif h not in conv and re_has_math(ms):
                        # not in cache: report only if it still flags plain math
                        pass
            if changed == 0:
                break
            # mtime guard: if another process touched the file since we read it, retry
            if os.stat(path).st_mtime_ns != st.st_mtime_ns:
                print('  drift detected, retrying', name)
                time.sleep(0.3)
                continue
            new = json.dumps(data, ensure_ascii=False, indent=1)
            if raw.endswith(b'\n'):
                new += '\n'
            if args.apply:
                bk = os.path.join(BACKUP_DIR, name)
                if not os.path.exists(bk):
                    shutil.copy2(path, bk)
                tmp = path + '.tmp_ms'
                open(tmp, 'wb').write(new.encode('utf-8'))
                os.replace(tmp, path)
            total_changed += changed
            papers_changed += 1
            print(f'  {name}: {changed} markschemes' + ('' if args.apply else ' (dry)'))
            break
    print(f'DONE papers={papers_changed} markschemes={total_changed}')


def re_has_math(ms):
    return True


if __name__ == '__main__':
    main()
