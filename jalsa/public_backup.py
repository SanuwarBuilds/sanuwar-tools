"""Encrypted public Jalsa report copies. No login, upload or live restore path."""
import argparse
import json
import os
import sqlite3
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests
from cryptography.fernet import Fernet

URL = "https://sanuwartools.online/jalsa-management/report-feed"


def validate(report):
    if report.get("role") != "" or type(report.get("revision")) is not int:
        raise ValueError("Expected an unauthenticated report with a revision")
    rows = report["entries"]
    if not isinstance(rows, list) or not rows:
        raise ValueError("Empty report: retained previous copies")
    seen = set()
    received = spent = 0
    for row in rows:
        key = row["id"]
        if not isinstance(key, str) or not key or key in seen:
            raise ValueError("Invalid or duplicate entry")
        seen.add(key)
        kind = row["kind"]
        if kind in ("Member", "Income"):
            continue
        amount = row["amount"]
        if type(amount) is not int or amount < 0:
            raise ValueError("Invalid amount")
        if kind in ("Membership", "Donation"):
            received += amount
        elif kind == "Expense":
            spent += amount
        else:
            raise ValueError("Unknown record type")
    return len(rows), received, spent, received - spent


def verify(path, key):
    # Reconstruct every public record in a fresh, isolated in-memory database.
    report = json.loads(Fernet(key).decrypt(path.read_bytes()))
    expected = validate(report)
    db = sqlite3.connect(":memory:")
    try:
        db.execute("CREATE TABLE restored(id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
        db.executemany("INSERT INTO restored VALUES (?, ?)",
                       ((r["id"], json.dumps(r)) for r in report["entries"]))
        rows = [json.loads(r[0]) for r in db.execute("SELECT payload FROM restored ORDER BY rowid")]
        if rows != report["entries"] or validate(dict(report, entries=rows)) != expected:
            raise ValueError("Restore mismatch")
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise ValueError("Integrity check failed")
    finally:
        db.close()
    return report


def capture(directory, key):
    cipher = Fernet(key)
    with requests.Session() as client:
        client.trust_env = False
        response = client.get(URL, timeout=(10, 45), allow_redirects=False)
        if response.status_code != 200:
            raise ValueError(f"Report unavailable ({response.status_code})")
        report = response.json()
    validate(report)
    now = datetime.now(timezone.utc)
    name = now.strftime("public-%Y%m%d-%H%M%S-%f") + ".enc"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=directory) as tmp:
        staging = Path(tmp) / "check"
        with staging.open("xb") as out:
            os.fchmod(out.fileno(), 0o600)
            out.write(cipher.encrypt(json.dumps(report).encode()))
            out.flush()
            os.fsync(out.fileno())
        if verify(staging, key) != report:
            raise ValueError("Source mismatch")
        os.link(staging, directory / name)
    return directory / name


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["capture", "verify", "extract"])
    parser.add_argument("path", type=Path)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    key = args.key.read_bytes()
    path = capture(args.path, key) if args.operation == "capture" else args.path
    report = verify(path, key)
    if args.operation == "extract":
        if not args.output:
            parser.error("Specify a new local file with --output")
        with args.output.open("x") as out:
            json.dump(report, out, ensure_ascii=False)
    print(datetime.now(timezone.utc).isoformat(), path.name, "verified",
          len(report["entries"]), "entries, revision", report["revision"], flush=True)
