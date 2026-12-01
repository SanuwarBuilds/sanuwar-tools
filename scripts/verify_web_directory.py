"""Probe pending directory profiles and publish only responsive destinations.

The probe pins each request to a validated public address and follows a bounded
number of redirects. A single failed request never deletes a catalogue record.
A failed probe records the observation and leaves the profile unpublished for
editorial review. Publication also respects the 40-profile category cap.
"""
import argparse
import concurrent.futures
import ipaddress
import json
import socket
import subprocess
import sys
import time
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from web_directory import DATA, validate

TODAY = date.today().isoformat()
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) '
      'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')


def load(name):
    return json.loads((DATA / name).read_text())


def probe(url, timeout):
    host = urlsplit(url).hostname
    try:
        addresses = socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)
        ips = sorted({item[4][0] for item in addresses})
        if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
            return 'Review non-public destination', False
        result = subprocess.run(
            ['curl', '--disable', '--noproxy', '*', '--silent', '--location',
             '--max-redirs', '5', '--user-agent', UA, '--proto', '=https',
             '--resolve', f'{host}:443:{ips[0]}', '--connect-timeout', '5',
             '--max-time', str(timeout), '--retry', '1', '--retry-max-time',
             str(timeout + 5), '--output', '/dev/null', '--write-out', '%{http_code}',
             url],
            capture_output=True, text=True, timeout=timeout + 10)
        code = result.stdout.strip()
        if result.returncode != 0 or not code.isdigit():
            return 'Review network error', False
        return int(code), 200 <= int(code) < 400
    except (OSError, subprocess.TimeoutExpired):
        return 'Review timeout or DNS failure', False


def published_counts(rows, categories):
    result = Counter()
    for row in rows:
        if not (row['published'] and row['enabled']):
            continue
        for category, topics in [(row['category'], row['subcategories']), *row.get('related_categories', {}).items()]:
            if category in categories and categories[category]['enabled']:
                for topic in topics:
                    result[category, topic] += 1
    return result


def memberships(row):
    yield row['category'], row['subcategories']
    yield from row.get('related_categories', {}).items()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit', type=int, default=0, help='Probe at most N pending profiles')
    parser.add_argument('--category', default='', help='Restrict to one primary category')
    parser.add_argument('--timeout', type=int, default=15)
    parser.add_argument('--workers', type=int, default=6)
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    categories = load('categories.json')
    rows = load('sites.json')
    verification = load('verification.json')
    latest = {entry[0]: entry for entry in verification}
    counts = published_counts(rows, categories)
    pending = [row for row in rows if row['verified'] != 'verified']
    if args.category:
        pending = [row for row in pending if row['category'] == args.category]
    pending.sort(key=lambda row: (row.get('research_wave', 1),
                                   -sum(a * b for a, b in zip(row['scores'], (30, 20, 15, 15, 10, 10))) / 10,
                                   row['name']))
    if args.limit:
        pending = pending[:args.limit]
    if not pending:
        print('No pending profiles to probe.')
        return
    print(f'Probing {len(pending)} profiles with {args.workers} workers...')
    results = {}

    def work(row):
        code, ok = probe(row['url'], args.timeout)
        time.sleep(0.2)
        return row['slug'], code, ok

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for slug, code, ok in pool.map(work, pending):
            results[slug] = (code, ok)
    verified = held = failed = 0
    for row in pending:
        code, ok = results[row['slug']]
        latest[row['slug']] = [row['slug'], code, row['url'], ok]
        if ok:
            row['verified'] = 'verified'
            row['availability'] = 'online'
            row['last_verified'] = TODAY
            conflicts = [(category, topic) for category, topics in memberships(row)
                         for topic in topics if counts[category, topic] >= 40]
            if conflicts:
                row['published'] = False
                row['updated'] = TODAY
                held += 1
                continue
            row['published'] = True
            row['updated'] = TODAY
            for category, topics in memberships(row):
                for topic in topics:
                    counts[category, topic] += 1
            verified += 1
        else:
            row['verified'] = 'pending'
            row['availability'] = 'unconfirmed'
            failed += 1
    validate(categories, rows)
    ordered = [latest[row['slug']] for row in rows if row['slug'] in latest]
    print(f'Passed {verified}, capacity-held {held}, unanswered {failed}.')
    if args.dry_run:
        print('Dry run: catalog not written.')
        return
    (DATA / 'sites.json').write_text(json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
    (DATA / 'verification.json').write_text(json.dumps(ordered, indent=0, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
