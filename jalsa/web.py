"""Jalsa routes. Every private operation checks the current event grant."""

import base64
import hashlib
import hmac
import io
import os
import re
import secrets
import time

import sqlalchemy as sa
from flask import (
    Blueprint,
    Response,
    abort,
    current_app,
    g,
    jsonify,
    render_template,
    request,
    send_file,
    session,
)
from PIL import Image
from werkzeug.exceptions import BadRequest

import security

from . import accounts, expense_ai, kawadanga
from . import personal_sync as ps
from . import store as db
from .ledger import (
    ADMIN,
    COLLECTOR,
    FIELDS,
    MEMBER,
    OPTIONS,
    ROLES,
    SECTIONS,
    TREASURER,
    Problem,
    actions,
    calculate,
    require,
    valid_id,
    validate,
)
from .sync import guard, publish, save

bp = Blueprint("jalsa", __name__, url_prefix="/jalsa-management")


def database():
    url = current_app.config.get("JALSA_DATABASE_URL") or os.getenv(
        "JALSA_DATABASE_URL"
    )
    require(url, "Jalsa database is not configured yet.", 503)
    try:
        return db.engine(url)
    except ValueError:
        raise Problem("Invalid database configuration", 503) from None


def site_availability(write=False):
    try:
        with db.transaction(database(), write) as c:
            if write:
                kawadanga.set_site_enabled(c, request.get_json().get("enabled"))
            result = jsonify(enabled=kawadanga.site_enabled(c))
    except Problem as exc:
        return issue(exc)
    except sa.exc.SQLAlchemyError as exc:
        return unavailable(exc)
    result.headers["Cache-Control"] = "no-store"
    return result


def require_enabled(c):
    require(kawadanga.site_enabled(c), "Kawadanga Jalsa is disabled.", 403)


@bp.after_request
def protect(response):
    response.headers.update(
        {
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
            "Referrer-Policy": "no-referrer",
        }
    )
    return response


@bp.errorhandler(Problem)
def issue(error):
    return jsonify(error=str(error)), error.status


@bp.errorhandler(sa.exc.SQLAlchemyError)
def unavailable(error):
    current_app.logger.error("Jalsa database failure: %s", type(error).__name__)
    return jsonify(
        error="Database unavailable. Refresh and check drafts before retrying."
    ), 503


@bp.before_request
def authenticate():
    if request.endpoint in ("jalsa.public", "jalsa.verify"):
        return
    if os.getenv("VERCEL") and not request.is_secure:
        raise Problem("HTTPS required", 403)
    if request.method == "POST":
        require(
            request.is_json and (request.content_length or 0) <= 3500000,
            "Use JSON up to 3.5 MB",
            415,
        )
        g.b = request.get_json()
        require(isinstance(g.b, dict))

    if request.endpoint in (
        "jalsa.signin",
        "jalsa.logout",
        "jalsa.dashboard",
        "jalsa.app_worker",
        "jalsa.report_feed",
        "jalsa.authorize_report",
        "jalsa.sync_report",
        "jalsa.describe_expense",
        "jalsa.cashbook_history",
        "jalsa.sync_admin",
        "jalsa.cashbook_reset",
        "jalsa.cashbook_activity",
        "jalsa.delete_activity",
        "jalsa.authorize_activity",
        "jalsa.report_receipt",
    ):
        return
    g.u = session.get("jalsa_user")
    if not g.u or not 0 <= time.time() - session.get("jalsa_signed_at", 0) < 7200:
        if request.endpoint == "jalsa.home":
            return render_template("jalsa/login.html")
        raise Problem("Sign in again", 401)


