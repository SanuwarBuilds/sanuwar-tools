"""Generate the reproducible Top 40 coverage audit for the requested master registry."""
import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from web_directory import DATA, memberships

OUT = DATA.parents[1] / 'docs' / 'web-directory'
TARGET = 40
REVIEW_FIELDS = ('favicon', 'features', 'advantages', 'limitations', 'pricing', 'registration',
                 'platform', 'languages', 'region', 'research_sources', 'last_verified', 'seo')


def read(name):
    return json.loads((DATA / name).read_text())


def domain(row):
    return urlsplit(row['url']).hostname.removeprefix('www.')


def audit():
    registry = read('master_registry.json')
    rows = read('sites.json')
    # Audit the source before strict publication validation so duplicates are reportable.
    categories = read('categories.json')
    public = {}
    groups = defaultdict(list)
    latest = {slug: status for slug, status, _, _ in read('verification.json')}
    assignments = defaultdict(list)
    for row in rows:
        primary = categories[row['category']]
        visible = (row['enabled'] is True and row['published'] is True
                   and primary['enabled'] is True and primary['published'] is True
                   and row['verified'] == 'verified' and row.get('availability') == 'online'
                   and row.get('safety') == 'general')
        if visible:
            public[row['slug']] = row
        for category, topics in memberships(row):
            paths = [category] + [category + '/' + topic for topic in topics]
            for path in paths:
                assignments[path].append(row)
                if visible and categories[category]['enabled'] and categories[category]['published']:
                    groups[path].append(row)

    def measure(key, name, blocked):
        assigned = assignments[key]
        unique = {domain(r) for r in assigned}
        verified = {domain(r) for r in assigned if r['verified'] == 'verified'}
        live = {domain(r) for r in groups.get(key, []) if r['slug'] in public}
        broken = [r for r in assigned if latest.get(r['slug']) in (404, 410)]
        valid = min(TARGET, len(live - {domain(r) for r in broken}))
        status = ('BLOCKED' if blocked else 'COMPLETE' if valid == TARGET else
                  'INCOMPLETE' if valid else 'EMPTY')
        return dict(key=key, name=name, required=TARGET, actual=len(assigned), unique=len(unique),
                    verified=len(verified), published=len(live), missing=TARGET-valid,
                    duplicates=len(assigned)-len(unique),
                    broken_links=[r['url'] for r in broken],
                    completion_percent=100*valid/TARGET, status=status, exception=blocked)

    main, topics = [], []
    for category, specification in registry.items():
        cat = categories[category]
        blocked = '' if cat['enabled'] and cat['published'] else 'Held from publication by category policy.'
        main.append(measure(category, specification['name'], blocked))
        for sub, label in specification['topics'].items():
            if sub not in cat['subcategories']:
                raise ValueError(f'Missing configured topic: {category}/{sub}')
            reason = blocked
            if (category, sub) == ('discovery', 'dark-web-education'):
                reason = 'Research educational material under the private restricted-topic review policy.'
            topics.append(measure(category+'/'+sub, label, reason))
    eligible = [t for t in topics if t['status'] != 'BLOCKED']
    required = TARGET * len(eligible)
    missing = sum(t['missing'] for t in eligible)
    registry_paths = {t['key'] for t in topics}
    legacy = sorted(k+'/'+s for k,c in categories.items() for s in c['subcategories'] if k+'/'+s not in registry_paths)
    pending = [t for t in eligible if t['missing']]
    reviews = read('candidate_reviews.json')
    queue = dict(next_batch=[t['key'] for t in pending[:5]],
                 topics=[dict(path=t['key'],missing=t['missing'],status=t['status']) for t in pending],
                 blocked=[dict(path=t['key'],reason=t['exception']) for t in topics if t['status']=='BLOCKED'],
                 candidates_awaiting_review=reviews,
                 unpublished_catalog_records=[r['slug'] for r in rows if r['slug'] not in public])
    summary = dict(requested_main_categories=len(main), configured_main_categories=len(categories),
                   requested_subcategories=len(topics), configured_subcategories=sum(len(c['subcategories']) for c in categories.values()),
                   eligible_subcategories=len(eligible),required_placements=required,
                   published_eligible_placements=required-missing,missing_placements=missing,
                   completion_percent=round(100*(required-missing)/required,3),
                   catalog_records=len(rows),unique_catalog_websites=len({domain(r) for r in rows}),
                   verified_catalog_websites=sum(r['verified']=='verified' for r in rows),published_websites=len(public),
                   main_ranking_status_counts=dict(Counter(t['status'] for t in main)),
                   subcategory_status_counts=dict(Counter(t['status'] for t in topics)),
                   last_verified=max(r['last_verified'] for r in public.values()),next_research_batch=queue['next_batch'])
    gaps = {r['slug']:[f for f in REVIEW_FIELDS if not r.get(f)] for r in public.values()}
    report = dict(summary=summary, main_rankings=main,subcategories=topics,
                  legacy_paths_outside_requested_target=legacy,
                  missing_profile_fields={slug:fields for slug,fields in gaps.items() if fields})
    return report, queue


