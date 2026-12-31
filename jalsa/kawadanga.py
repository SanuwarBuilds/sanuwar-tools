"""Kawadanga cashbook. The caller holds the existing database write lock."""

import base64
import hashlib
import io
import json
import logging
import os
import re
import time
from datetime import date

import sqlalchemy as sa
from PIL import Image
from werkzeug.security import check_password_hash

from . import store as db
from .ledger import ADMIN, METHODS, TREASURER, require, valid_id

EVENT = "kawadanga-public"
MEMBERSHIP_FEE_PAISE = 100_000
EXPENSE_DETAILS = {"titleAs", "titleEn", "location", "descriptionEn", "descriptionAs"}
PUBLIC_EXPENSE_FIELDS = EXPENSE_DETAILS | {
    "paidBy", "paidTo", "reference", "remarks", "bill",
}
PRIVATE = EXPENSE_DETAILS | {
    "phone",
    "reference",
    "remarks",
    "village",
    "collector",
    "paidBy",
    "paidTo",
    "bill",
    "createdBy",
    "modifiedBy",
}
TEXT = PRIVATE | {
    "category",
    "reason",
    "label",
    "method",
    "member",
    "date",
    "kind",
    "id",
    "newMember",
}
CATEGORIES = [
    "Islamic Speakers",
    "Speaker Honorarium",
    "Transportation",
    "Transport",
    "Travel",
    "Accommodation",
    "Office Expenses",
    "Medical",
    "Shopping",
    "Communication",
    "Maintenance",
    "Stage",
    "Pandal",
    "Sound System",
    "Microphone",
    "Lighting",
    "Electricity",
    "Generator and Fuel",
    "Food",
    "Tea and Refreshments",
    "Drinking Water",
    "Posters and Banners",
    "Printing and Stationery",
    "Donation Receipt Books",
    "Administrative Permissions",
    "Labour Charges",
    "Cleaning",
    "Miscellaneous",
    "Custom Category",
]


def permission(c, user):
    if not user:
        return ""
    grants = db.rows(c, db.users, uid=user["id"])
    configured = os.getenv("KAWADANGA_EVENT_ID")

    def allowed(event_id):
        data = db.one(c, db.events, id=event_id)["data"]
        if data.get("archived"):
            return False
        if configured:
            return event_id == configured
        return data.get("name") == "Uttar Kawadanga First Annual Islamic Jalsa"

    roles = {
        g["role"]
        for g in grants
        if g["sync"] and g["email"] == user["email"] and allowed(g["event"])
    }
    return next((role for role in (ADMIN, TREASURER) if role in roles), "")


def authorize(c, identity, code, expected, *, activity=False):
    now = int(time.time())
    key = "kawadanga:" + identity
    state = db.one(c, db.limits, id=key)
    require(
        not state or state["until"] <= now,
        "Too many attempts. Try again in 15 minutes.",
        429,
    )
    if not state or now - state["start"] >= 900:
        state = {"id": key, "start": now, "attempts": 0, "until": 0}
    c.execute(db.limits.delete().where(db.limits.c.id == key))
    if (
        isinstance(code, str)
        and (1 <= len(code) <= 128 if activity else re.fullmatch("[0-9]{6}", code))
        and (expected(code) if callable(expected) else check_password_hash(expected, code))
    ):
        return True
    state["attempts"] += 1
    if state["attempts"] >= 5:
        state["until"] = now + 900
    c.execute(db.limits.insert().values(**state))
    return False


def records(c):
    query = sa.select(db.records.c.data, db.records.c.version).filter_by(
        event=EVENT, status="Published"
    )
    result: dict[str, dict] = {}
    for data, version in c.execute(query.order_by(db.records.c.version)):
        item = dict(data, version=version)
        # Older payments have no member ID. Do not merge people by display name.
        if item["kind"] == "Membership" and not item.get("member"):
            mid = item["member"] = hashlib.sha256(
                ("legacy:" + item["id"]).encode()
            ).hexdigest()[:32]
            result.setdefault(
                mid,
                {
                    "id": mid,
                    "kind": "Member",
                    "label": item["label"],
                    "phone": item.get("phone", ""),
                    "village": item.get("village", ""),
                    "version": 0,
                },
            )
        result[item["id"]] = item
    return result