@bp.post("/login")
def signin():
    require(
        not security.limited(
            ("jalsa-login", request.remote_addr), maximum=30, window=60
        ),
        "Try later",
        429,
    )
    email, password, token = (g.b.get(k, "") for k in ("email", "password", "token"))
    require(
        all(isinstance(v, str) for v in (email, password, token))
        and 3 <= len(email) <= 320
        and 12 <= len(password) <= 128
        and len(token) <= 64,
        "Use an email and a 12–128 character password.",
    )
    with db.transaction(database(), True) as c:
        user = accounts.login(c, email.strip().lower(), password, token.strip())
    require(
        user,
        "Check your login or setup code. After five failed attempts, wait 15 minutes.",
        403,
    )
    close_report()
    session.update(
        jalsa_user=user,
        jalsa_signed_at=int(time.time()),
        csrf_token=secrets.token_urlsafe(32),
    )
    return {"ok": True}


@bp.post("/logout")
def logout():
    close_report()
    session.pop("jalsa_user", None)
    session.pop("jalsa_signed_at", None)
    session["csrf_token"] = secrets.token_urlsafe(32)
    return {"ok": True}


def access(c, e):
    require(valid_id(e), "Event unavailable", 404)
    user = db.one(c, db.users, event=e, uid=g.u["id"])
    require(user, "Event access denied", 403)
    return db.one(c, db.events, id=e), user


@bp.get("")
def dashboard():
    if current_app.config.get("JALSA_DATABASE_URL") or os.getenv("JALSA_DATABASE_URL"):
        with db.transaction(database()) as c:
            if not kawadanga.site_enabled(c):
                return "Kawadanga Jalsa is temporarily unavailable.", 404
    return render_template(
        "jalsa/dashboard.html",
        categories=kawadanga.CATEGORIES,
        methods=kawadanga.METHODS,
        postal=os.getenv("KAWADANGA_POSTAL", ""),
    )


@bp.get("/sw.js")
def app_worker():
    response = current_app.send_static_file("js/kawadanga-sw.js")
    # The dashboard URL has no trailing slash.
    response.headers["Service-Worker-Allowed"] = "/jalsa-management"
    return response


@bp.get("/committee")
def home():
    with db.transaction(database()) as c:
        choices = [
            {
                "id": r["event"],
                "name": db.one(c, db.events, id=r["event"])["data"]["name"],
            }
            for r in db.rows(c, db.users, uid=g.u["id"])
        ]
    return render_template("jalsa/home.html", choices=choices), 200 if choices else 403


def channel(e, uid):
    return hashlib.sha256((e + ":" + uid).encode()).hexdigest()


def revision(c, e, user):
    # Only the draft owner can observe a draft changing, even via the stream.
    tags = sorted(
        c.scalars(sa.select(db.drafts.c.tag).filter_by(event=e, owner=user["uid"]))
    )
    data = [
        c.scalar(sa.select(db.events.c.revision).filter_by(id=e)),
        user["role"],
        user["sync"],
        user["member"],
        tags,
    ]
    if user["role"] == ADMIN:
        data.append(
            sorted(
                (
                    row["email"],
                    row["role"],
                    row["sync"],
                    row["member"],
                    row["uid"],
                    row["expires"],
                )
                for row in db.rows(c, db.users, event=e)
            )
        )
    return hashlib.sha256(repr(data).encode()).hexdigest()


