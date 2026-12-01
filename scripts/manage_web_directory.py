"""Review-only maintenance and validated repository import/export for the web directory."""
import argparse
import csv
import ipaddress
import json
import socket
import subprocess
import sys
import tempfile
import time
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from web_directory import DATA, catalog, validate

def check_link(url):
    host = urlsplit(url).hostname
    try:
        addresses = socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)
        ips = sorted({item[4][0] for item in addresses})
        if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
            return 'Review non-public destination'
        # Pin the validated address. Redirects are reported for editorial review.
        result = subprocess.run(['curl','--disable','--noproxy','*','--silent','--proto','=https',
            '--resolve', f'{host}:443:{ips[0]}','--connect-timeout','4','--max-time','10',
            '--retry','1','--retry-max-time','12','--output','/dev/null','--write-out',
            '%{http_code} %{redirect_url}',url], capture_output=True,text=True,timeout=25)
        return result.stdout.strip() if result.returncode == 0 else 'Review network error'
    except (OSError, subprocess.TimeoutExpired):
        return 'Review timeout or DNS failure'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['validate','report','check','export','import'])
    parser.add_argument('file',nargs='?',type=Path)
    args = parser.parse_args()
    categories = json.loads((DATA/'categories.json').read_text())
    path = DATA/'sites.json'
    rows = json.loads(path.read_text())
    if args.action in ('export','import'):
        if not args.file or args.file.suffix not in ('.csv','.json'):
            parser.error('Specify a CSV or JSON file')
        if args.action == 'import':
            if args.file.suffix == '.csv':
                with args.file.open(newline='') as f:
                    rows = [{k:json.loads(v) for k,v in r.items() if v} for r in csv.DictReader(f)]
            else:
                rows = json.loads(args.file.read_text())
            validate(categories, rows)
            with tempfile.NamedTemporaryFile('w',dir=DATA,delete=False) as f:
                json.dump(rows,f,indent=2,ensure_ascii=False)
                f.write('\n')
            Path(f.name).replace(path)
            return
        validate(categories,rows)
        if args.file.suffix == '.csv':
            with args.file.open('w',newline='') as f:
                writer = csv.DictWriter(f,fieldnames=sorted(set().union(*rows)) if rows else [])
                writer.writeheader()
                writer.writerows({k:json.dumps(v,ensure_ascii=False) for k,v in r.items()} for r in rows)
        else:
            args.file.write_text(json.dumps(rows,indent=2,ensure_ascii=False)+'\n')
        return
    validate(categories,rows)
    _, sites, groups, _ = catalog()
    print(f'{len(categories)} categories, {sum(len(c["subcategories"]) for c in categories.values())} subcategories, {len(sites)} published, {len(rows)-len(sites)} unpublished.')
    if args.action in ('report','check'):
        for row in rows:
            verified = row.get('last_verified')
            status = 'pending' if not verified else 'stale' if (date.today()-date.fromisoformat(verified)).days>90 else 'current'
            if args.action == 'check':
                status += ' | '+check_link(row['url'])
                time.sleep(.3)
            print(f'- {row["name"]} | {status}')
        for slug,category in categories.items():
            if category['enabled']:
                missing = [k for k in category['subcategories'] if slug+'/'+k not in groups]
                print(f'- {category["name"]}: {len(missing)} subcategories awaiting research')
if __name__=='__main__':
    main()
