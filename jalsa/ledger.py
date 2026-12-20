"""Integer paise throughout. Transactions are immutable after submission."""

import re
from datetime import date

ADMIN = "Super Admin"
TREASURER = "Treasurer"
COLLECTOR = "Donation Collector"
MEMBER = "Committee Member"
PRESIDENT = "President"
SECRETARY = "Secretary"
CASH = "Cash"
METHODS = ["Cash", "UPI", "Bank transfer", "Cheque", "Other"]
SECTIONS = [
    "membership",
    "donations",
    "income",
    "expenses",
    "balance",
    "categories",
    "progress",
    "announcement",
    "donors",
]
MONEY = {
    "fee",
    "donation",
    "income",
    "payment",
    "handover",
    "refund",
    "adjustment",
    "opening",
    "transfer",
}
REVIEW = {"expense", "waiver", "adjustment", "refund", "opening"}
EDIT = {
    "member",
    "meeting",
    "task",
    "document",
    "budget",
    "pledge",
    "in_kind",
    "collector",
}
FIELD_NAMES = {
    "member": "name assamese mobile address designation date amount notes archived responsibility file",
    "collector": "name area notes",
    "fee": "member amount date method reference notes file",
    "donation": "name father village mobile category amount date method reference anonymous consent notes file",
    "pledge": "name village amount date notes",
    "in_kind": "name category date notes",
    "income": "name category amount date method reference notes file",
    "expense": "name category vendor mobile amount date invoice responsible notes file",
    "payment": "source amount date method reference notes file",
    "waiver": "member amount date notes",
    "budget": "category amount notes",
    "opening": "name amount date method notes",
    "adjustment": "name direction amount date method notes",
    "refund": "source amount date notes file",
    "handover": "amount date notes file",
    "transfer": "method destination amount date notes",
    "meeting": "name date agenda attendance resolutions notes",
    "task": "name assignee date stage notes",
    "document": "name category date stage file notes",
    "settings": "name assamese committee location club venue date speakers fee sections announcement archived limit payee upi",
}
FIELDS = {k: v.split() for k, v in FIELD_NAMES.items()}
ROLES = {
    ADMIN: list(FIELDS),
    TREASURER: sorted(
        MONEY | {"pledge", "in_kind", "expense", "budget", "waiver", "document"}
    ),
    SECRETARY: ["member", "meeting", "task", "document", "collector"],
    PRESIDENT: [],
    COLLECTOR: ["donation", "handover", "pledge", "in_kind"],
    MEMBER: [],
}
OPTIONS = {
    "method": METHODS,
    "destination": METHODS,
    "direction": ["Credit", "Debit"],
    "stage": ["Pending", "In Progress", "Completed", "Cancelled"],
}
FLAGS = {"anonymous", "consent", "archived"}
AMOUNTS = {"amount", "fee", "limit"}


class Problem(Exception):
    def __init__(self, msg, status=400):
        super().__init__(msg)
        self.status = status


def require(condition, msg="Invalid record", status=400):
    if not condition:
        raise Problem(msg, status)


def valid_id(v):
    return isinstance(v, str) and bool(re.fullmatch("[a-f0-9]{32}", v))