def feed(c, role="", user=None):
    rows = list(records(c).values())
    if not role:
        for item in rows:
            hidden = PRIVATE
            if item["kind"] == "Expense":
                hidden = PRIVATE - PUBLIC_EXPENSE_FIELDS
            item.pop("payerIds", None)
            for key in hidden:
                item.pop(key, None)
    event = db.one(c, db.events, id=EVENT)
    return {
        "entries": rows,
        "revision": event["revision"] if event else 0,
        "role": role,
        **(
            {
                "personal": True,
                "rights": user["rights"],
                "owner": user["id"] == "sync-owner",
            }
            if user and "sessionId" in user
            else {}
        ),
        "actor": user["name"] if role else "",
        "asOf": int(time.time()),
    }


def validate(item):
    require(
        isinstance(item, dict)
        and set(item)
        <= (TEXT - {"createdBy", "modifiedBy", "bill"})
        | {"amount", "anonymous", "receipt", "pledge", "pledgeId", "payerIds"}
    )
    for key in TEXT.intersection(item):
        require(
            isinstance(item[key], str)
            and len(item[key]) <= (500 if key in ("reason", "remarks", "descriptionEn", "descriptionAs", "paidBy") else 100)
        )
        item[key] = item[key].strip()
    require(valid_id(item.get("id")))
    kind = item.get("kind")
    require(
        kind in ("Membership", "Donation", "Expense", "Member"),
        "Choose a supported entry type.",
    )
    require(kind == "Expense" or EXPENSE_DETAILS.isdisjoint(item))
    if "payerIds" in item:
        ids = item["payerIds"]
        require(
            kind == "Expense" and item.get("paidBy")
            and isinstance(ids, list) and 1 <= len(ids) <= item["paidBy"].count(", ") + 1
            and all(valid_id(mid) for mid in ids)
            and len(set(ids)) == len(ids),
            "Invalid payer selection",
        )
    if kind == "Member":
        require(set(item) <= {"id", "kind", "label", "phone", "village"})
        return
    if "pledge" in item or "pledgeId" in item:
        require(
            kind == "Donation" and not item.get("anonymous"), "Choose a named donation."
        )
        if "pledge" in item:
            require(
                "pledgeId" not in item
                and type(item["pledge"]) is int
                and 0 < item["pledge"] <= 10_000_000_000
                and item.get("label")
                and item["label"].casefold() != "anonymous",
                "Enter a donor name and a positive promised amount.",
            )
        else:
            require(valid_id(item["pledgeId"]), "Invalid donation link.")
    require(
        type(item.get("amount")) is int
        and (0 if "pledge" in item else 1) <= item["amount"] <= 10_000_000_000,
        "Invalid amount",
    )
    require(item.get("method") in METHODS, "Choose a payment method.")
    try:
        require(date.fromisoformat(item.get("date")).isoformat() == item["date"])
    except (ValueError, TypeError):
        require(False, "Invalid date")
    if kind == "Expense":
        require(
            all(item.get(k) for k in ("category", "label")),
            "Enter a title and category.",
        )
    else:
        require("receipt" not in item)
    if kind == "Donation":
        require(type(item.get("anonymous", False)) is bool)
        if item.get("anonymous"):
            item["label"] = "Anonymous"
            for field in ("phone", "village"):
                item.pop(field, None)


def check_pending_payment(c, item, expected):
    # The same report lock protects this check and the following installment insert.
    rows = records(c)
    if item["kind"] == "Membership":
        key = item.get("member")
        require(valid_id(key))
        parent = rows.get(key)
        require(parent and parent["kind"] == "Member", "Member unavailable", 409)
        paid = sum(
            r["amount"]
            for r in rows.values()
            if r["kind"] == "Membership" and r.get("member") == key
        )
        remaining = MEMBERSHIP_FEE_PAISE - parent.get("waived", 0) - paid
    else:
        key = item.get("pledgeId")
        require(item["kind"] == "Donation" and valid_id(key))
        parent = rows.get(key)
        require(parent and parent.get("pledge"), "Publish the donor pledge first.", 409)
        paid = sum(r["amount"] for r in rows.values() if r.get("pledgeId") == key)
        remaining = parent["pledge"] - parent["amount"] - paid
    require(
        type(expected) is int
        and expected == remaining
        and 0 < item["amount"] <= remaining,
        "Entry changed on another device. Refresh and review.",
        409,
    )


