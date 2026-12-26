"""Personal cashbook access. Mutations run under the existing global write lock."""

import os
import re
import time

import sqlalchemy as sa
from werkzeug.security import check_password_hash, generate_password_hash

from . import kawadanga
from . import store as db
from .ledger import require

EVENT = "kawadanga-access"
RIGHTS = ("add", "edit", "delete", "refund", "waive")
OWNER = "sync-owner"


def state(c):
    row = db.one(c, db.events, id=EVENT)
    if row:
        require(
            row["data"].get("users", {}).get(OWNER),
            "Access configuration unavailable.",
            503,
        )
        return row["data"]
    require(
        not db.one(c, db.security, id=OWNER), "Access configuration unavailable.", 503
    )
    return None


def persist(c, data):
    now = time.time()
    data["sessions"] = {k: v for k, v in data["sessions"].items() if v["expires"] > now}
    c.execute(db.events.update().filter_by(id=EVENT).values(data=data))


def audit(c, user, action, **details):
    db.log(c, EVENT, user, action, {**details, "sessionId": user.get("sessionId", "")})


def validate_name(data, name):
    require(
        isinstance(name, str)
        and name.strip()
        and len(name) <= 60
        and name.isprintable(),
        "Enter a name.",
    )
    require(
        all(
            u["name"].casefold() != name.strip().casefold()
            for u in data["users"].values()
        ),
        "Name already in use.",
    )
    return name.strip()


def pin(c, uid, code):
    require(
        isinstance(code, str) and re.fullmatch("[0-9]{6}", code), "Enter six digits."
    )
    shared = os.getenv("KAWADANGA_PIN_HASH", "")
    require(
        not shared or not check_password_hash(shared, code), "Choose a different code."
    )
    require(not match(c, code), "Choose a different code.")
    digest = generate_password_hash(code, method="scrypt")
    if db.one(c, db.security, id=uid):
        c.execute(db.security.update().filter_by(id=uid).values(digest=digest))
    else:
        c.execute(db.security.insert().values(id=uid, digest=digest, revision=0))


def match(c, code):
    # Small committee. Check the entire roster including disabled accounts.
    if not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code):
        return None
    found = None
    for row in c.execute(
        sa.select(db.security).where(db.security.c.id.startswith("sync-"))
    ):
        if check_password_hash(row.digest, code):
            found = row.id
    return found


def activate(c, name, code):
    """One-time trusted operator setup, never callable over HTTP."""
    require(state(c) is None, "Personal access already configured.")
    data = {"name": "Jalsa access", "users": {}, "sessions": {}}
    owner = {
        "id": OWNER,
        "name": validate_name(data, name),
        "enabled": True,
        "rights": list(RIGHTS),
    }
    pin(c, OWNER, code)
    data["users"][OWNER] = owner
    c.execute(db.events.insert().values(id=EVENT, data=data, revision=0, last={}))
    audit(c, owner, "Owner activated")


def actor(data, sid):
    login = data["sessions"].get(sid)
    if login and login["expires"] > time.time():
        user = data["users"][login["uid"]]
        if user["enabled"]:
            return {**user, "sessionId": sid}


def close(c, data, sid, reason):
    login = data["sessions"].pop(sid, None)
    if login and login["expires"] > time.time():
        audit(c, {**data["users"][login["uid"]], "sessionId": sid}, reason)
        persist(c, data)


def login(c, data, address, code, device, agent, expiry, single):
    uid = None

    def verify(value):
        nonlocal uid
        uid = match(c, value)
        return uid in data["users"] and data["users"][uid]["enabled"]

    accepted = kawadanga.authorize(c, address, code, verify)
    if not accepted:
        attempts = db.one(c, db.limits, id="kawadanga:" + address)["attempts"]
        audit(
            c,
            {"id": "unknown", "name": "Unknown device"},
            "Failed code",
            device=device,
            agent=agent,
            attempts=attempts,
        )
        return None
    sid = db.ident()
    user = data["users"][uid]
    known = c.scalar(
        sa.select(db.audit.c.id)
        .filter_by(event=EVENT, uid=uid, result="Signed in")
        .where(db.audit.c.details["device"].as_string() == device)
        .limit(1)
    )
    data["sessions"][sid] = {"uid": uid, "expires": expiry}
    persist(c, data)
    audit(
        c,
        {**user, "sessionId": sid},
        "Signed in",
        device=device,
        agent=agent,
        expires=expiry,
        single=single,
        newDevice=not known,
    )
    return sid