def validate(m, d):
    require(
        isinstance(d, dict) and m in FIELDS and set(d) <= set(FIELDS[m]),
        "Unexpected fields",
    )
    for k, v in d.items():
        if k in AMOUNTS:
            require(type(v) is int and 0 <= v <= 10**12, "Use integer paise")
        elif k in FLAGS:
            require(type(v) is bool)
        elif k == "sections":
            require(isinstance(v, list) and all(s in SECTIONS for s in v))
        else:
            require(
                isinstance(v, str)
                and len(v) <= (1500 if k in ("notes", "agenda", "resolutions") else 200)
                and v == v.strip()
                and "\x00" not in v,
                "Check text or length",
            )
            if k in OPTIONS:
                require(v in OPTIONS[k])
            if k == "date" and v:
                try:
                    require(date.fromisoformat(v).isoformat() == v, "Use YYYY-MM-DD")
                except ValueError:
                    raise Problem("Invalid date")
            if k in ("member", "source", "file") and v:
                require(valid_id(v))
    for k in set(FIELDS[m]) & {
        "name",
        "amount",
        "fee",
        "member",
        "source",
        "method",
        "direction",
        "destination",
        "stage",
    }:
        require(
            d.get(k) or (k == "fee" or (k == "amount" and m == "member")) and k in d,
            "Required field: " + k,
        )
    if "date" in FIELDS[m] and m not in ("settings", "member"):
        require(d.get("date"), "Date required")
    if m in ("budget", "expense", "document"):
        require(d.get("category"), "Category required")
    if m == "member":
        require(d["amount"] > 0, "Use an approved waiver for a zero fee")
    if m == "document":
        require(d.get("file"), "Attach a document")
    if m in ("waiver", "adjustment", "refund", "opening"):
        require(d.get("notes"), "Reason required")
    if m == "transfer":
        require(
            account(d["method"]) != account(d["destination"]),
            "Choose two different accounts",
        )
    if m in MONEY and d.get("method") not in (None, CASH) and "reference" in FIELDS[m]:
        require(d.get("reference"), "Transaction reference required")
    if d.get("upi"):
        require(
            re.fullmatch(r"[\w.\-]+@[\w.\-]+", d["upi"]) and d.get("payee"),
            "Check UPI settings",
        )


def account(method):
    return {"UPI": "Bank", "Bank transfer": "Bank", "Cheque": "Bank"}.get(
        method, method
    )


def actions(r, user, uid, event):
    role = user["role"]
    if r["owner"] == uid or not user["sync"]:
        return []
    if (
        r["status"] == "Pending approval"
        and role in (ADMIN, PRESIDENT)
        and (
            role == ADMIN
            or not event.get("limit")
            or r["data"]["amount"] <= event["limit"]
        )
    ):
        return ["approve", "reject"]
    if r["status"] == "Pending verification" and role in (ADMIN, TREASURER):
        return ["verify", "reject"]
    return []


def initial(m):
    if m in REVIEW:
        return "Pending approval"
    if m in MONEY:
        return "Pending verification"
    return "Active"