def check_pledge(c, item, old, deleting):
    # The transaction holds the report write lock, including for concurrent installments.
    if deleting:
        if old.get("pledge"):
            require(
                not any(r.get("pledgeId") == old["id"] for r in records(c).values()),
                "Reverse the linked payments before deleting this pledge.",
                409,
            )
        return
    if old:
        require(
            item.get("pledgeId") == old.get("pledgeId"), "Payment link cannot change."
        )
    if not (item.get("pledgeId") or item.get("pledge") or old.get("pledge")):
        return
    rows = records(c)
    key = item.get("pledgeId", item["id"])
    parent = rows.get(key) if "pledgeId" in item else item
    installments = sum(
        r["amount"]
        for r in rows.values()
        if r.get("pledgeId") == key and r["id"] != item["id"]
    )
    if "pledgeId" in item:
        require(
            parent and parent.get("pledge") and key != item["id"],
            "Publish the donor pledge first.",
            409,
        )
        item["label"] = parent["label"]
        installments += item["amount"]
    elif not item.get("pledge"):
        require(not installments, "Keep the pledge while payments are linked.", 409)
        return
    require(
        parent["amount"] + installments <= parent["pledge"],
        "Payments exceed the promised amount. Refresh and review the balance.",
        409,
    )


def receipt(c, encoded, uid):
    require(
        isinstance(encoded, str) and len(encoded) <= 490000,
        "Choose a receipt under 350 KB.",
    )
    try:
        raw = base64.b64decode(encoded, validate=True)
        image = Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"])
        require(
            image.width * image.height <= 12_000_000, "Receipt dimensions too large."
        )
        image.thumbnail((1600, 1600))
        output = io.BytesIO()
        image.convert("RGB").save(output, "JPEG", quality=85)
    except (OSError, ValueError, Image.DecompressionBombError):
        require(False, "Choose a valid receipt image.")
    key = db.ident()
    c.execute(
        db.files.insert().values(
            id=key, event=EVENT, owner=uid, mime="image/jpeg", body=output.getvalue()
        )
    )
    return key