def manage(c, owner, b):
    data = state(c)
    action = b.get("action")
    uid = b.get("id")
    if action == "Add user":
        require(len(data["users"]) < 12, "Committee limit reached.")
        uid = "sync-" + db.ident()
        data["users"][uid] = {
            "id": uid,
            "name": validate_name(data, b.get("name")),
            "enabled": True,
        }
    require(
        isinstance(uid, str) and uid in data["users"] and uid != OWNER,
        "Select a moderator.",
    )
    user = data["users"][uid]
    before = dict(user)
    if action in ("Add user", "Permissions"):
        rights = b.get("rights")
        require(
            isinstance(rights, list) and all(r in RIGHTS for r in rights),
            "Invalid permissions.",
        )
        user["rights"] = sorted(set(rights))
    if action in ("Add user", "Reset code"):
        pin(c, uid, b.get("code"))
    elif action in ("Disable", "Enable"):
        user["enabled"] = action == "Enable"
    else:
        require(action in ("Permissions", "Force logout"), "Unknown operation.")
    for sid, login in list(data["sessions"].items()):
        if login["uid"] == uid:
            close(c, data, sid, "Revoked")
    persist(c, data)
    audit(
        c,
        owner,
        action,
        target=user["name"],
        previous=before.get("rights", []),
        rights=user["rights"],
    )


def review(c):
    data = state(c)
    names = {
        row.data["id"]: row.data.get("label")
        for row in c.execute(
            sa.select(db.records.c.data)
            .filter_by(event=kawadanga.EVENT)
            .where(db.records.c.data["kind"].as_string() == "Member")
        )
    }
    events = []
    sessions = {}
    alerts = []
    deletes = {}
    now = int(time.time())
    a = db.audit
    query = (
        sa.select(a)
        .where(a.c.event.in_([EVENT, kawadanga.EVENT]))
        .order_by(a.c.at, a.c.details["version"].as_integer().nullsfirst(), a.c.id)
    )
    changes = {}
    ends = {}
    for row in c.execute(query):
        d = row.details
        if not isinstance(d, dict):
            continue
        sid = d.get("sessionId", "")
        action = row.result
        entry = {
            "id": row.id,
            "at": row.at,
            "actor": row.name,
            "uid": row.uid,
            "action": action,
            "sessionId": sid,
        }
        level = ""
        if row.event == EVENT:
            entry.update(
                {
                    k: d[k]
                    for k in (
                        "agent",
                        "device",
                        "attempts",
                        "target",
                        "single",
                        "previous",
                        "rights",
                    )
                    if k in d
                }
            )
            if action == "Signed in":
                sessions[sid] = {**entry, "expires": d["expires"]}
                if d["newDevice"]:
                    level = "New device"
            elif action in ("Signed out", "Revoked", "Published once"):
                ends[sid] = (action, row.at)
            elif action == "Failed code" and d["attempts"] >= 3:
                level = "Repeated failed codes"
            elif action == "Failed password":
                level = action
        elif "version" in d:
            if sid:
                changes[sid] = changes.get(sid, 0) + 1
            old, new = d["before"], d["after"]
            if new.get("member"):
                entry["memberLabel"] = d.get("linkedMember", {}).get(
                    "label"
                ) or names.get(new["member"])
            if action == "save":
                entry["action"] = "Edit" if old else "Add"
            entry.update(
                kind=new["kind"],
                before={} if action == "restore" else old,
                after={} if d["reversed"] else new,
                version=d["version"],
            )
            if d["reversed"]:
                recent = [t for t in deletes.get(row.uid, []) if row.at - t <= 300] + [
                    row.at
                ]
                deletes[row.uid] = recent
                level = "Multiple deletions" if len(recent) > 1 else "Deleted entry"
            elif action == "waive":
                level = "Fee waived"
            elif old and (old.get("amount"), old.get("pledge")) != (
                new.get("amount"),
                new.get("pledge"),
            ):
                level = "Amount changed"
        elif action == "RemoveActivity":
            entry["target"] = d["removedActivity"]
            level = "Activity hidden"
        else:
            continue
        if level:
            entry["alert"] = level
            entry["severity"] = (
                "orange" if level in ("New device", "Amount changed") else "red"
            )
            alerts.append(entry)
        events.append(entry)
    for sid, s in sessions.items():
        status, end = ends.get(
            sid, ("Expired", s["expires"]) if s["expires"] <= now else ("Active", None)
        )
        s.update(status=status, end=end, changes=changes.get(sid, 0))
    return {
        "users": list(data["users"].values()),
        "events": events[::-1],
        "sessions": list(sessions.values())[::-1],
        "alerts": [r["id"] for r in reversed(alerts)],
    }


if __name__ == "__main__":
    from getpass import getpass

    url = os.environ["JALSA_DATABASE_URL"]
    name = input("Owner name > ")
    code = getpass("New private six-digit code > ")
    if not os.getenv("KAWADANGA_PIN_HASH", "").startswith("scrypt:"):
        raise SystemExit("Provide the current shared hash to prevent code reuse.")
    if code != getpass("Confirm code > ") or not os.getenv(
        "KAWADANGA_ACTIVITY_HASH", ""
    ).startswith("scrypt:"):
        raise SystemExit("Check code confirmation and activity configuration.")
    if input("Type ACTIVATE to retire shared dashboard access > ") == "ACTIVATE":
        with db.transaction(db.engine(url), True) as connection:
            activate(connection, name, code)
