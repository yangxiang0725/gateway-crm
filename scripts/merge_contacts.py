#!/usr/bin/env python3
"""Merge duplicate contacts: fold each secondary record into its primary.

Usage:
  python3 -I scripts/merge_contacts.py contacts.json PRIMARY:SECONDARY [PRIMARY:SECONDARY ...] > merged.json

Prints the merged primary contacts as JSON (to upsert through /api/contacts {action:'import'}).
Re-pointing meetings, to-dos and opportunities and deleting the secondaries is done separately.
Nothing is dropped: blank fields are filled from the secondary, lists are merged, and the
secondary's original title, company, description and dates are kept under legacy.mergedFrom.
"""
import json
import re
import sys

LISTS = ['offers', 'needs', 'sector', 'marketInterest']
DATES_MIN = ['dateAdded']
DATES_MAX = ['lastContact']
PRIORITY_RANK = {'low': 0, 'medium': 1, 'high': 2}


def blank(v):
    return v is None or v == '' or v == 'Unknown' or v == 'Other' or (isinstance(v, list) and not v)


def as_list(v):
    return v if isinstance(v, list) else ([v] if v else [])


def union(a, b):
    out, seen = [], set()
    for x in as_list(a) + as_list(b):
        k = str(x).lower().strip()
        if k and k not in seen:
            seen.add(k)
            out.append(x)
    return out


def words(s):
    return set(re.findall(r'\w+', (s or '').lower()))


def merge(p, s):
    m = json.loads(json.dumps(p))
    for k, v in s.items():
        if k in ('id', 'legacy') or k in LISTS or k in DATES_MIN or k in DATES_MAX:
            continue
        if blank(m.get(k)) and not blank(v):
            m[k] = v
    for k in LISTS:
        merged = union(p.get(k), s.get(k))
        if merged:
            m[k] = merged
    for k in DATES_MIN:
        vals = [x for x in (p.get(k), s.get(k)) if x]
        if vals:
            m[k] = min(vals)
    for k in DATES_MAX:
        vals = [x for x in (p.get(k), s.get(k)) if x]
        if vals:
            m[k] = max(vals)
    if (s.get('followUpDate') or '') > (p.get('followUpDate') or ''):
        m['followUpDate'] = s['followUpDate']
        m['followUpNote'] = s.get('followUpNote', '')
    if PRIORITY_RANK.get(s.get('priority'), -1) > PRIORITY_RANK.get(p.get('priority'), -1):
        m['priority'] = s['priority']

    # Descriptions: keep both when they say different things, else keep the fuller one.
    dp, ds = p.get('description') or '', s.get('description') or ''
    wp, ws = words(dp), words(ds)
    overlap = len(wp & ws) / max(1, len(wp | ws))
    if dp and ds and overlap < 0.45:
        m['description'] = dp.rstrip() + '\n\n' + ds.strip()
    elif len(ds) > len(dp):
        m['description'] = ds

    legacy = dict(m.get('legacy') or {})
    legacy['mergedFrom'] = (legacy.get('mergedFrom') or []) + [{
        k: s.get(k) for k in ('id', 'name', 'title', 'company', 'description', 'dateAdded', 'source')
    }]
    m['legacy'] = legacy
    return m


def main():
    contacts = {c['id']: c for c in json.load(open(sys.argv[1], encoding='utf-8'))}
    out = []
    for pair in sys.argv[2:]:
        pid, sid = pair.split(':')
        out.append(merge(contacts[pid], contacts[sid]))
    json.dump(out, sys.stdout, ensure_ascii=False)


if __name__ == '__main__':
    main()