def save(c, change, user, role, *, waiver_authorized=False):
    require(isinstance(change, dict) and valid_id(change.get("requestId")))
    op = change.get("op")
    require(op in ("save", "delete", "restore", "waive"))
    if op == "waive":
        require(waiver_authorized and role in (ADMIN, TREASURER), "Authorisation required.", 403)
        require(set(change) == {"requestId", "op", "item", "version", "revision", "pending"})
    item = change.get("item")
    require(isinstance(item, dict) and valid_id(item.get("id")))
    # A failed response adds a device-only flag, even if the commit succeeded.
    payload = {k: v for k, v in change.items() if k != "failed"}
    tag = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    request_id = "kj:" + change["requestId"]
    prior = db.one(c, db.applied, id=request_id)
    if prior:
        require(
            prior["uid"] == user["id"] and prior["tag"] == tag, "Retry conflict", 409
        )
        return
    event = db.one(c, db.events, id=EVENT)
    if not event:
        c.execute(
            db.events.insert().values(
                id=EVENT, data={"name": "Kawadanga Jalsa"}, revision=0, last={}
            )
        )
    revision = event["revision"] if event else 0
    # Materialise pre-upgrade member identities only during an authorised write.
    for legacy in records(c).values():
        if (
            legacy["kind"] == "Member"
            and not legacy["version"]
            and not db.one(c, db.records, id="kj-" + legacy["id"])
        ):
            legacy.pop("version")
            c.execute(
                db.records.insert().values(
                    id="kj-" + legacy["id"],
                    event=EVENT,
                    module="public_entry",
                    version=0,
                    status="Published",
                    data=legacy,
                )
            )
    key = "kj-" + item["id"]
    existing = db.one(c, db.records, id=key)
    restoring = op == "restore"
    require(
        type(change.get("version")) is int
        and change["version"] == (existing["version"] if existing else 0)
        and (
            (not existing and not restoring)
            or (existing and existing["event"] == EVENT
                and existing["status"] == ("Reversed" if restoring else "Published"))
        ),
        "Entry changed on another device. Refresh and review.",
        409,
    )
    old = existing["data"] if existing else {}
    if "sessionId" in user and user["id"] != "sync-owner":
        right = ("edit" if old else "add") if op == "save" else op
        if change.get("reason") == "Refund":
            right = "refund"
            # A refund cannot be used to rewrite other fields.
            clean = {
                k: v
                for k, v in old.items()
                if k
                not in ("createdBy", "modifiedBy", "createdAt", "modifiedAt", "amount")
            }
            require(
                {k: v for k, v in item.items() if k != "amount"} == clean,
                "Invalid refund.",
            )
        if op == "save" and not item.get("member") and item.get("kind") == "Membership":
            require("add" in user["rights"], "Permission denied.", 403)
        require(right in user["rights"], "Permission denied.", 403)
    if op == "waive":
        require(set(item) == {"id"} and old.get("kind") == "Member")
        require(type(change["revision"]) is int and change["revision"] == revision,
                "Entry changed on another device. Refresh and review.", 409)
        # Recalculate from published payments while holding the cashbook write lock.
        paid = sum(
            row["amount"] for row in records(c).values()
            if row["kind"] == "Membership" and row.get("member") == item["id"]
        )
        remaining = MEMBERSHIP_FEE_PAISE - paid
        require(
            not old.get("waived") and 0 < paid < MEMBERSHIP_FEE_PAISE
            and type(change["pending"]) is int and change["pending"] == remaining,
            "Check the amount. Only a partially paid membership qualifies.", 409,
        )
        item = dict(old, waived=remaining)
    if restoring:
        # Restore only the exact server-side copy from the current deletion.
        require(set(item) == {"id"} and not change.get("reason"))
        require(valid_id(change.get("backup")))
        backup = db.one(c, db.audit, event=EVENT, id=change.get("backup"), result="delete")
        require(backup and backup["details"].get("reversed")
                and backup["details"]["version"] == existing["version"]
                and backup["details"]["after"] == old, "Backup unavailable.", 409)
        item = dict(backup["details"]["before"])
        require(item["id"] == old["id"] and item["kind"] == old["kind"])
        check_pledge(c, item, old, False)
        if item.get("member"):
            member = db.one(c, db.records, event=EVENT, id="kj-" + item["member"])
            require(member and member["status"] == "Published"
                    and member["data"]["kind"] == "Member", "Restore the member first.", 409)
    if change.get("reason") == "Refund":
        require(
            old.get("kind") in ("Membership", "Donation")
            and type(item.get("amount")) is int
            and 0 <= item["amount"] < old["amount"]
            and (op == "delete") == (item["amount"] == 0 and not old.get("pledge")),
            "Invalid refund",
        )

    now = int(time.time())
    actor = user["name"]
    member_snapshot = None
    if old.get("kind") == "Income" and op in ("delete", "restore"):
        # Reverse the stored entry without classifying it or changing its amount.
        require(role in (ADMIN, TREASURER), "Authorisation required.", 403)
        require(item.get("kind") == "Income", "Entry type cannot change.")
    elif old.get("kind") == "Income":
        require(
            role == ADMIN
            and item.get("kind") in ("Donation", "Membership")
            and item.get("amount") == old["amount"],
            "Admin classification required.",
            403,
        )
    elif old:
        require(old["kind"] == item.get("kind"), "Entry type cannot change.")
    if op == "delete":
        require(existing, "Entry unavailable.", 404)
        if old["kind"] == "Member":
            require(
                not any(row.get("member") == old["id"] for row in records(c).values()),
                "Reverse the member’s payments before deleting their record.",
                409,
            )
        check_pledge(c, item, old, True)
        item = dict(old)
    elif not restoring and op != "waive":
        validate(item)
        if "expectedPending" in change:
            require(not old)
            check_pending_payment(c, item, change["expectedPending"])
        # Member edits cannot grant, remove or change a server-approved waiver.
        if old.get("waived"):
            item["waived"] = old["waived"]
        check_pledge(c, item, old, False)
        if item["kind"] == "Expense":
            if item.get("receipt"):
                item["bill"] = receipt(c, item.pop("receipt"), user["id"])
            elif old.get("bill"):
                item["bill"] = old["bill"]
        if item["kind"] == "Membership":
            mid = item.get("member")
            if not mid:
                mid = item["member"] = item.pop("newMember", None) or db.ident()
                require(
                    valid_id(mid)
                    and mid != item["id"]
                    and not db.one(c, db.records, id="kj-" + mid),
                    "Member already exists.",
                    409,
                )
                revision += 1
                member = {
                    "id": mid,
                    "kind": "Member",
                    "label": item.get("label", ""),
                    "phone": item.get("phone", ""),
                    "village": item.get("village", ""),
                    "createdBy": actor,
                    "modifiedBy": actor,
                    "createdAt": now,
                    "modifiedAt": now,
                }
                c.execute(
                    db.records.insert().values(
                        id="kj-" + mid,
                        event=EVENT,
                        module="public_entry",
                        version=revision,
                        status="Published",
                        data=member,
                    )
                )
            else:
                require(valid_id(mid))
                member = db.one(c, db.records, id="kj-" + mid)
                require(
                    member
                    and member["status"] == "Published"
                    and member["data"]["kind"] == "Member",
                    "Publish the member record first.",
                    409,
                )
            member_snapshot = member.get("data", member)
            item.pop("phone", None)
            item.pop("village", None)
            item.pop("label", None)
    revision += 1
    item.update(
        createdBy=old.get("createdBy", "Legacy" if old else actor),
        modifiedBy=actor,
        createdAt=old.get("createdAt", 0 if old else now),
        modifiedAt=now,
    )
    fields = {
        "version": revision,
        "data": item,
        "status": "Reversed" if op == "delete" else "Published",
    }
    if existing:
        c.execute(db.records.update().filter_by(id=key).values(**fields))
    else:
        c.execute(
            db.records.insert().values(
                id=key, event=EVENT, module="public_entry", **fields
            )
        )
    c.execute(db.events.update().filter_by(id=EVENT).values(revision=revision))
    audit = db.log(
        c,
        EVENT,
        user,
        "Refund" if change.get("reason") == "Refund" else op,
        {
            "before": old,
            "after": item,
            "version": revision,
            "reversed": op == "delete",
            **(
                {"linkedMember": member_snapshot}
                if member_snapshot and "sessionId" in user
                else {}
            ),
            **({"sessionId": user["sessionId"]} if "sessionId" in user else {}),
        },
        modules=[item["kind"]],
        count=1,
    )
    c.execute(
        db.applied.insert().values(
            id=request_id, event=EVENT, batch=audit["id"], uid=user["id"], tag=tag
        )
    )
    if c.dialect.name == "postgresql":
        notify_report(c, revision)


