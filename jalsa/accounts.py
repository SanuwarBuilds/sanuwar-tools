import hashlib
import hmac
import secrets
import time

from werkzeug.security import check_password_hash, generate_password_hash

from . import store as db
from .ledger import require


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def provision(c, event, email):
    account = db.one(c, db.accounts, id=email)
    if account and account["password_hash"]:
        c.execute(
            db.users.update()
            .filter_by(event=event, email=email)
            .values(uid=account["uid"])
        )
        return None
    token = secrets.token_hex(16)
    fields = {
        "activation": digest(token),
        "expires": int(time.time()) + 604800,
        "issuer": event,
    }
    if account:
        require(account["issuer"] == event, "Account activation pending elsewhere", 409)
        c.execute(db.accounts.update().filter_by(id=email).values(**fields))
    else:
        prior = db.one(c, db.users, event=event, email=email)
        c.execute(
            db.accounts.insert().values(
                id=email, uid=prior["uid"] or db.ident(), **fields
            )
        )
    return token


def login(c, email, password, token):
    now = int(time.time())
    key = "login:" + digest(email)
    state = db.one(c, db.limits, id=key)
    if state and state["until"] > now:
        return None
    account = db.one(c, db.accounts, id=email)
    ok = False
    if account and account["password_hash"]:
        ok = not token and check_password_hash(account["password_hash"], password)
    elif (
        account
        and token
        and account["expires"] > now
        and hmac.compare_digest(account["activation"], digest(token))
    ):
        grant = db.one(c, db.users, event=account["issuer"], email=email)
        if grant and (
            grant["uid"] == account["uid"]
            or not grant["uid"]
            and grant["expires"] > now
        ):
            c.execute(
                db.accounts.update()
                .filter_by(id=email)
                .values(
                    password_hash=generate_password_hash(password, method="scrypt"),
                    activation=None,
                    expires=0,
                )
            )
            c.execute(
                db.users.update()
                .filter_by(event=account["issuer"], email=email)
                .values(uid=account["uid"])
            )
            ok = True
    c.execute(db.limits.delete().filter_by(id=key))
    if not ok:
        if not state or now - state["start"] >= 900:
            state = {"id": key, "start": now, "attempts": 0, "until": 0}
        state["attempts"] += 1
        if state["attempts"] >= 5:
            state["until"] = now + 900
        c.execute(db.limits.insert().values(**state))
        return None
    user = {"id": account["uid"], "email": email, "name": email.split("@")[0]}
    for row in db.rows(c, db.users, uid=user["id"]):
        db.log(c, row["event"], user, "Account activated" if token else "Signed in")
    return user
