"""Merge reviewed research batches into the web directory catalog.

Each batch file is a JSON array. A seed adds a new profile. An augment adds
memberships to an existing profile. New profiles enter the catalog unpublished
until scripts/verify_web_directory.py records a successful availability probe.

Editorial scores use the documented six-part rubric from the master brief:
usefulness 30%, quality 20%, reliability 15%, experience 15%, access 10% and
security 10%. Tiers keep the scoring consistent across a research batch.
"""
import argparse
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from web_directory import DATA, validate

BATCH = DATA / 'research'
TODAY = date.today().isoformat()
TIERS = {
    'major': [10, 9, 9, 9, 8, 8],
    'strong': [9, 8, 8, 8, 8, 8],
    'niche': [8, 7, 8, 7, 8, 7],
    'archive': [9, 8, 9, 8, 10, 9],
    'broadcaster': [9, 8, 9, 8, 9, 9],
    'free': [9, 8, 8, 8, 9, 9],
}
REQUIRED = ('name', 'url', 'slug', 'desc', 'detail', 'pricing', 'registration',
            'platform', 'languages', 'region', 'features', 'advantages',
            'limitations', 'tags', 'tier')


def load(path):
    return json.loads(path.read_text())


def domain(url):
    return urlsplit(url).hostname.removeprefix('www.')


def counts(rows, categories):
    result = Counter()
    for row in rows:
        if not (row['published'] and row['enabled']):
            continue
        for category, topics in [(row['category'], row['subcategories']), *row.get('related_categories', {}).items()]:
            if category in categories and categories[category]['enabled']:
                for topic in topics:
                    result[category, topic] += 1
    return result


def add_membership(row, category, topic, categories, published, excluded):
    if category not in categories or topic not in categories[category]['subcategories']:
        raise ValueError(f'Unknown category assignment {category}/{topic}')
    if topic in row['subcategories']:
        return
    if row['published'] and published[category, topic] >= 40:
        excluded.append((row['slug'], category, topic, 'capacity'))
        return
    row['subcategories'].append(topic)


def make_row(seed, categories):
    missing = [field for field in REQUIRED if not seed.get(field)]
    if missing:
        raise ValueError(f"{seed.get('slug', seed.get('url'))}: missing {', '.join(missing)}")
    url = seed['url']
    parsed = urlsplit(url)
    if parsed.scheme != 'https':
        raise ValueError('Seeds need HTTPS URLs: ' + url)
    category = seed.get('category', 'entertainment')
    subs = seed['subs']
    if category not in categories:
        raise ValueError('Unknown category: ' + category)
    unknown = [sub for sub in subs if sub not in categories[category]['subcategories']]
    if unknown:
        raise ValueError(f"Unknown topics for {seed['slug']}: {', '.join(unknown)}")
    description = seed['desc']
    scores = TIERS[seed['tier']]
    return {
        'id': seed['slug'],
        'slug': seed['slug'],
        'name': seed['name'],
        'url': url,
        'category': category,
        'subcategories': list(dict.fromkeys(subs)),
        'tags': seed['tags'],
        'description': description,
        'detail': seed['detail'],
        'limitations': seed['limitations'],
        'pricing': seed['pricing'],
        'registration': seed['registration'],
        'platform': seed['platform'],
        'languages': seed['languages'],
        'region': seed['region'],
        'scores': scores,
        'featured': False,
        'editors_choice': False,
        'hidden_gem': False,
        'verified': 'pending',
        'published': False,
        'enabled': True,
        'safety': 'general',
        'ad_eligible': False,
        'added': TODAY,
        'updated': TODAY,
        'last_verified': '',
        'availability': 'unconfirmed',
        'free_plan': bool(seed['free']),
        'research_sources': [url],
        'seo': {
            'title': seed['name'] + ' | Sanuwar Web Directory',
            'description': description,
        },
        'features': seed['features'],
        'advantages': seed['advantages'],
        'research_wave': seed.get('wave', 1),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate without writing')
    args = parser.parse_args()
    categories = load(DATA / 'categories.json')
    rows = load(DATA / 'sites.json')
    by_domain = {domain(row['url']): row for row in rows}
    by_slug = {row['slug']: row for row in rows}
    published = counts(rows, categories)
    excluded, added, augmented = [], [], []
    files = sorted(BATCH.glob('*.json')) if BATCH.exists() else []
    if not files:
        sys.exit('No research batches found in ' + str(BATCH))
    for path in files:
        batch = load(path)
        for seed in batch:
            if seed.get('augment'):
                row = by_slug.get(seed['augment'])
                if not row:
                    raise ValueError('Unknown augment profile: ' + seed['augment'])
                for topic in seed['add_subs']:
                    add_membership(row, row['category'], topic, categories, published, excluded)
                row['updated'] = TODAY
                augmented.append(row['slug'])
                continue
            slug = seed.get('slug')
            existing = by_domain.get(domain(seed['url'])) if seed.get('url') else None
            if existing:
                for topic in seed.get('subs', []):
                    add_membership(existing, existing['category'], topic, categories, published, excluded)
                existing['updated'] = TODAY
                augmented.append(existing['slug'])
                continue
            if slug in by_slug:
                raise ValueError('Slug already belongs to another domain: ' + slug)
            if domain(seed['url']) in by_domain:
                raise ValueError('Domain already catalogued: ' + seed['url'])
            row = make_row(seed, categories)
            rows.append(row)
            by_domain[domain(row['url'])] = row
            by_slug[row['slug']] = row
            added.append(row['slug'])
    validate(categories, rows)
    if args.check:
        print(f'Check passed: {len(added)} new, {len(augmented)} augmented, {len(excluded)} capacity-held.')
        return
    DATA.joinpath('sites.json').write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
    print(f'Catalog now {len(rows)} records ({len(added)} new, {len(augmented)} augmented).')
    if excluded:
        print(f'{len(excluded)} memberships held back by the 40-entry cap:')
        for slug, category, topic, reason in excluded:
            print(f'- {slug} -> {category}/{topic} ({reason})')


if __name__ == '__main__':
    main()