def visible_activity():
    # Audit is append-only. A removal applies to history views, never recovery.
    marker = db.audit.alias("removed_activity")
    removed_id = marker.c.details["removedActivity"].as_string()
    return db.audit.c.id.not_in(
        sa.select(removed_id).where(marker.c.event == EVENT,
                                    marker.c.result == "RemoveActivity",
                                    removed_id.is_not(None))
    )


def activity(c, before=None, deleted=False):
    # The audit snapshots are written atomically with each cashbook change.
    a, r = db.audit, db.records
    version = a.c.details["version"].as_integer()
    entry_id = a.c.details["after"]["id"].as_string()
    member_id = a.c.details["after"]["member"].as_string()
    member = r.alias("member")
    query = (
        sa.select(a, r.c.version.label("current_version"), r.c.status,
                  member.c.data["label"].as_string().label("member_label"))
        .select_from(a)
        .outerjoin(r, sa.and_(r.c.event == EVENT, r.c.id == "kj-" + entry_id))
        .outerjoin(member, sa.and_(member.c.event == EVENT, member.c.id == "kj-" + member_id))
        .where(a.c.event == EVENT, version.is_not(None))
        .order_by(version.desc())
    )
    if before is not None:
        query = query.where(version < before)
    if not deleted:
        query = query.where(visible_activity())
    else:
        query = query.where(a.c.result == "delete", r.c.status == "Reversed",
                            r.c.version == version)
    items = []
    for row in c.execute(query.limit(31)):
        d = row.details
        previous, entry = d["before"], d["after"]
        action = row.result
        if action == "save":
            action = "Edited" if previous else "Added"
        elif action == "delete":
            action = "Deleted"
        elif action == "restore":
            action = "Restored"
        elif action == "waive":
            action = "Fee waived"
        label = row.member_label or entry.get("label", "")
        items.append({
            "activityId": row.id,
            "id": entry["id"], "kind": entry["kind"], "label": label,
            "action": action, "at": row.at, "actor": row.name, "version": d["version"],
            "before": None if action == "Restored" else previous.get("amount"),
            "after": entry["waived"] if action == "Fee waived" else (
                None if d.get("reversed") else entry.get("amount")
            ),
            "backup": row.id if action == "Deleted" and row.status == "Reversed"
                      and row.current_version == d["version"] else None,
        })
    return {"items": items[:30], "more": len(items) > 30}