def calculate(records):
    """Rebuild projections from source records, checking aggregate constraints."""
    rmap = {r["id"]: r for r in records}
    members = {}
    vendors = {}
    categories: dict = {}
    budget: dict = {}
    accounts: dict = {}
    collectors: dict = {}
    daily: dict = {}
    donor = set()
    refunded: dict = {}
    for r in records:
        m, d, rid = r["module"], r["data"], r["id"]
        if m == "member":
            members[rid] = {
                "name": d["name"],
                "fee": d["amount"],
                "paid": 0,
                "waived": 0,
                "archived": d.get("archived", False),
            }
        if m == "expense" and r["status"] == "Approved":
            vendors[rid] = {"name": d["name"], "amount": d["amount"], "paid": 0}
        if m == "budget":
            cat = d["category"]
            require(
                cat.casefold() not in {x.casefold() for x in budget},
                "Duplicate budget category",
                409,
            )
            budget[cat] = d["amount"]
        if m == "refund" and r["status"] == "Verified":
            src = d["source"]
            refunded[src] = refunded.get(src, 0) + d["amount"]
            require(
                refunded[src] <= rmap[src]["data"]["amount"],
                "Refund exceeds original payment",
                409,
            )
    totals = {
        "membership": 0,
        "donations": 0,
        "other": 0,
        "expenses": 0,
        "adjustments": 0,
        "opening": 0,
    }
    ledger = []

    def post(a, n):
        accounts[a] = accounts.get(a, 0) + n

    for r in sorted(records, key=lambda r: r["data"].get("date", "")):
        m, d = r["module"], r["data"]
        if m == "waiver" and r["status"] == "Approved":
            members[d["member"]]["waived"] += d["amount"]
        if r["status"] != "Verified":
            continue
        source = rmap[d["source"]] if m == "refund" else r
        kind = source["module"]
        item = source["data"]
        n = d["amount"] * (-1 if m == "refund" else 1)
        method = item.get("method", CASH)
        a = account(method)
        delta = n
        owner = source["owner"]
        if kind == "fee":
            members[item["member"]]["paid"] += n
            totals["membership"] += n
        elif kind == "donation":
            totals["donations"] += n
            if item["amount"] > refunded.get(source["id"], 0):
                donor.add(
                    (item["name"], item.get("village", ""), item.get("mobile", ""))
                )
            bucket = collectors.setdefault(
                owner, {"cash": 0, "online": 0, "submitted": 0}
            )
            bucket["cash" if method == CASH else "online"] += n
        elif kind == "income":
            totals["other"] += n
        elif kind == "payment":
            vendors[item["source"]]["paid"] += n
            cat = rmap[item["source"]]["data"]["category"]
            categories[cat] = categories.get(cat, 0) + n
            totals["expenses"] += n
            delta = -n
        elif kind == "opening":
            totals["opening"] += n
        elif kind == "adjustment":
            delta = n if item["direction"] == "Credit" else -n
            totals["adjustments"] += delta
        elif kind == "handover":
            collectors.setdefault(owner, {"cash": 0, "online": 0, "submitted": 0})[
                "submitted"
            ] += n
            delta = 0
        elif kind == "transfer":
            post(a, -n)
            post(account(item["destination"]), n)
            delta = 0
        else:
            raise Problem("Unknown ledger entry")
        post(a, delta)
        day = d["date"]
        daily[day] = daily.get(day, 0) + delta
        expense = rmap[item["source"]]["data"] if kind == "payment" else {}
        ledger.append(
            {
                "id": r["id"],
                "date": day,
                "module": m,
                "method": method,
                "account": a,
                "change": delta,
                "kind": kind,
                "category": expense.get("category", ""),
                "vendor": expense.get("vendor", ""),
                "donor": item.get("name", "") if kind == "donation" else "",
                "village": item.get("village", "") if kind == "donation" else "",
                "collector": source["owner"],
                "member": item.get("member", ""),
                "destination": account(item["destination"])
                if kind == "transfer"
                else "",
                "amount": n,
                "receipt": r["receipt"],
            }
        )
    for v in members.values():
        v["due"] = v["fee"] - v["paid"] - v["waived"]
        require(v["due"] >= 0, "Payment or waiver exceeds membership due", 409)
        v["status"] = (
            ("Partially Paid" if v["paid"] else "Pending")
            if v["due"]
            else ("Waived" if v["waived"] else "Paid")
        )
    for v in vendors.values():
        v["due"] = v["amount"] - v["paid"]
        require(v["due"] >= 0, "Vendor payment exceeds amount due", 409)
    for v in collectors.values():
        v["held"] = v["cash"] - v["submitted"]
        require(
            v["held"] >= 0,
            "Handover exceeds cash held. Reconcile collector first.",
            409,
        )
    active = [v for v in members.values() if not v["archived"]]
    totals.update(
        expected=sum(v["fee"] for v in active),
        due=sum(v["due"] for v in active),
        members=len(active),
        paid=sum(v["due"] == 0 for v in active),
        partial=sum(v["status"] == "Partially Paid" for v in active),
        unpaid=sum(v["status"] == "Pending" for v in active),
        donors=len(donor),
        vendor_due=sum(v["due"] for v in vendors.values()),
        income=totals["membership"] + totals["donations"] + totals["other"],
        balance=sum(accounts.values()),
        cash=accounts.get(CASH, 0),
        bank=accounts.get("Bank", 0),
        budget=budget.get("Overall", sum(budget.values())),
    )
    totals["remaining"] = totals["budget"] - totals["expenses"]
    require(
        totals["balance"]
        == totals["income"]
        + totals["opening"]
        + totals["adjustments"]
        - totals["expenses"],
        "Ledger mismatch",
    )
    return {
        "totals": totals,
        "members": members,
        "vendors": vendors,
        "categories": categories,
        "budget": budget,
        "accounts": accounts,
        "collectors": collectors,
        "daily": daily,
        "ledger": ledger,
        "refunded": refunded,
    }
