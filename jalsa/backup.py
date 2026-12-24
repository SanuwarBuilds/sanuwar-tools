"""Offline operator backups. Never expose the dump or its key through HTTP."""

import argparse
import os
import re
import sqlite3
import subprocess
import time
import uuid
from pathlib import Path
from tempfile import TemporaryDirectory

from cryptography.fernet import Fernet
from sqlalchemy.engine import make_url


def pg_environment(url):
    parsed = make_url(url)
    if parsed.get_backend_name() not in ("postgres", "postgresql"):
        raise ValueError("Expected PostgreSQL")
    host = parsed.host or parsed.query.get("host")
    if not isinstance(host, str) or not host or not parsed.username or not parsed.database:
        raise ValueError("Explicit PostgreSQL host, user and database required")
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    for key, value in {
        "PGDATABASE": parsed.database,
        "PGUSER": parsed.username,
        "PGPASSWORD": parsed.password,
        "PGHOST": host,
        "PGPORT": parsed.port,
        "PGSSLMODE": parsed.query.get("sslmode", "require"),
    }.items():
        if value is not None:
            env[key] = str(value)
    return env


def snapshot(url):
    if url.startswith("sqlite:///"):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "copy"
            source_path = Path(make_url(url).database).resolve(strict=True)
            source = sqlite3.connect(source_path.as_uri() + "?mode=ro", uri=True)
            dest = sqlite3.connect(path)
            try:
                source.backup(dest)
                if dest.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("Database integrity check failed")
                if dest.execute("PRAGMA foreign_key_check").fetchone():
                    raise ValueError("Broken foreign key")
                dest.execute("SELECT id FROM jalsa_events LIMIT 1")
            finally:
                source.close()
                dest.close()
            return b"S" + path.read_bytes()
    return b"P" + subprocess.check_output(
        ["pg_dump", "--no-password", "--no-owner", "--no-acl", "--format=custom"],
        env=dict(pg_environment(url), PGOPTIONS="-c default_transaction_read_only=on"),
    )


def publish(path, payload, verify=None):
    # A partial file must never become a recovery point or replace an older copy.
    with TemporaryDirectory(dir=path.parent) as tmp:
        stage = Path(tmp) / "staging"
        with stage.open("xb") as f:
            os.fchmod(f.fileno(), 0o600)
            f.write(payload)
            f.flush()
            os.fsync(f.fileno())
        if verify:
            verify(stage)
        os.link(stage, path)


def backup(url, directory, key):
    cipher = Fernet(key)
    raw = snapshot(url)
    name = time.strftime("jalsa-%Y%m%d-%H%M%S-", time.gmtime()) + uuid.uuid4().hex + ".enc"
    path = directory / name

    def verify(stage):
        if cipher.decrypt(stage.read_bytes()) != raw:
            raise ValueError("Backup verification failed")

    publish(path, cipher.encrypt(raw), verify)
    return path


def restore(path, target, key):
    raw = Fernet(key).decrypt(path.read_bytes())
    if raw[:1] == b"S" and target.startswith("sqlite:///"):
        publish(Path(make_url(target).database), raw[1:])
    elif raw[:1] == b"P":
        env = pg_environment(target)
        if not re.fullmatch(r"jalsa_restore_[a-z0-9_]+", env["PGDATABASE"]):
            raise ValueError("Use a separate database named jalsa_restore_<suffix>")
        source = os.getenv("JALSA_DATABASE_URL")
        if source and make_url(source).database == env["PGDATABASE"]:
            raise ValueError("Cannot restore to the source database")
        check = """
            SELECT current_database(), EXISTS (
                SELECT 1 FROM pg_namespace WHERE nspname NOT IN
                  ('public', 'information_schema') AND nspname NOT LIKE 'pg_%'
                UNION ALL
                SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace
                UNION ALL
                SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                UNION ALL
                SELECT 1 FROM pg_type WHERE typnamespace = 'public'::regnamespace
            )
        """
        result = subprocess.check_output(
            ["psql", "-XAtw", "-v", "ON_ERROR_STOP=1", "-c", check],
            env=dict(env, PGOPTIONS="-c default_transaction_read_only=on"),
        ).decode().strip()
        if result != env["PGDATABASE"] + "|f":
            raise ValueError("Restore only into a fresh empty database")
        subprocess.run(
            [
                "pg_restore",
                "--exit-on-error",
                "--no-password",
                "--no-acl",
                "--single-transaction",
                "--no-owner",
                "--dbname",
                env["PGDATABASE"],
            ],
            input=raw[1:],
            env=env,
            check=True,
        )
    else:
        raise ValueError("Database type mismatch")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["backup", "restore"])
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    key = os.environ["JALSA_BACKUP_KEY"]
    if args.operation == "backup":
        print(backup(os.environ["JALSA_DATABASE_URL"], args.path, key))
    else:
        restore(args.path, os.environ["JALSA_RESTORE_URL"], key)