def notify_report(c, revision):
    # The dashboard also polls. A failed broadcast must not roll back the ledger.
    try:
        with c.begin_nested():
            if not c.scalar(
                sa.text(
                    "select exists (select 1 from pg_namespace where nspname = 'realtime' "
                    "and has_schema_privilege(oid, 'USAGE'))"
                )
            ):
                return
            if c.scalar(
                sa.text(
                    "select to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null"
                )
            ):
                c.execute(
                    sa.text(
                        "select realtime.send(jsonb_build_object('revision', cast(:rev as bigint)), 'changed', 'kawadanga-report', false)"
                    ),
                    {"rev": revision},
                )
    except sa.exc.DBAPIError as error:
        if error.connection_invalidated:
            raise
        logging.getLogger(__name__).warning(
            "Jalsa broadcast failed, using polling (SQLSTATE %s)",
            getattr(error.orig, "sqlstate", None),
        )


# Separate from personal PINs and the committee workspace. Missing means enabled
# for installations that predate the site switch.
SITE_SWITCH = "kawadanga-site"


def site_enabled(c):
    row = db.one(c, db.security, id=SITE_SWITCH)
    return row is None or row["digest"] == "enabled"


def set_site_enabled(c, enabled):
    require(type(enabled) is bool)
    if enabled == site_enabled(c):
        return
    setting = db.one(c, db.security, id=SITE_SWITCH)
    values = dict(digest="enabled" if enabled else "disabled",
                  revision=setting["revision"] + 1 if setting else 1)
    if setting:
        c.execute(db.security.update().filter_by(id=SITE_SWITCH).values(**values))
    else:
        c.execute(db.security.insert().values(id=SITE_SWITCH, **values))


def reset_book(c, revision, undo):
    """Archive a single cashbook under the global write lock. Never purge rows."""
    event = db.one(c, db.events, id=EVENT)
    require(event and type(revision) is int and revision == event["revision"],
            "Refresh and review the current report.", 409)
    last = dict(event["last"] or {})
    marker = last.get("cashbookReset")
    rows = db.records
    scope = rows.c.event == EVENT
    active = sa.and_(scope, rows.c.status.in_(["Published", "Reversed"]))
    if undo:
        require(marker and marker["revision"] == revision and
                not c.execute(sa.select(rows.c.id).where(active).limit(1)).first(),
                "Restore requires an unchanged empty report.", 409)
        batch = revision
    else:
        require(c.execute(sa.select(rows.c.id).where(scope, rows.c.status == "Published")
                          .limit(1)).first(), "No entries to reset.", 409)
        batch = revision + 1
    count = 0
    for status in ("Published", "Reversed"):
        archived = f"Archived:{batch}:{status}"
        before, after = (archived, status) if undo else (status, archived)
        count += c.execute(rows.update().where(scope, rows.c.status == before)
                           .values(status=after)).rowcount
    if undo:
        require(count == marker["count"], "Archive incomplete.", 409)
        del last["cashbookReset"]
    else:
        last["cashbookReset"] = {"revision": batch, "count": count}
    c.execute(db.events.update().filter_by(id=EVENT).values(revision=revision + 1, last=last))
    if c.dialect.name == "postgresql":
        notify_report(c, revision + 1)
    return count
