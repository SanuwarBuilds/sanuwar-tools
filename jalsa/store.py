"""Server-only storage. One serialization point for writes and PIN rotation."""

import os
import time
import uuid
from contextlib import contextmanager
from functools import lru_cache

import sqlalchemy as sa
from sqlalchemy.pool import NullPool
from werkzeug.security import generate_password_hash

meta = sa.MetaData()
S, I, J = sa.String, sa.BigInteger, sa.JSON
C = sa.Column


def table(name, *columns):
    return sa.Table("jalsa_" + name, meta, *columns)


def key():
    return C("id", S, primary_key=True)


def event():
    return C("event", S, sa.ForeignKey("jalsa_events.id"), nullable=False, index=True)


security = table("security", key(), C("digest", S, nullable=False), C("revision", I))
events = table("events", key(), C("data", J), C("revision", I), C("last", J))
users = table(
    "users",
    event(),
    C("email", S, nullable=False),
    C("uid", S),
    C("role", S),
    C("sync", sa.Boolean),
    C("member", S),
    C("expires", I),
    sa.PrimaryKeyConstraint("event", "email"),
    sa.UniqueConstraint("event", "uid"),
)
limits = table("limits", key(), C("start", I), C("attempts", I), C("until", I))
drafts = table("drafts", key(), event(), C("owner", S), C("payload", J), C("tag", S))
records = table(
    "records",
    key(),
    event(),
    C("module", S),
    C("version", I),
    C("owner", S),
    C("recorded_by", S),
    C("verified_by", S),
    C("data", J),
    C("status", S),
    C("ref", S),
    C("receipt", S, unique=True),
    C("token", S, unique=True),
    C("reviewer", S),
    sa.UniqueConstraint("event", "ref"),
)
audit = table(
    "audit",
    key(),
    event(),
    C("uid", S),
    C("name", S),
    C("at", I),
    C("result", S),
    C("details", J),
    C("error", S),
    C("modules", J),
    C("count", I),
)
applied = table(
    "applied",
    key(),
    event(),
    C("batch", S, sa.ForeignKey("jalsa_audit.id")),
    C("uid", S),
    C("tag", S),
)


def ident():
    return uuid.uuid4().hex


@lru_cache(maxsize=3)
def engine(url):
    if url.startswith(("postgres://", "postgresql://")):
        url = "postgresql+psycopg://" + url.split("://", 1)[1]
    if url.startswith("sqlite:///") and not os.getenv("VERCEL"):
        return sa.create_engine(url, connect_args={"timeout": 20})
    if not url.startswith("postgresql+psycopg://"):
        raise ValueError("Configure a private PostgreSQL database.")
    return sa.create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"prepare_threshold": None, "connect_timeout": 6},
    )


@contextmanager
def transaction(db, write=False):
    with db.begin() as c:
        if c.dialect.name == "sqlite":
            c.exec_driver_sql("PRAGMA foreign_keys=ON")
            c.exec_driver_sql("BEGIN IMMEDIATE" if write else "BEGIN")
        elif not write:
            c.exec_driver_sql(
                "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
            )
        if write:
            c.execute(sa.select(security.c.id).filter_by(id="global").with_for_update()).one()
        yield c


def one(c, t, **where):
    row = c.execute(sa.select(t).filter_by(**where)).mappings().first()
    return dict(row) if row else None


def rows(c, t, **where):
    return [dict(r) for r in c.execute(sa.select(t).filter_by(**where)).mappings()]


def log(c, e, u, result, details=None, error="", modules=None, count=0):
    item = {
        "id": ident(),
        "event": e,
        "uid": u["id"],
        "name": u["name"],
        "at": int(time.time()),
        "result": result,
        "details": details or [],
        "error": error,
        "modules": sorted(set(modules or [])),
        "count": count,
    }
    c.execute(audit.insert().values(**item))
    return item


def invite(c, e, email, role, sync, member=None):
    c.execute(
        users.insert().values(
            event=e,
            email=email.lower(),
            role=role,
            sync=sync,
            member=member,
            expires=int(time.time()) + 604800,
        )
    )


def create_event(c, data, admin):
    e = ident()
    c.execute(events.insert().values(id=e, data=data, revision=0, last={}))
    invite(c, e, admin["email"], "Super Admin", True)
    c.execute(users.update().where(users.c.event == e).values(uid=admin["id"]))
    log(c, e, admin, "Event created", data)
    return e


def migrate(db):
    with db.begin() as c:
        meta.create_all(c)
        for t in meta.sorted_tables:
            if c.dialect.name == "postgresql":
                c.exec_driver_sql(f"ALTER TABLE {t.name} ENABLE ROW LEVEL SECURITY")
                c.exec_driver_sql(f"REVOKE ALL ON {t.name} FROM PUBLIC")
                for role in ("anon", "authenticated"):
                    if c.scalar(
                        sa.text("SELECT 1 FROM pg_roles WHERE rolname=:role"),
                        {"role": role},
                    ):
                        c.exec_driver_sql(f"REVOKE ALL ON {t.name} FROM {role}")
        for action in ("UPDATE", "DELETE"):
            if c.dialect.name == "sqlite":
                c.exec_driver_sql(f"""CREATE TRIGGER IF NOT EXISTS audit_no_{action} BEFORE {action}
                   ON jalsa_audit BEGIN SELECT RAISE(ABORT,'append only'); END""")
        if c.dialect.name == "postgresql":
            c.exec_driver_sql("""CREATE OR REPLACE FUNCTION jalsa_immutable() RETURNS trigger
                LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'append only'; END $$""")
            c.exec_driver_sql("""CREATE OR REPLACE TRIGGER jalsa_audit_guard BEFORE UPDATE OR DELETE OR TRUNCATE
                ON jalsa_audit FOR EACH STATEMENT EXECUTE FUNCTION jalsa_immutable()""")


def initialize(db, email, code):
    import re

    if not re.fullmatch(r"[0-9]{6}", code) or not re.fullmatch(
        r"[^@\s]+@[^@\s]+", email
    ):
        raise ValueError("Check email and six-digit PIN.")
    with db.begin() as c:
        c.execute(
            security.insert().values(
                id="global",
                revision=0,
                digest=generate_password_hash(code, method="scrypt"),
            )
        )
        e = ident()
        data = {
            "name": "Uttar Kawadanga First Annual Islamic Jalsa",
            "assamese": "উত্তৰ কাৱাদাঙা প্ৰথম বাৰ্ষিক ইছলামী জলছা",
            "committee": "উত্তৰ কাৱাদাঙা প্ৰথম বাৰ্ষিক ইছলামী জলছা পৰিচালনা সমিতি",
            "location": "Uttar Kawadanga, Darrang, Assam, India",
            "club": "ONE CLUB (proposed)",
            "fee": 100000,
            "sections": [],
            "archived": False,
        }
        c.execute(events.insert().values(id=e, data=data, revision=0, last={}))
        invite(c, e, email, "Super Admin", True)
        return e


files = table(
    "files", key(), event(), C("owner", S), C("mime", S), C("body", sa.LargeBinary)
)

accounts = table(
    "accounts",
    key(),
    C("uid", S, unique=True, nullable=False),
    C("password_hash", S),
    C("activation", S, unique=True),
    C("expires", I),
    C("issuer", S, sa.ForeignKey("jalsa_events.id")),
)