@bp.get("/<e>/updates")
def updates(e):
    # Only send invalidations. No names, amounts, tokens or records on the stream.
    engine = database()
    prior = request.args.get("version")
    with db.transaction(engine) as c:
        _, user = access(c, e)
        same = revision(c, e, user) == prior

    def stream():
        yield "retry: 2000\n\n"
        if same and engine.dialect.name == "postgresql":
            with engine.connect().execution_options(
                isolation_level="AUTOCOMMIT"
            ) as conn:
                conn.exec_driver_sql("LISTEN jalsa_updates")
                with db.transaction(engine) as c:
                    current = db.one(c, db.users, event=e, uid=user["uid"])
                    if current and revision(c, e, current) == prior:
                        wait = True
                    else:
                        wait = False
                if wait:
                    for n in conn.connection.driver_connection.notifies(timeout=18):
                        if n.payload in (e, channel(e, user["uid"])):
                            break
                    else:
                        return
        elif same:
            return
        yield "data: refresh\n\n"

    return Response(
        stream(), mimetype="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


def notify(c, e):
    if c.dialect.name == "postgresql":
        c.execute(sa.text("SELECT pg_notify('jalsa_updates',:event)"), {"event": e})


def visible(c, e, user):
    records = db.rows(c, db.records, event=e)
    summary = calculate(records)
    if user["role"] == COLLECTOR:
        records = [
            r
            for r in records
            if r["owner"] == user["uid"] and r["module"] in ROLES[COLLECTOR]
        ]
        # Include refunds of this collector's donations without disclosing the refund notes.
        ids = {r["id"] for r in records}
        refunds = [
            r
            for r in db.rows(c, db.records, event=e, module="refund")
            if r["data"].get("source") in ids
        ]
        summary = calculate(records + refunds)
    if user["role"] == MEMBER:
        member = user["member"]
        records = [
            r
            for r in records
            if member
            and (
                r["id"] == member
                or r["data"].get("member") == member
                or (r["module"] == "task" and r["data"].get("assignee") == member)
            )
        ]
        summary = {
            "totals": summary["totals"],
            "members": {k: v for k, v in summary["members"].items() if k == member},
        }
    return records, summary


@bp.get("/<e>/state")
def state(e):
    with db.transaction(database()) as c:
        event, user = access(c, e)
        role = user["role"]
        records, summary = visible(c, e, user)
        for r in records:
            r["actions"] = actions(r, user, g.u["id"], event["data"])
        admin = role == ADMIN
        key = hmac.digest(
            current_app.secret_key.encode(),
            ("jalsa-offline:" + e + ":" + g.u["id"]).encode(),
            "sha256",
        )
        if not admin:
            event["data"] = {
                k: v
                for k, v in event["data"].items()
                if k
                in (
                    "name",
                    "assamese",
                    "committee",
                    "fee",
                    "location",
                    "date",
                    "venue",
                    "payee",
                    "upi",
                    "archived",
                )
            }
        return jsonify(
            event=event,
            version=revision(c, e, user),
            user=user,
            roles=list(ROLES),
            summary=summary,
            records=records,
            drafts=db.rows(c, db.drafts, event=e, owner=g.u["id"]),
            fields={k: FIELDS[k] for k in ROLES[role]},
            options=OPTIONS,
            sections=SECTIONS,
            offline=base64.b64encode(key).decode(),
            users=db.rows(c, db.users, event=e) if admin else [],
        )


@bp.get("/<e>/history")
def history(e):
    with db.transaction(database()) as c:
        _, user = access(c, e)
        require(user["role"] == ADMIN, "Access denied", 403)
        return jsonify(
            [
                dict(x)
                for x in c.execute(
                    sa.select(db.audit)
                    .filter_by(event=e)
                    .order_by(db.audit.c.at.desc())
                ).mappings()
            ]
        )


def manage(c, event, user, b, op):
    require(user["role"] == ADMIN, "Access denied", 403)
    e = event["id"]
    if op == "new-event":
        data = b.get("data")
        validate("settings", data)
        require(
            set(data) <= {"name", "fee", "sections"} and not data.get("sections"),
            "Publish sections through sync",
        )
        new = db.create_event(c, data, g.u)
        if b.get("copy"):
            for r in db.rows(c, db.records, event=e, module="member"):
                d = {
                    k: v
                    for k, v in r["data"].items()
                    if k in ("name", "assamese", "designation", "responsibility")
                }
                d["amount"] = data["fee"]
                save(
                    c,
                    db.one(c, db.events, id=new),
                    user,
                    g.u["id"],
                    {
                        "id": db.ident(),
                        "payload": {
                            "module": "member",
                            "action": "create",
                            "version": 0,
                            "data": d,
                        },
                    },
                )
        return {"event": new}
    email = b.get("email")
    require(
        isinstance(email, str)
        and re.fullmatch(r"[^@\s]+@[^@\s]+", email)
        and len(email) <= 320,
        "Check email",
    )
    email = email.lower()
    old = db.one(c, db.users, event=e, email=email)
    require(email != user["email"], "Cannot change your own access")
    token = None
    if old:
        c.execute(db.users.delete().filter_by(event=e, email=email))
    if op == "invite":
        role = b.get("role")
        member = b.get("member") or None
        require(isinstance(role, str) and role in ROLES and type(b.get("sync")) is bool)
        if role == MEMBER:
            require(
                valid_id(member)
                and db.one(c, db.records, id=member, module="member", event=e),
                "Select member",
            )
        else:
            member = None
        db.invite(c, e, email, role, b["sync"] and role != MEMBER, member)
        if old and old["uid"]:
            c.execute(
                db.users.update().filter_by(event=e, email=email).values(uid=old["uid"])
            )
        else:
            token = accounts.provision(c, e, email)
    db.log(
        c,
        e,
        g.u,
        op,
        {"previous": old, "updated": db.one(c, db.users, event=e, email=email)},
    )
    return {"ok": True, "activation": token}


@bp.post("/<e>/<op>")
def write(e, op):
    b = g.b
    with db.transaction(database(), True) as c:
        event, user = access(c, e)
        uid = g.u["id"]
        if op == "draft":
            result = save(c, event, user, uid, b)
            notify(c, channel(e, uid))
            return result
        if op == "discard":
            require(valid_id(b.get("id")) and valid_id(b.get("tag")))
            require(
                c.execute(
                    db.drafts.delete().filter_by(
                        event=e, owner=uid, id=b["id"], tag=b["tag"]
                    )
                ).rowcount,
                "Draft changed",
                409,
            )
            notify(c, channel(e, uid))
            return {"ok": True}
        if op == "upload":
            return upload(c, e, user, b)
        if op in ("invite", "revoke", "new-event"):
            result = manage(c, event, user, b, op)
            notify(c, e)
            return result
        require(op in ("rotate", "sync"), "Unknown operation", 404)
        pending = db.rows(c, db.drafts, event=e, owner=uid)
        try:
            require(
                user["sync"] and (op == "sync" or user["role"] == ADMIN),
                "Authorization denied",
                403,
            )
            if op == "rotate":
                require(isinstance(b.get("new"), str))
            guard(c, uid, b.get("code"), b.get("new") if op == "rotate" else None)
            if op == "rotate":
                db.log(c, e, g.u, "Code rotated")
                return {"ok": True}
            with c.begin_nested():
                result = publish(c, event, user, g.u, b)
                if not result.get("replayed"):
                    notify(c, e)
                return result
        except (Problem, sa.exc.IntegrityError) as ex:
            err = ex if isinstance(ex, Problem) else Problem("Record conflict", 409)
            db.log(
                c,
                e,
                g.u,
                "Conflict Detected" if err.status == 409 else "Synchronization Failed",
                error=op + ": " + str(err),
                modules=[d["payload"]["module"] for d in pending],
            )
            return jsonify(error=str(err)), err.status


def upload(c, e, user, b):
    require(any("file" in FIELDS[m] for m in ROLES[user["role"]]), "Access denied", 403)
    try:
        body = base64.b64decode(b["content"], validate=True)
        require(0 < len(body) <= 2500000, "File too large")
        if body.startswith(b"%PDF-") and b"%%EOF" in body[-1024:]:
            mime = "application/pdf"
        else:
            with Image.open(io.BytesIO(body), formats=("PNG", "JPEG")) as img:
                require(img.width * img.height <= 16000000, "Image too large")
                clean = io.BytesIO()
                img.convert("RGB").save(clean, "JPEG", quality=85)
                body = clean.getvalue()
                mime = "image/jpeg"
    except (
        ValueError,
        TypeError,
        OSError,
        KeyError,
        Image.DecompressionBombError,
        BadRequest,
    ):
        raise Problem("Use a PDF, JPEG or PNG")
    key = db.ident()
    c.execute(
        db.files.insert().values(id=key, event=e, owner=g.u["id"], mime=mime, body=body)
    )
    return {"id": key}


@bp.get("/<e>/file/<key>")
def file(e, key):
    with db.transaction(database()) as c:
        _, user = access(c, e)
        f = db.one(c, db.files, event=e, id=key)
        require(
            f
            and (
                f["owner"] == g.u["id"]
                or any(r["data"].get("file") == key for r in visible(c, e, user)[0])
            ),
            "File unavailable",
            404,
        )
        return send_file(
            io.BytesIO(f["body"]),
            as_attachment=True,
            mimetype="application/octet-stream",
            download_name=key + (".pdf" if f["mime"] == "application/pdf" else ".jpg"),
        )


@bp.get("/public")
def public():
    e = request.args.get("event", "")
    with db.transaction(database()) as c:
        event = db.one(c, db.events, id=e)
        if not event or not event["data"].get("sections"):
            abort(404)
        data = event["data"]
        records = db.rows(c, db.records, event=e)
        s = calculate(records)
        t = s["totals"]
        fields = {
            k: t[k]
            for k in ("membership", "donations", "income", "expenses", "balance")
        }
        fields.update(
            categories=s["categories"],
            progress=[t["expected"] - t["due"], t["expected"]],
            announcement=data.get("announcement", ""),
            donors=[
                r["data"]["name"]
                for r in records
                if r["module"] == "donation"
                and r["status"] == "Verified"
                and r["data"].get("consent")
                and not r["data"].get("anonymous")
            ],
        )
        return render_template(
            "jalsa/public.html",
            name=data["name"],
            last=event["last"],
            fields={k: fields[k] for k in data["sections"]},
        )


@bp.get("/verify/<token>")
def verify(token):
    with db.transaction(database()) as c:
        r = db.one(c, db.records, token=token, status="Verified")
        if not r:
            abort(404)
        s = calculate(db.rows(c, db.records, event=r["event"]))
        return render_template(
            "jalsa/public.html",
            name=r["receipt"],
            last={},
            fields={
                "verified": r["data"]["amount"],
                "refunded": s["refunded"].get(r["id"], 0),
            },
        )


@bp.app_template_filter("ist")
def timestamp(value):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    return datetime.fromtimestamp(value, ZoneInfo("Asia/Kolkata")).strftime(
        "%d/%m/%Y %H:%M IST"
    )


@bp.post("/<e>/import")
def import_members(e):
    import csv

    with db.transaction(database(), True) as c:
        event, user = access(c, e)
        text = g.b.get("text")
        require(isinstance(text, str) and len(text) < 100000)
        reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
        require(
            reader.fieldnames
            and "name" in reader.fieldnames
            and set(reader.fieldnames)
            <= set(FIELDS["member"]) - {"amount", "archived", "file"},
            "Check CSV headers",
        )
        count = 0
        existing = {
            r["data"]["name"].casefold()
            for r in db.rows(c, db.records, event=e, module="member")
        }
        existing.update(
            r["payload"]["data"]["name"].casefold()
            for r in db.rows(c, db.drafts, event=e, owner=g.u["id"])
            if r["payload"]["module"] == "member"
        )
        for row in reader:
            require(
                count < 100 and all(isinstance(v, str) for v in row.values()),
                "Use at most 100 complete rows",
            )
            d = {k: v.strip() for k, v in row.items()}
            require(
                d["name"].casefold() not in existing,
                "Duplicate member name. Check manually.",
                409,
            )
            existing.add(d["name"].casefold())
            d["amount"] = event["data"]["fee"]
            save(
                c,
                event,
                user,
                g.u["id"],
                {
                    "id": db.ident(),
                    "payload": {
                        "module": "member",
                        "action": "create",
                        "version": 0,
                        "data": d,
                    },
                },
            )
            count += 1
        require(count, "Empty CSV")
        notify(c, channel(e, g.u["id"]))
        return {"count": count}


@bp.post("/<e>/report/<fmt>")
def report(e, fmt):
    import csv

    from .reports import report_rows, workbook

    require(fmt in ("xlsx", "csv"))
    with db.transaction(database(), True) as c:
        _event, user = access(c, e)
        records, summary = visible(c, e, user)
        ids = g.b.get("ids")
        require(isinstance(ids, list) and all(valid_id(i) for i in ids))
        selected = set(ids)
        records = [r for r in records if r["id"] in selected]
        require(len(records) == len(selected), "Check report selection", 403)
        data = report_rows(records, summary)
        if fmt == "csv":
            buf = io.StringIO()
            csv.writer(buf).writerows(
                [
                    [
                        "'" + v
                        if isinstance(v, str)
                        and v.lstrip().startswith(("=", "+", "-", "@"))
                        else v
                        for v in row
                    ]
                    for row in data
                ]
            )
            out = io.BytesIO(buf.getvalue().encode("utf-8-sig"))
        else:
            out = workbook(data, summary, selected)
        db.log(c, e, g.u, "Report export", {"format": fmt, "records": len(records)})
        return send_file(out, as_attachment=True, download_name="jalsa." + fmt)


def report_user():
    if 0 <= time.time() - session.get("jalsa_signed_at", 0) < 7200:
        return session.get("jalsa_user")


def report_access(c, *, writing=False):
    """A dashboard PIN never grants access to the separate committee workspace."""
    require_enabled(c)
    access = session.get("kawadanga_access") or []
    if (
        len(access) == 4
        and access[1] > time.time()
        and access[2].startswith(("pin:", "personal:"))
        and hmac.compare_digest(access[0], request.headers.get("X-Jalsa-Sync", ""))
    ):
        data = ps.state(c)
        personal = (
            ps.actor(data, access[2][9:])
            if data and access[2].startswith("personal:")
            else None
        )
        if (data or access[2].startswith("personal:")) and not personal:
            require(not writing, "Turn on Data Sync again to publish.", 403)
            return "", None
        if access[3]:
            require(
                writing
                and isinstance(g.b.get("change"), dict)
                and g.b["change"].get("requestId") == access[3],
                "Different draft",
                403,
            )
            session.pop("kawadanga_access", None)
        user = report_user()
        if personal:
            # Keep private finance exports and legacy classification committee-only.
            committee_admin = (
                personal["id"] == ps.OWNER
                and user
                and kawadanga.permission(c, user) == ADMIN
            )
            return (ADMIN if committee_admin else TREASURER), personal
        if user and kawadanga.permission(c, user) == ADMIN:
            return ADMIN, user
        return TREASURER, {"id": access[2], "name": "Sync " + access[2][4:12]}
    require(not writing, "Turn on Data Sync again to publish.", 403)
    return "", None


@bp.get("/report-feed")
def report_feed():
    with db.transaction(database()) as c:
        role, user = report_access(c)
        return jsonify(kawadanga.feed(c, role, user))


@bp.get("/receipt/<key>")
def report_receipt(key):
    with db.transaction(database()) as c:
        require_enabled(c)
        expense_id = request.args.get("expense")
        if expense_id is not None:
            # Only the current bill of a published expense is public.
            require(valid_id(expense_id), "Receipt unavailable", 404)
            expense = db.one(
                c,
                db.records,
                id="kj-" + expense_id,
                event=kawadanga.EVENT,
                status="Published",
            )
            require(
                expense
                and expense["data"].get("kind") == "Expense"
                and expense["data"].get("bill") == key,
                "Receipt unavailable",
                404,
            )
        else:
            require(report_access(c)[0], "Access denied", 403)
        row = db.one(c, db.files, id=key, event=kawadanga.EVENT)
        require(row, "Receipt unavailable", 404)
        return send_file(
            io.BytesIO(row["body"]), mimetype="image/jpeg", download_name="receipt.jpg"
        )


def close_report():
    session.pop("activity_access", None)
    access = session.pop("kawadanga_access", None)
    if access and access[2].startswith("personal:"):
        with db.transaction(database(), True) as c:
            data = ps.state(c)
            if data:
                ps.close(c, data, access[2][9:], "Signed out")


@bp.post("/report-authorize")
def authorize_report():
    close_report()
    code = g.b.get("code")
    if code is None:
        return {"ok": True}
    publish_id = g.b.get("publishId")
    require(publish_id is None or valid_id(publish_id))
    address = hashlib.sha256((request.remote_addr or "unknown").encode()).hexdigest()
    device = session.setdefault("cashbook_device", "pin:" + db.ident())
    # Single-draft approvals keep their shorter window.
    expiry = int(time.time()) + (15 * 60 if publish_id else 60 * 60)
    with db.transaction(database(), True) as c:
        require_enabled(c)
        data = ps.state(c)
        if data:
            agent = next(
                (
                    a
                    for a in (
                        "iPhone",
                        "iPad",
                        "Android",
                        "Windows",
                        "Macintosh",
                        "Linux",
                    )
                    if a in request.user_agent.string
                ),
                "Browser",
            )
            sid = ps.login(
                c, data, "ip:" + address, code, device, agent, expiry, bool(publish_id)
            )
            accepted = bool(sid)
            actor = "personal:" + (sid or "")
        else:
            expected = os.environ.get("KAWADANGA_PIN_HASH", "")
            require(expected.startswith("scrypt:"), "Sync is not configured.", 503)
            accepted = kawadanga.authorize(c, "ip:" + address, code, expected)
            actor = device
    require(accepted, "Incorrect code. Drafts are still on this device.", 403)
    token = secrets.token_urlsafe(32)
    session["kawadanga_access"] = [token, expiry, actor, publish_id]
    return {"token": token, "seconds": expiry - int(time.time())}


def verify_activity_password(*, history=False):
    # Commit failed attempts before returning a password error.
    with db.transaction(database(), True) as c:
        role, user = report_access(c)
        require(role, "Enable Data Sync", 403)
        if "sessionId" in user:
            require(
                user["id"] == ps.OWNER or (not history and "waive" in user["rights"]),
                "Permission denied.",
                403,
            )
        expected = os.environ.get("KAWADANGA_ACTIVITY_HASH", "")
        require(
            expected.startswith("scrypt:"), "Activity password is not configured.", 503
        )
        address = hashlib.sha256(
            (request.remote_addr or "unknown").encode()
        ).hexdigest()
        accepted = kawadanga.authorize(
            c, "activity:" + address, g.b.get("password"), expected, activity=True
        )
        if not accepted and "sessionId" in user:
            ps.audit(c, user, "Failed password")
    require(accepted, "Incorrect activity password.", 403)


@bp.post("/activity-authorize")
def authorize_activity():
    verify_activity_password(history=True)
    token = secrets.token_urlsafe(32)
    sync, expiry = session["kawadanga_access"][:2]
    session["activity_access"] = [
        sync,
        hashlib.sha256(token.encode()).hexdigest(),
        min(expiry, int(time.time()) + 300),
    ]
    return {"token": token}


def require_activity(c):
    role, user = report_access(c)
    require(role, "Access denied", 403)
    require(
        "sessionId" not in user or user["id"] == ps.OWNER, "Permission denied.", 403
    )
    grant = session.get("activity_access")
    supplied = request.headers.get("X-Jalsa-Activity", "")
    require(
        grant
        and grant[0] == session["kawadanga_access"][0]
        and grant[2] > time.time()
        and hmac.compare_digest(
            grant[1], hashlib.sha256(supplied.encode()).hexdigest()
        ),
        "Unlock activity history.",
        403,
    )
    return user


@bp.route("/cashbook-access", methods=["GET", "POST"])
def sync_admin():
    writing = request.method == "POST"
    with db.transaction(database(), writing) as c:
        owner = require_activity(c)
        require(owner["id"] == ps.OWNER and "sessionId" in owner, "Owner only.", 403)
        if writing:
            ps.manage(c, owner, g.b)
            return {"ok": True}
        event = db.one(c, db.events, id=kawadanga.EVENT)
        marker = ((event or {}).get("last") or {}).get("cashbookReset")
        undo = bool(marker and marker["revision"] == event["revision"])
        return jsonify(**ps.review(c), canUndoReset=undo)


@bp.post("/cashbook-reset")
def cashbook_reset():
    action = g.b.get("confirmation")
    require(action in ("RESET", "RESTORE"), "Confirmation required.")
    # An unlocked history panel alone must never authorise a reset.
    with db.transaction(database(), True) as c:
        owner = require_activity(c)
        require(owner["id"] == ps.OWNER and "sessionId" in owner, "Owner only.", 403)
        expected = os.getenv("KAWADANGA_ACTIVITY_HASH", "")
        require(expected.startswith("scrypt:"), "Special password is not configured.", 503)
        accepted = kawadanga.authorize(
            c, "reset:owner", g.b.get("password"), expected, activity=True
        )
        if accepted:
            undo = action == "RESTORE"
            count = kawadanga.reset_book(c, g.b.get("revision"), undo)
            ps.audit(c, owner, "Reset undone" if undo else "Cashbook reset", count=count)
            result = kawadanga.feed(c, report_access(c)[0], owner)
        else:
            ps.audit(c, owner, "Failed password")
    # Keep failed attempts committed for the rate limiter.
    require(accepted, "Incorrect special password.", 403)
    return jsonify(result)


@bp.post("/expense-description")
def describe_expense():
    require((request.content_length or 0) <= 8192)
    with db.transaction(database()) as c:
        role, user = report_access(c)
        require(role in (ADMIN, TREASURER), "Enable Data Sync", 403)
    require(
        not security.limited(("expense-ai", user["id"]), maximum=10, window=60),
        "Try later",
        429,
    )
    return jsonify(expense_ai.generate(g.b))


@bp.post("/report-sync")
def sync_report():
    change = g.b.get("change")
    waiver = isinstance(change, dict) and change.get("op") == "waive"
    if waiver:
        # Require a fresh password for each approval, without unlocking history.
        verify_activity_password()
    with db.transaction(database(), True) as c:
        role, user = report_access(c, writing=True)
        if isinstance(change, dict) and change.get("op") == "restore":
            require_activity(c)
        kawadanga.save(c, change, user, role, waiver_authorized=waiver)
        if "kawadanga_access" not in session:
            if "sessionId" in user:
                ps.close(c, ps.state(c), user["sessionId"], "Published once")
            return jsonify(kawadanga.feed(c))
        return jsonify(kawadanga.feed(c, role, user))


@bp.post("/cashbook-activity/delete")
def delete_activity():
    # Remove from both history views without destroying recovery snapshots.
    with db.transaction(database(), True) as c:
        user = require_activity(c)
        key = g.b.get("activityId")
        require(valid_id(key))
        query = (
            sa.select(db.audit.c.id)
            .filter_by(id=key, event=kawadanga.EVENT)
            .where(
                db.audit.c.details["version"].as_integer().is_not(None),
                kawadanga.visible_activity(),
            )
        )
        require(c.execute(query).first(), "Activity unavailable", 404)
        db.log(
            c,
            kawadanga.EVENT,
            user,
            "RemoveActivity",
            {"removedActivity": key, "sessionId": user.get("sessionId", "")},
        )
    return {"ok": True}


@bp.get("/cashbook-activity")
def cashbook_activity():
    with db.transaction(database()) as c:
        require_activity(c)
        before = request.args.get("before", type=int)
        require(before is None or 0 < before < 2**63)
        return kawadanga.activity(c, before, request.args.get("deleted") == "1")


@bp.get("/cashbook-history/<key>")
def cashbook_history(key):
    require(valid_id(key))
    with db.transaction(database()) as c:
        require_activity(c)
        query = (
            sa.select(db.audit)
            .filter_by(event=kawadanga.EVENT)
            .where(db.audit.c.details["after"]["id"].as_string() == key)
            .where(kawadanga.visible_activity())
            .order_by(db.audit.c.at.desc())
        )
        return {
            "items": [
                {
                    "at": row.at,
                    "action": row.result,
                    "actor": row.name,
                    "before": row.details["before"].get("amount"),
                    "after": None
                    if row.details.get("reversed")
                    else row.details["after"].get("amount"),
                }
                for row in c.execute(query)
            ]
        }