def outputs():
    report, queue = audit()
    summary = report['summary']
    dashboard = [
        ('Requested main categories', 'requested_main_categories'), ('Requested subcategories', 'requested_subcategories'),
        ('Eligible subcategories', 'eligible_subcategories'), ('Required placements', 'required_placements'),
        ('Published eligible placements', 'published_eligible_placements'), ('Missing placements', 'missing_placements'),
        ('Unique catalog websites', 'unique_catalog_websites'), ('Verified websites', 'verified_catalog_websites'),
        ('Published websites', 'published_websites')]
    md = ['# Directory completion dashboard', '',
          f"Verified placements: {summary['published_eligible_placements']:,} / {summary['required_placements']:,} ({summary['completion_percent']}%).",
          f"Published websites: {summary['published_websites']}. Last verification: {summary['last_verified']}.", '',
          'The denominator counts eligible subcategory placements. Main rankings reuse the same websites. A complete ranking has 40 reviewed entries. Empty and incomplete topics remain queued for research. A shortage has not been established merely because fewer than 40 sites have been found.',
          '', '''| Measure | Count |''', '|---|---:|',
          *[f'| {label} | {summary[field]:,} |' for label, field in dashboard], '',
          *[f"{group}: " + ', '.join(f'{key.lower()} {counts.get(key,0)}' for key in ('COMPLETE','INCOMPLETE','EMPTY','BLOCKED')) + '.'
            for group,counts in [('Main rankings',summary['main_ranking_status_counts']),('Subcategories',summary['subcategory_status_counts'])]],
          '', '## Main rankings and subcategories', '',
          '| Category / topic | Required | Assigned | Unique | Verified | Published | Missing | Duplicate | Broken¹ | Coverage | Status | Exception |',
          '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|']
    for r in report['main_rankings'] + report['subcategories']:
        md.append('| ' + ' | '.join(map(str,[r['key'],r['required'],r['actual'],r['unique'],r['verified'],r['published'],r['missing'],r['duplicates'],len(r['broken_links']),f"{r['completion_percent']:g}%",r['status'],r['exception']]))+' |')
    md += ['', '¹ Latest stored check for an assigned URL returned HTTP 404 or 410. Other network errors are recorded for review. A missing observation is not proof of availability.',
           '', '## Next research batch', '', *['- '+p for p in queue['next_batch']]]
    return {'DIRECTORY_COMPLETION_REPORT.json':json.dumps(report,indent=2,ensure_ascii=False)+'\n',
            'WEBSITE_RESEARCH_QUEUE.json':json.dumps(queue,indent=2,ensure_ascii=False)+'\n',
            'DIRECTORY_COMPLETION_REPORT.md':'\n'.join(md)+'\n'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true',help='Fail if the committed reports differ from the catalog')
    check = parser.parse_args().check
    for filename, content in outputs().items():
        destination = OUT / filename
        if check:
            if not destination.exists() or destination.read_text() != content:
                sys.exit('Regenerate stale directory report: '+filename)
        else:
            destination.write_text(content)

