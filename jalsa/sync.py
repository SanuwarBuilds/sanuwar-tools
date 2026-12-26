"""Only publish() may mutate the official register. Call inside a locked transaction."""

import re
import time
from collections import Counter

from werkzeug.security import check_password_hash, generate_password_hash

from . import store as db
from .ledger import (
    ADMIN,
    EDIT,
    FIELDS,
    ROLES,
    Problem,
    actions,
    calculate,
    initial,
    require,
    valid_id,
    validate,
)


def guard(c, uid, code, new=None):
    now = int(time.time())
    state = db.one(c, db.limits, id=uid)
    if state and state["until"] > now:
        raise Problem("Authorization locked. Try again in 15 minutes.", 429)
    if not state or now - state["start"] >= 900:
        state = {"id": uid, "start": now, "attempts": 0, "until": 0}

    def numeric(v):
        return isinstance(v, str) and re.fullmatch("[0-9]{6}", v)

    ok = numeric(code) and check_password_hash(
        db.one(c, db.security, id="global")["digest"], code
    )
    c.execute(db.limits.delete().where(db.limits.c.id == uid))
    if not ok:
        state["attempts"] += 1
        if state["attempts"] >= 5:
            state["until"] = now + 900
        c.execute(db.limits.insert().values(**state))
        raise Problem("Invalid authorization. Drafts preserved.", 403)
    if new is not None:
        require(numeric(new) and new != code, "Enter a different six-digit code")
        c.execute(
            db.security.update().filter_by(id="global").values(
                digest=generate_password_hash(new, method="scrypt")
            )
        )


def check(c, event, user, uid, p):
    e = event["id"]
    require(
        isinstance(p, dict)
        and set(p) <= {"module", "action", "target", "version", "data", "reason"}
    )
    m = p.get("module")
    op = p.get("action")
    require(
        isinstance(m, str)
        and m in FIELDS
        and op in ("create", "edit", "approve", "verify", "reject")
    )
    require(type(p.get("version")) is int and p["version"] >= 0)
    require(isinstance(p.get("reason", ""), str) and len(p.get("reason", "")) <= 500)
    if event["data"].get("archived"):
        require(m == "settings", "Archived event", 403)
    if op in ("create", "edit"):
        require(m in ROLES[user["role"]], "Access denied", 403)
        validate(m, p.get("data"))
        d = p["data"]
        if d.get("file"):
            f = c.execute(
                db.sa.select(db.files.c.owner).filter_by(id=d["file"], event=e)
            ).scalar()
            require(f == uid or (f and user["role"] == ADMIN), "Invalid file", 403)
        if d.get("member"):
            member = db.one(c, db.records, id=d["member"], event=e, module="member")
            require(
                member and not member["data"].get("archived"), "Choose an active member"
            )
        if m in ("refund", "payment"):
            require(valid_id(d.get("source")))
            src = db.one(c, db.records, id=d["source"], event=e)
            if m == "payment":
                require(
                    src and src["module"] == "expense" and src["status"] == "Approved",
                    "Approve the expense first",
                )
            else:
                require(
                    src
                    and src["module"] in ("payment", "fee", "income", "donation")
                    and src["status"] == "Verified",
                    "Select a verified payment",
                )
    else:
        require(not p.get("data"))
    if op == "create":
        require(m != "settings" and not p.get("target") and p["version"] == 0)
        return None
    require(valid_id(p.get("target")))
    if m == "settings":
        require(op == "edit" and p["target"] == e)
        old = event
        version = event["revision"]
    else:
        old = db.one(c, db.records, event=e, id=p["target"], module=m)
        require(old, "Record unavailable", 404)
        version = old["version"]
        if user["role"] == "Donation Collector":
            require(old["owner"] == uid, "Access denied", 403)
    require(
        p["version"] == version,
        "Conflict Detected. Compare and rebase your draft.",
        409,
    )
    if op == "edit":
        require(m in EDIT or m == "settings", "Use a separate refund or adjustment")
        require(p.get("reason", "").strip(), "Correction reason required")
    else:
        require(
            op in actions(old, user, uid, event["data"]),
            "Independent approval or verification required",
            403,
        )
        if op == "reject":
            require(p.get("reason", "").strip(), "Reason required")
    return old


