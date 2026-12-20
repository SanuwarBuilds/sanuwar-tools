"""Public cashbook, isolated from committee events and private attachments."""
import hmac
import re
import time
from datetime import date

import sqlalchemy as sa

from . import store as db
from .ledger import require, valid_id

EVENT = "kawadanga-public"


def authorize(c, address, code, expected):
    now = int(time.time())
    key = "kawadanga:" + str(address)
    state = db.one(c, db.limits, id=key)
    if state and state["until"] > now:
        require(False, "Too many attempts. Try again in 15 minutes.", 429)
    if not state or now - state["start"] >= 900:
        state = {"id": key, "start": now, "attempts": 0, "until": 0}
    c.execute(db.limits.delete().where(db.limits.c.id == key))
    if isinstance(code, str) and re.fullmatch("[0-9]{5}", code) and hmac.compare_digest(code, expected):
        return True
    state["attempts"] += 1
    if state["attempts"] >= 5:
        state["until"] = now + 900
    c.execute(db.limits.insert().values(**state))
    return False


def feed(c):
    rows = c.execute(sa.select(db.records.c.data).where(db.records.c.event == EVENT)
                     .order_by(db.records.c.version.desc(), db.records.c.id)).scalars()
    return {"entries": list(rows)}


def save_entries(c, entries):
    require(isinstance(entries, list) and 1 <= len(entries) <= 200, "Send 1–200 entries.")
    event = db.one(c, db.events, id=EVENT)
    if not event:
        c.execute(db.events.insert().values(id=EVENT, data={"name": "Kawadanga Jalsa"},
                                             revision=0, last={}))
    revision = event["revision"] if event else 0
    for entry in entries:
        require(isinstance(entry, dict) and set(entry) == {"id", "kind", "label", "amount", "date"})
        require(valid_id(entry["id"]) and entry["kind"] in ("Donation", "Membership", "Income", "Expense"))
        require(isinstance(entry["label"], str) and 1 <= len(entry["label"].strip()) <= 80)
        require(type(entry["amount"]) is int and 0 < entry["amount"] <= 10000000000)
        try:
            require(date.fromisoformat(entry["date"]).isoformat() == entry["date"])
        except (ValueError, TypeError):
            require(False, "Invalid entry date.")
        key = "kj-" + entry["id"]
        existing = db.one(c, db.records, id=key)
        if existing:
            require(existing["data"] == entry, "Entry conflict. Check your drafts.", 409)
            continue
        revision += 1
        c.execute(db.records.insert().values(id=key, event=EVENT, module="public_entry",
                                             version=revision, data=entry, status="Published"))
    c.execute(db.events.update().where(db.events.c.id == EVENT).values(revision=revision))
