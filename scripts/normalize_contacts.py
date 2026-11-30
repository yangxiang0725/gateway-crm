#!/usr/bin/env python3
"""Normalize contact category fields to the options in the CRM's edit form.

Usage:
  python3 -I scripts/normalize_contacts.py contacts.json changed.json   # writes only changed contacts
Prints a report of what changed. Free-text values that had to be mapped are kept
under contact["legacy"][field] so no information is lost.
"""
import json
import re
import sys

CTYPES = ['Manufacturer', 'Distributor', 'Importer', 'Exporter', 'Service Provider', 'Investor',
          'Platform', 'Brand', 'Consultant', 'Media', 'Agency', 'Other']
SECTORS = ['Manufacturing', 'Logistics', 'Legal / Tax', 'Customs', 'E-commerce', 'Industrial Park',
           'Distribution', 'Automotive', 'Electronics', 'Food & Beverage', 'Medical Devices',
           'Energy / Solar', 'Consulting', 'Finance', 'Real Estate', 'Media & Content', 'Technology',
           'Retail', 'Other']
SCALES = ['Unknown', 'Solo / Freelancer', 'Startup (< 20)', 'SME (20-200)', 'Mid-size (200-2000)', 'Large (2000+)']
MARKETS = ['Mexico Entry', 'US / NA Market', 'China Sourcing', 'LATAM Expansion', 'Manufacturing Setup',
           'E-commerce', 'Distribution', 'Logistics', 'USMCA / Compliance', 'Investment / M&A', 'Nearshoring']
INTENTS = ['Sell into market', 'Buy / Source', 'Find partners', 'Invest', 'Provide service',
           'Explore / Research', 'Hire / Talent']
RELATIONSHIPS = ['New contact', 'In conversation', 'Active relationship', 'Strategic partner', 'Closed / Inactive']
NEXT = ['Follow up', 'Send intro', 'Schedule meeting', 'Send proposal', 'Awaiting response',
        'Nurturing', 'No action needed']


def key(s):
    """Compare values ignoring case, spaces and slash spacing: 'Buy/Source' == 'Buy / Source'."""
    return re.sub(r'\s+', '', str(s or '')).lower()


def canon(value, options):
    k = key(value)
    for o in options:
        if key(o) == k:
            return o
    return None


CTYPE_RULES = [
    (r'customs|aduan|brokerage|law firm|legal|b2b services|data center|infrastructure', 'Service Provider'),
    (r'creative|agency', 'Agency'),
    (r'consult|solo practitioner', 'Consultant'),
    (r'accelerator|startup studio|community', 'Platform'),
]
SCALE_RULES = [
    (r'solo|individual|freelanc', 'Solo / Freelancer'),
    (r'startup|early-stage|bootstrapped|small / independent', 'Startup (< 20)'),
    (r'sme|smb|small|11.50', 'SME (20-200)'),
    (r'mid', 'Mid-size (200-2000)'),
    (r'large|enterprise|corporate', 'Large (2000+)'),
]
SECTOR_RULES = [
    (r'legal', 'Legal / Tax'), (r'real estate|proptech|housing|office leasing', 'Real Estate'),
    (r'fintech|financ|payment|insurance|risk', 'Finance'),
    (r'tech|software|\bit\b|cloud|iaas|\bai\b|hpc|high-performance|data center|regtech|telecom|robotic', 'Technology'),
    (r'logistic|supply chain|international trade', 'Logistics'), (r'manufactur', 'Manufacturing'),
    (r'consult|coaching|engineering|project management|industrial services|nearshoring', 'Consulting'),
    (r'retail|fashion', 'Retail'), (r'e-commerce', 'E-commerce'),
    (r'advertis|branding|creative|marketing|media', 'Media & Content'),
]
MARKET_RULES = [
    (r'^mexico$', 'Mexico Entry'),
    (r'latam|latin america|argentina|chile|brazil|colombia|peru|venezuela|central america', 'LATAM Expansion'),
    (r'north america|^usa$', 'US / NA Market'),
]


def by_rules(value, rules, multi=False):
    v = str(value).lower()
    hits = [target for pattern, target in rules if re.search(pattern, v)]
    if multi:
        return list(dict.fromkeys(hits))
    return hits[0] if hits else None


def as_list(v):
    if isinstance(v, list):
        return [x for x in v if str(x).strip()]
    return [v] if v and str(v).strip() else []


def normalize(c):
    c = json.loads(json.dumps(c))
    legacy = dict(c.get('legacy') or {})
    changes = []

    # Company type
    ct = c.get('companyType')
    if ct:
        new = canon(ct, CTYPES) or by_rules(ct, CTYPE_RULES) or 'Other'
        if new != ct:
            if not canon(ct, CTYPES):
                legacy['companyType'] = ct
            c['companyType'] = new
            changes.append('companyType')

    # Scale
    sc = c.get('scale')
    if sc:
        new = canon(sc, SCALES) or by_rules(sc, SCALE_RULES) or 'Unknown'
        if new != sc:
            if not canon(sc, SCALES):
                legacy['scale'] = sc
            c['scale'] = new
            changes.append('scale')

    # Sectors: merge the two fields into `sector` (a list of form options)
    raw = as_list(c.get('sector')) + as_list(c.get('sectors'))
    out, odd = [], []
    for s in raw:
        m = canon(s, SECTORS)
        if m:
            out.append(m)
            continue
        hits = by_rules(s, SECTOR_RULES, multi=True)
        out.extend(hits or ['Other'])
        odd.append(s)
    out = list(dict.fromkeys(out))
    if len(out) > 1 and 'Other' in out:
        out.remove('Other')
    if odd:
        legacy['sector'] = list(dict.fromkeys(as_list(legacy.get('sector')) + odd))
    if out != c.get('sector') or 'sectors' in c:
        c['sector'] = out
        c.pop('sectors', None)
        changes.append('sector')

    # Market interest
    mi = as_list(c.get('marketInterest'))
    if mi:
        out, odd = [], []
        for s in mi:
            m = canon(s, MARKETS) or by_rules(s, MARKET_RULES)
            if m:
                out.append(m)
                if not canon(s, MARKETS):
                    odd.append(s)
            else:
                odd.append(s)
        out = list(dict.fromkeys(out))
        if odd:
            legacy['marketInterest'] = list(dict.fromkeys(as_list(legacy.get('marketInterest')) + odd))
        if out != c.get('marketInterest'):
            c['marketInterest'] = out
            changes.append('marketInterest')

    # Fields that only differ in spacing or case
    for field, options in [('intent', INTENTS), ('relationship', RELATIONSHIPS), ('nextAction', NEXT)]:
        v = c.get(field)
        if v:
            m = canon(v, options)
            if m and m != v:
                c[field] = m
                changes.append(field)

    if legacy != (c.get('legacy') or {}):
        c['legacy'] = legacy
    return c, changes


def main():
    src, dst = sys.argv[1], sys.argv[2]
    contacts = json.load(open(src, encoding='utf-8'))
    changed, counts = [], {}
    for c in contacts:
        new, changes = normalize(c)
        if changes:
            changed.append(new)
            for f in changes:
                counts[f] = counts.get(f, 0) + 1
    json.dump(changed, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f'{len(changed)} of {len(contacts)} contacts change')
    for f, n in sorted(counts.items(), key=lambda x: -x[1]):
        print(f'  {f}: {n}')


if __name__ == '__main__':
    main()
