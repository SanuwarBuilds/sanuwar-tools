"""Server-rendered, editorial web directory. Only reviewed records enter public indexes."""
import json
import math
import re
import secrets
from collections import Counter, defaultdict
from datetime import date, timedelta
from difflib import get_close_matches
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from flask import Blueprint, abort, g, redirect, render_template, request

bp = Blueprint('websites', __name__, url_prefix='/websites')
DATA = Path(__file__).parent / 'data' / 'web_directory'
WEIGHTS = (30, 20, 15, 15, 10, 10)
PAGE_SIZE = 12


def memberships(row):
    yield row['category'], row['subcategories']
    yield from row.get('related_categories', {}).items()


def validate(categories, rows):
    domains, ids, slugs = set(), set(), set()
    counts: dict[tuple[str, str], int] = defaultdict(int)
    pattern = r'[a-z0-9]+(?:-[a-z0-9]+)*'
    for key, cat in categories.items():
        if not all(type(cat.get(flag)) is bool for flag in ('published','enabled')):
            raise ValueError('Invalid category visibility')
        if not all(re.fullmatch(pattern, part) for path in [key, *cat['subcategories']] for part in path.split('/')):
            raise ValueError('Invalid category slug')
        if key == 'restricted' and (cat['enabled'] or cat['published']):
            raise ValueError('Restricted categories must remain private')
    for row in rows:
        url = urlsplit(row['url'])
        host = url.hostname or ''
        if (url.scheme != 'https' or not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,}', host)
                or url.netloc != host or '\\' in row['url'] or any(ord(c) <= 32 for c in row['url'])):
            raise ValueError('Invalid external URL: ' + row['slug'])
        domain = host.removeprefix('www.')
        if domain in domains or row['id'] in ids or row['slug'] in slugs:
            raise ValueError('Duplicate listing: ' + row['slug'])
        domains.add(domain)
        ids.add(row['id'])
        slugs.add(row['slug'])
        if not re.fullmatch(pattern, row['slug']) or not row['subcategories'] or not all(
                sub in categories[row['category']]['subcategories'] for sub in row['subcategories']):
            raise ValueError('Invalid listing category or slug')
        if len(row['scores']) != 6 or not all(type(n) in (float, int) and 0 <= n <= 10 for n in row['scores']):
            raise ValueError('Invalid editorial scores')
        for key in ('name', 'description', 'detail', 'pricing', 'platform', 'registration', 'limitations', 'languages'):
            if not row[key]:
                raise ValueError('Missing ' + key)
        for field in ('tags', 'languages', 'limitations', 'features', 'use_cases', 'advantages'):
            values = row.get(field, [])
            if not isinstance(values, list) or not all(isinstance(v,str) and v.strip() for v in values):
                raise ValueError('Invalid ' + field)
        if row.get('favicon') and not re.fullmatch(r'/assets/web-directory/[a-z0-9-]+\.png', row['favicon']):
            raise ValueError('Favicon must be a local directory asset')
        if row['category'] in row.get('related_categories', {}):
            raise ValueError('Primary category repeated as a secondary category')
        for category, topics in memberships(row):
            if category not in categories or not topics or len(topics) != len(set(topics)):
                raise ValueError('Duplicate or missing category assignment')
            for sub in topics:
                if sub not in categories[category]['subcategories']:
                    raise ValueError('Unknown subcategory')
                if row['published'] and row['enabled']:
                    counts[category, sub] += 1
                    if counts[category, sub] > 40:
                        raise ValueError('Review category capacity before publishing')
        for flag in ('published', 'enabled', 'featured', 'editors_choice', 'hidden_gem', 'ad_eligible'):
            if type(row[flag]) is not bool:
                raise ValueError('Invalid ' + flag)
        for key in ('added', 'updated'):
            date.fromisoformat(row[key])
        if row['published']:
            if row['verified'] != 'verified' or row['safety'] != 'general' or row.get('availability') != 'online':
                raise ValueError('Unreviewed publication')
            date.fromisoformat(row['last_verified'])


