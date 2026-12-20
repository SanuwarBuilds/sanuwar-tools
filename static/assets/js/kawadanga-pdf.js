"use strict";
// Shape multilingual rows with the browser's text engine, then embed each A4 sheet.
async function exportLedger(s, data, mode) {
  const as = isAssamese();
  const translate = (label) => as && Object.hasOwn(assameseLabels, label) ? assameseLabels[label] : label;
  const pdf = await window["PDFLib"].PDFDocument.create();
  const privateCopy = mode === "private-pdf",
    localCopy = mode === "local-pdf";
  const stamp = new Date(data.asOf * 1000);
  const at = stamp.toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" });
  const marker = translate(localCopy
    ? "UNOFFICIAL · Includes local changes"
    : privateCopy
      ? "PRIVATE · Administrator copy"
      : "Official · Synchronized records");
  const canvas = document.createElement("canvas");
  canvas.width = 1488;
  canvas.height = 2105;
  const ctx = canvas.getContext("2d");
  ctx.scale(2.5, 2.5);
  await document.fonts.load("10px Assamese", "অসমীয়া");
  const green = "#105548",
    navy = "#142f48";
  const postal = document
    .querySelector("meta[name=postal]")
    .getAttribute("content");
  let y = 0,
    page = 0;
  function text(value, x, top, size = 9, bold = false, color = navy) {
    ctx.fillStyle = color;
    ctx.font = (bold ? "bold " : "") + size + "px Arial, Assamese, sans-serif";
    ctx.textBaseline = "top";
    ctx.fillText(String(value), x, top);
  }
  function start() {
    page++;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 596, 843);
    text(translate("KAWADANGA  /  JALSA"), 32, 23, 10, true, green);
    text(marker, 310, 23, 9, true, green);
    ctx.fillStyle = green;
    ctx.fillRect(32, 40, 531, 1);
    text(translate("Generated") + " " + at + " IST", 32, 811, 8);
    text(translate("Page") + " " + page, 506, 811, 8);
    y = 54;
  }
  async function flush() {
    const bytes = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.94),
    );
    const jpg = await pdf.embedJpg(await bytes.arrayBuffer());
    pdf
      .addPage([595.28, 841.89])
      .drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  async function room(height) {
    if (y + height <= 795) return false;
    await flush();
    start();
    return true;
  }
  const segments = new Intl.Segmenter("en", { granularity: "grapheme" });
  function wrap(value, width) {
    ctx.font = "9px Arial, Assamese, sans-serif";
    const lines = [];
    for (const para of String(value ?? "").split("\n")) {
      let line = "";
      for (const { segment } of segments.segment(para)) {
        if (ctx.measureText(line + segment).width > width - 12) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
      lines.push(line);
    }
    return lines;
  }
  async function heading(label) {
    await room(86);
    text(translate(label), 32, y, 13, true, green);
    y += 23;
  }
  async function table(headers, widths, rows) {
    const widthsPt = widths.map((w) => (531 * w) / 100);
    function draw(cells, height, bg, header = false) {
      ctx.fillStyle = bg;
      ctx.fillRect(32, y, 531, height);
      let x = 32;
      cells.forEach((lines, i) => {
        lines.forEach((line, j) =>
          text(line, x + 5, y + 5 + j * 14, 9, header, header ? "white" : navy),
        );
        x += widthsPt[i];
      });
      y += height;
    }
    const titles = headers.map((h, i) => wrap(translate(h), widthsPt[i]));
    const height = Math.max(...titles.map((lines) => lines.length)) * 14 + 10;
    const head = () => draw(titles, height, navy, true);
    await room(height + 24);
    head();
    if (!rows.length) {
      draw([[translate("No records")]], 24, "#f0f5f3");
      y += 14;
      return;
    }
    for (const [index, values] of rows.entries()) {
      const cells = values.map((value, i) => wrap(value, widthsPt[i]));
      let count = Math.max(...cells.map((c) => c.length));
      if (count < 47 && (await room(count * 14 + 10))) head();
      while (count) {
        if (y + 24 > 795) {
          await flush();
          start();
          head();
        }
        const take = Math.min(count, Math.floor((795 - y - 10) / 14));
        draw(
          cells.map((lines) => lines.splice(0, take)),
          take * 14 + 10,
          index % 2 ? "#f0f5f3" : "#fafbfc",
        );
        count -= take;
      }
    }
    y += 14;
  }
  const summary = (values) =>
    table(["Item", "Amount / count"], [65, 35], values.map(([name, value]) => [translate(name), value]));
  const notes = (r) =>
    privateCopy
      ? [
          r.remarks,
          r.reference,
          r.phone,
          r.village,
          r.paidTo,
          r.paidBy,
          r.collector,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  const label = (r) => [r.anonymous ? translate("Anonymous") : r.label, notes(r)].filter(Boolean).join("\n");
  start();
  text(translate("Uttar Kawadanga First Annual Islamic Jalsa"), 32, y, 19, true);
  y += 29;
  text(translate("Jalsa Management Committee"), 32, y, 12, true, green);
  y += 20;
  text(
    translate("Uttar Kawadanga, Darrang, Assam") + (postal ? " – " + postal : ""),
    32,
    y,
    11,
  );
  y += 24;
  text(translate("A   Complete Financial Report"), 32, y, 16, true);
  y += 25;
  const dates = [...s.ledger, ...s.legacy].map((r) => r.date).sort();
  text(
    translate("Period") + "  " +
      (dates.length ? dates[0] + " – " + dates.at(-1) : translate("No transactions")) +
      "    ·    " +
      at +
      " IST",
    32,
    y,
    10,
  );
  y += 16;
  for (const line of wrap(
    translate("Generated by") + " " +
      (privateCopy ? data.actor : translate("Jalsa Management Committee")) +
      " · " +
      marker,
    531,
  )) {
    text(line, 32, y);
    y += 15;
  }
  y += 10;
  await heading("B   Executive financial summary");
  await summary([
    ["Registered members", s.people.length],
    ["Fully paid", s.full],
    ["Partially paid", s.partial],
    ["Unpaid", s.unpaid],
    ["Membership collection", money(s.fees)],
    ["Pending fees", money(s.pending)],
    ["Public donations including excess", money(s.direct + s.extra)],
    ["Total received", money(s.received)],
    ["Total expenses", money(s.spent)],
    ["Available balance", money(s.balance)],
  ]);
  await heading("C   Membership register");
  await table(
    ["#", "Member", "Required", "Paid", "Fee", "Pending", "Donation", "Status"],
    [5, 19, 12, 12, 11, 12, 13, 16],
    s.people.map((m, i) => [
      i + 1,
      label(m),
      money(initialFee),
      money(m.paid),
      money(m.fee),
      money(m.pending),
      money(m.excess),
      translate(m.status),
    ]),
  );
  await summary([
    ["Expected", money(s.expected)],
    ["Collected fees", money(s.fees)],
    ["Pending", money(s.pending)],
  ]);
  await heading("Membership installments");
  await table(
    ["Date", "Member", "ID", "Payment", "Fee", "Excess"],
    [14, 20, 25, 15, 13, 13],
    s.payments.map((r) => [
      r.date,
      label(r),
      r.id,
      money(r.amount),
      money(r.fee),
      money(r.excess),
    ]),
  );
  await heading("D   Donation register");
  for (const [title, linked, total] of [
    ["Direct Donation", false, s.direct],
    ["Excess Membership Payment", true, s.extra],
  ]) {
    await heading(title);
    await table(
      ["#", "Date", "Donor", "Method", "Source ID", "Amount"],
      [6, 15, 25, 14, 24, 16],
      s.donations
        .filter((r) => !!r.parent === linked)
        .map((r, i) => [
          i + 1,
          r.date,
          label(r),
          translate(r.method) || "—",
          r.id,
          money(r.amount),
        ]),
    );
    await summary([[title, money(total)]]);
  }
  await summary([["Total donations", money(s.direct + s.extra)]]);
  if (s.promises.length) {
    await heading("Donation pledges");
    await table(
      ["Date", "Donor", "Promised", "Received", "Pending"],
      [16, 30, 18, 18, 18],
      s.promises.map((r) => [r.date, label(r), money(r.pledge), money(r.paid), money(r.pending)]),
    );
    await summary([["Pending donations", money(s.donationPending)]]);
  }
  await heading("E   Expenses by category");
  let serial = 0;
  for (const [name, total] of s.categories) {
    await table(
      [
        "#",
        "Date",
        "Expense & category",
        "Detailed reason",
        "Method",
        "Amount",
      ],
      [6, 14, 23, 27, 14, 16],
      s.expenses
        .filter((r) => r.category === name)
        .map((r) => [
          ++serial,
          r.date,
          translate(name) + "\n" + label(r),
          r.reason || translate("Legacy record"),
          translate(r.method) || "—",
          money(r.amount),
        ]),
    );
    await summary([[translate(name) + " " + translate("subtotal"), money(total)]]);
  }
  await summary([["Total expenditure", money(s.spent)]]);
  await heading("F   Category-wise financial summary");
  await summary([
    ["Membership", money(s.fees)],
    ["Direct donations", money(s.direct)],
    ["Excess donations", money(s.extra)],
    ...[...s.categories].map(([k, n]) => [k, money(n)]),
    ["Cash received", money(s.cash)],
    ["Online received", money(s.online)],
    ["Received", money(s.received)],
    ["Spent", money(s.spent)],
    ["Remaining balance", money(s.balance)],
  ]);
  await heading("G   Chronological transaction ledger");
  await table(
    ["Date", "Transaction ID", "Description", "Received", "Spent", "Balance"],
    [14, 20, 24, 14, 13, 15],
    s.ledger.map((r) => [
      r.date,
      r.id,
      [translate(r.kind), r.anonymous ? translate("Anonymous") : r.label, r.reason].filter(Boolean).join(" · "),
      r.kind === "Expense" ? "—" : money(r.amount),
      r.kind === "Expense" ? money(r.amount) : "—",
      money(r.balance),
    ]),
  );
  if (s.legacy.length) {
    await heading(
      "Historical receipts awaiting classification · excluded from totals",
    );
    await table(
      ["Date", "ID", "Description", "Amount"],
      [18, 32, 30, 20],
      s.legacy.map((r) => [r.date, r.id, r.label, money(r.amount)]),
    );
  }
  await room(176);
  await heading("H   Declaration and signatures");
  text(
    translate("The undersigned have reviewed this statement against the supporting records."),
    32,
    y,
    10,
  );
  [
    "President",
    "Secretary",
    "Vice Secretary",
    "Treasurer",
    "Committee Seal",
  ].forEach((label, i) => {
    const x = 32 + (i % 3) * 180,
      top = y + 58 + Math.floor(i / 3) * 65;
    ctx.fillStyle = green;
    ctx.fillRect(x, top, 145, 0.7);
    text(translate(label), x, top + 6, 10, true);
  });
  await flush();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([await pdf.save()], { type: "application/pdf" }),
  );
  a.download =
    (localCopy ? "Unofficial_" : privateCopy ? "Private_" : "") +
    "Jalsa_Financial_Report_" +
    at.slice(0, 16).replace(" ", "_").replace(":", "-") +
    ".pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