def save(c, event, user, uid, b):
    e = event["id"]
    key = b.get("id")
    require(valid_id(key))
    if db.one(c, db.applied, id=key, event=e, uid=uid):
        return {"applied": True}
    p = b.get("payload")
    check(c, event, user, uid, p)
    old = db.one(c, db.drafts, id=key)
    if old and old["owner"] == uid and old["event"] == e and old["payload"] == p:
        return {"tag": old["tag"]}
    require(
        (not old and not b.get("tag"))
        or (
            old
            and old["event"] == e
            and old["owner"] == uid
            and old["tag"] == b.get("tag")
        ),
        "Draft changed on another device",
        409,
    )
    if not old:
        pending = db.rows(c, db.drafts, event=e, owner=uid)
        require(len(pending) < 100, "Sync existing drafts before adding more.")
        require(
            not pending
            or (
                p["module"] != "settings"
                and all(r["payload"]["module"] != "settings" for r in pending)
            ),
            "Sync settings separately first.",
        )
    tag = db.ident()
    if old:
        c.execute(
            db.drafts.update().where(db.drafts.c.id == key).values(payload=p, tag=tag)
        )
    else:
        c.execute(
            db.drafts.insert().values(id=key, event=e, owner=uid, payload=p, tag=tag)
        )
    return {"tag": tag}


def apply(c, event, user, uid, draft, name):
    e = event["id"]
    p = draft["payload"]
    old = check(c, event, user, uid, p)
    m = p["module"]
    op = p["action"]
    if m == "settings":
        c.execute(db.events.update().where(db.events.c.id == e).values(data=p["data"]))
        return {"previous": old["data"], "updated": p["data"], "reason": p["reason"]}
    if op == "create":
        rid = draft["id"]
        data = p["data"]
        ref = data.get("reference", "").strip().casefold() or None
        if ref:
            require(
                not db.one(c, db.records, event=e, ref=ref),
                "Duplicate transaction reference",
                409,
            )
        c.execute(
            db.records.insert().values(
                id=rid,
                event=e,
                module=m,
                version=1,
                data=data,
                ref=ref,
                owner=uid,
                recorded_by=name,
                status=initial(m),
            )
        )
    else:
        rid = old["id"]
        changes = {"version": old["version"] + 1}
        if op == "edit":
            changes["data"] = p["data"]
        else:
            changes["reviewer"] = uid
            changes["status"] = {
                "reject": "Rejected",
                "approve": "Approved",
                "verify": "Verified",
            }[op]
            if op == "approve" and m in ("opening", "adjustment", "refund"):
                changes["status"] = "Pending verification"
            if op == "verify":
                changes["verified_by"] = name
                prefix = {
                    "fee": "MEM",
                    "donation": "DON",
                    "payment": "EXP",
                    "handover": "HND",
                }.get(m, m.upper())
                changes["receipt"] = (
                    f"{prefix}-{old['data']['date'][:4]}-{rid[:16].upper()}"
                )
                changes["token"] = db.ident()
        c.execute(db.records.update().where(db.records.c.id == rid).values(**changes))
    return {
        "previous": old,
        "updated": db.one(c, db.records, id=rid),
        "reason": p.get("reason", ""),
        "action": op,
    }


def publish(c, event, user, u, b):
    uid = u["id"]
    e = event["id"]
    batch = b.get("batch")
    require(
        isinstance(batch, dict)
        and 0 < len(batch) <= 100
        and all(valid_id(k) and valid_id(v) for k, v in batch.items()),
        "Check pending batch",
    )
    prior = c.execute(
        db.sa.select(db.applied)
        .filter_by(event=e, uid=uid)
        .where(db.applied.c.id.in_(batch.keys()))
    ).mappings()
    matches = [r for r in prior if batch.get(r["id"]) == r["tag"]]
    if matches:
        require(
            len(matches) == len(batch) and len({r["batch"] for r in matches}) == 1,
            "Already synchronized. Refresh.",
            409,
        )
        return {"id": matches[0]["batch"], "replayed": True}
    pending = db.rows(c, db.drafts, event=e, owner=uid)
    require(
        batch == {r["id"]: r["tag"] for r in pending},
        "Batch changed. Review again.",
        409,
    )
    targets = Counter(
        r["payload"].get("target") for r in pending if r["payload"].get("target")
    )
    require(
        all(n == 1 for n in targets.values()),
        "Multiple changes to the same record",
        409,
    )
    if any(r["payload"]["module"] == "settings" for r in pending):
        require(len(pending) == 1, "Sync settings separately", 409)
    changes = [
        apply(c, event, user, uid, r, u["name"])
        for r in sorted(pending, key=lambda x: x["id"])
    ]
    calculate(db.rows(c, db.records, event=e))
    entry = db.log(
        c,
        e,
        u,
        "Successfully Synchronized",
        changes,
        modules=[r["payload"]["module"] for r in pending],
        count=len(pending),
    )
    last = {k: entry[k] for k in ("id", "at", "name", "count")}
    c.execute(
        db.events.update()
        .where(db.events.c.id == e)
        .values(revision=event["revision"] + 1, last=last)
    )
    c.execute(
        db.applied.insert(),
        [
            {"id": k, "event": e, "uid": uid, "batch": entry["id"], "tag": v}
            for k, v in batch.items()
        ],
    )
    c.execute(db.drafts.delete().filter_by(event=e, owner=uid))
    return last