@lru_cache(maxsize=1)
def catalog():
    cats, rows = [json.loads((DATA / file).read_text()) for file in ('categories.json', 'sites.json')]
    validate(cats, rows)
    detail_counts = Counter(row['detail'] for row in rows)
    sites, groups, index = {}, defaultdict(list), defaultdict(set)
    for row in rows:
        cat = cats[row['category']]
        if not (row['enabled'] and row['published'] and cat['enabled'] and cat['published']):
            continue
        row['shared_detail'] = detail_counts[row['detail']] > 1
        row['domain'] = urlsplit(row['url']).hostname
        row['score'] = round(sum(a*b for a,b in zip(row['scores'], WEIGHTS))/10, 1)
        row['path'] = '/websites/site/' + row['slug'] + '/'
        sites[row['slug']] = row
        groups[''].append(row)
        labels = []
        for category, topics in memberships(row):
            group = cats[category]
            if not group['enabled'] or not group['published']:
                continue
            groups[category].append(row)
            labels.append(group['name'])
            for sub in topics:
                groups[category + '/' + sub].append(row)
                labels.append(group['subcategories'][sub])
        words = ' '.join([row['name'], row['domain'], row['description'], row['detail'], *row['tags'], *labels])
        for word in re.findall(r'\w+', words.casefold()):
            index[word].add(row['slug'])
    for key, items in groups.items():
        items.sort(key=lambda r: (-r['score'], r['name']))
        for position, row in enumerate(items, 1):
            row.setdefault('_ranks', {})[key] = position
    return cats, sites, dict(groups), index


@lru_cache(maxsize=1)
def editorial():
    return json.loads((DATA / 'editorial.json').read_text())


def public_paths():
    _, sites, groups, _ = catalog()
    return ['/websites/', *('/websites/' + k + '/' for k in groups if k and k in editorial()), *(r['path'] for r in sites.values())]


def matches(query, index):
    found = None
    for term in re.findall(r'\w+', query.lower())[:10]:
        keys = [term] if term in index else [k for k in index if k.startswith(term)][:30]
        if not keys:
            keys = get_close_matches(term, index, n=3, cutoff=.78)
        current = set().union(*(index[k] for k in keys))
        found = current if found is None else found & current
    return found or set()


@bp.get('/random/')
def random_site():
    sites = list(catalog()[1].values())
    if not sites:
        abort(404)
    response = redirect(secrets.choice(sites)['path'])
    response.cache_control.no_store = True
    return response


