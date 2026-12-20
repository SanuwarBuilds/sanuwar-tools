import io
from collections import defaultdict
from datetime import date
from decimal import Decimal


def amount(n):
    return format(Decimal(n) / 100, ".2f") if n is not None else ""


def report_rows(records, s):
    ledger = {r["id"]: r for r in s.get("ledger", [])}
    rows = [
        [
            "ID",
            "Module",
            "Date",
            "Name",
            "Village",
            "Category",
            "Vendor",
            "Collector ID",
            "Method",
            "Reference",
            "Status",
            "Receipt",
            "Face value INR",
            "Net movement INR",
            "Due INR",
        ]
    ]
    for r in records:
        d = r["data"]
        i = r["id"]
        account = s["members"].get(i) or s.get("vendors", {}).get(i, {})
        rows.append(
            [
                i,
                r["module"],
                d.get("date", ""),
                d.get("name") or s["members"].get(d.get("member"), {}).get("name", ""),
                d.get("village", ""),
                d.get("category", ""),
                d.get("vendor", ""),
                r["owner"],
                d.get("method", ""),
                d.get("reference", ""),
                account.get("status", r["status"]),
                r["receipt"] or "",
                amount(d.get("amount")),
                amount(ledger.get(i, {}).get("change")),
                amount(account.get("due")),
            ]
        )
    return rows


def workbook(rows, s, selected):
    import xlsxwriter

    out = io.BytesIO()
    with xlsxwriter.Workbook(
        out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False}
    ) as book:
        header = book.add_format(
            {"bg_color": "#155b42", "font_color": "white", "bold": True}
        )

        def sheet(name, lines):
            ws = book.add_worksheet(name)
            ws.freeze_panes(1, 0)
            ws.set_column(0, len(lines[0]) - 1, 22)
            ws.write_row(0, 0, lines[0], header)
            for i, line in enumerate(lines[1:], 1):
                ws.write_row(i, 0, line)
            ws.autofilter(0, 0, len(lines) - 1, len(lines[0]) - 1)

        sheet("Selection", rows)
        sheet(
            "Official totals - unfiltered",
            [["Metric", "Count or INR"]]
            + [
                [
                    k,
                    v
                    if k in ("members", "partial", "paid", "unpaid", "donors")
                    else amount(v),
                ]
                for k, v in s["totals"].items()
            ],
        )
        if "ledger" in s:
            groups: dict[tuple[str, str, str], int] = defaultdict(int)
            for entry in s["ledger"]:
                if entry["id"] not in selected:
                    continue
                day = date.fromisoformat(entry["date"])
                iso = day.isocalendar()
                for label, value in [
                    ("Daily", day.isoformat()),
                    ("Week", f"{iso.year}-W{iso.week:02}"),
                    ("Month", day.strftime("%Y-%m")),
                ]:
                    groups[(label, value, entry["kind"])] += entry["change"]
                for key in (
                    "category",
                    "vendor",
                    "donor",
                    "village",
                    "member",
                    "collector",
                ):
                    if entry[key]:
                        groups[(key.title(), entry[key], entry["kind"])] += entry[
                            "change"
                        ]
                if entry["kind"] == "transfer":
                    groups[("Account", entry["account"], "transfer")] -= entry["amount"]
                    groups[("Account", entry["destination"], "transfer")] += entry[
                        "amount"
                    ]
                else:
                    groups[("Account", entry["account"], entry["kind"])] += entry[
                        "change"
                    ]
            sheet(
                "Grouped movements",
                [["Group", "Value", "Source", "Net INR"]]
                + [[*k, amount(v)] for k, v in sorted(groups.items())],
            )
            sheet(
                "Selected cashbook",
                [["Date", "Receipt", "Account", "Change INR"]]
                + [
                    [r["date"], r["receipt"], r["account"], amount(r["change"])]
                    for r in s["ledger"]
                    if r["id"] in selected
                ],
            )
            sheet(
                "All budgets",
                [["Category", "Planned INR", "Spent INR"]]
                + [
                    [
                        k,
                        amount(v),
                        amount(
                            s["totals"]["expenses"]
                            if k == "Overall"
                            else s["categories"].get(k, 0)
                        ),
                    ]
                    for k, v in s["budget"].items()
                ],
            )
    out.seek(0)
    return out