@bp.get('/')
@bp.get('/<category>/')
@bp.get('/<category>/<path:sub>/')
@bp.get('/site/<slug>/')
def browse(category='', sub='', slug=''):
    cats, sites, groups, terms = catalog()
    site = sites.get(slug)
    if slug and not site:
        abort(404)
    category = site['category'] if site else category
    key = '/'.join(x for x in (category, sub) if x)
    if key and key not in groups:
        abort(404)
    category_name = cats[category]['name'] if category else ''
    subs = {k:v for k,v in cats[category]['subcategories'].items() if category+'/'+k in groups} if category else {}
    name = site['name'] if site else subs.get(sub, category_name or 'Sanuwar Web Directory')
    crumbs = [('Sanuwar Web Directory', '/websites/')]
    if category:
        crumbs.append((category_name, '/websites/'+category+'/'))
    if sub or slug:
        crumbs.append((name, request.path))
    rows = groups.get(key, [])
    available_total = len(rows)
    query = request.args.get('q', '').strip()[:160]
    top_mode = bool(category and not sub and not site and not query and request.args.get('ranking') != 'all')
    all_mode = bool(category and not sub and not site and request.args.get('ranking') == 'all')
    ranked = top_mode
    if top_mode:
        rows = rows[:40]
    scope_rows = rows
    if query:
        hits = matches(query, terms)
        rows = [r for r in rows if r['slug'] in hits]
    recent = (date.today()-timedelta(days=30)).isoformat()
    for field in ('pricing','platform','language','filter','category'):
        value = request.args.get(field)
        if not value:
            continue
        if field == 'filter':
            checks = {'Editors choice':lambda r:r['editors_choice'], 'Open source':lambda r:'open source' in r['tags'],
                      'No registration':lambda r:r['registration']=='Optional for core use', 'Recently added':lambda r:r['added']>=recent,
                      'Featured':lambda r:r['featured'], 'Hidden gems':lambda r:r['hidden_gem'], 'Verified':lambda r:True}
            rows = [r for r in rows if checks.get(value, lambda r:False)(r)]
        elif field == 'category':
            rows = [r for r in rows if value in r['_ranks'] and value in cats]
        elif field == 'language':
            rows = [r for r in rows if value in r['languages']]
        else:
            rows = [r for r in rows if r[field]==value]
    sort = request.args.get('sort')
    if sort in ('name','added','updated'):
        rows = sorted(rows,key=lambda r:r[sort],reverse=sort!='name')
    pages = max(1, math.ceil(len(rows)/PAGE_SIZE))
    page = request.args.get('page',1,type=int)
    if request.args.get('page') is not None and not request.args['page'].isdecimal():
        abort(404)
    if not 1 <= page <= pages:
        abort(404)
    visible = rows[(page-1)*PAGE_SIZE:page*PAGE_SIZE]
    price_counts = Counter(r['pricing'] for r in scope_rows)
    latest = max((r['last_verified'] for r in scope_rows), default='')
    updated_label = date.fromisoformat(latest).strftime('%b %d, %Y') if latest else 'Not yet checked'
    category_stats = sorted(((k, c['name'], len(groups[k])) for k, c in cats.items() if k in groups), key=lambda item: (-item[2], item[1]))
    popular_subs = sorted(((k, label, len(groups.get(category + '/' + k, []))) for k, label in subs.items()), key=lambda item: (-item[2], item[1]))[:6]
    page_numbers = list(range(1, pages + 1)) if pages <= 7 else sorted({1, pages, page, *range(max(2, page - 1), min(pages, page + 1) + 1)})
    description = site['detail'] if site else editorial().get(key, 'Explore verified websites by subject and compare their pricing, platforms and practical uses.')
    metadata = site.get('seo', {}) if site else {}
    g.directory_seo = (metadata.get('title', name + ' | SanuwarTools'), metadata.get('description', description))
    g.directory_index = bool(site or not key or key in editorial())
    g.directory_crumbs = crumbs
    g.directory_items = [] if site else visible
    g.directory_ads = bool(not request.args and (site['ad_eligible'] if site else rows and all(r['ad_eligible'] for r in rows)))
    def page_url(n):
        return '?' + urlencode(dict(request.args, page=n))
    def wd_url(**updates):
        params = request.args.to_dict()
        params.pop('page', None)
        for field, value in updates.items():
            if value is None:
                params.pop(field, None)
            else:
                params[field] = value
        return request.path + ('?' + urlencode(params) if params else '')
    return render_template('web_directory.html',site=site, name=name, description=description, crumbs=crumbs,
        ranks={r['slug']:r['_ranks'][key] for r in visible}, rows=visible, total=len(rows), groups=groups, cats=cats, category=category, subs=subs, sub=sub, query=query,
        platforms=sorted({r["platform"] for r in scope_rows}),
        prices=sorted({r["pricing"] for r in scope_rows}),
        languages=sorted({lang for r in scope_rows for lang in r['languages']}),
        ranked=ranked, all_mode=all_mode, available_total=available_total, scope_total=len(scope_rows),
        price_counts=price_counts, updated_label=updated_label, category_stats=category_stats, popular_subs=popular_subs,
        page_numbers=page_numbers, wd_url=wd_url,
        related=[r for r in groups.get(category,[]) if r!=site][:4], page=page, pages=pages, page_url=page_url)
