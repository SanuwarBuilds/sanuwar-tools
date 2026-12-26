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
  const source = as
    ? "© এই পিডিএফটো sanuwartools.online-ৰ পৰা ডাউনলোড কৰা হৈছে।"
    : "© This PDF was downloaded from sanuwartools.online";
  const manager = as
    ? "ৱেবছাইটৰ পৰিচালক ছানুৱাৰ হুছেইন (কাৱাদাঙা)"
    : "Site managed by Sanuwar Hussain (Kawadanga)";
  function watermark() {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Only use the clear space above the timestamp and page number.
    if (y <= 754) {
      ctx.fillStyle = "#c9ddd6";
      ctx.fillRect(32, 762, 531, 1);
      ctx.fillStyle = green;
      ctx.font = "bold 10px Arial, Assamese, sans-serif";
      ctx.fillText(source, 297.64, 777, 531);
      ctx.fillStyle = navy;
      ctx.font = "10px Arial, Assamese, sans-serif";
      ctx.fillText(manager, 297.64, 793, 531);
    }
    // Skip the entire tilted mark if either line could touch the report or footer.
    const tilt = -Math.PI / 10;
    const maxWidth = 540;
    ctx.font = "bold 16px Arial, Assamese, sans-serif";
    ctx.fillStyle = green;
    ctx.globalAlpha = 0.32;
    const width = Math.min(maxWidth, Math.max(ctx.measureText(source).width, ctx.measureText(manager).width));
    const halfHeight = Math.abs(Math.sin(tilt)) * width / 2 + 28;
    for (const centerY of [180, 410, 640]) {
      if (centerY - halfHeight < y + 8 || centerY + halfHeight > 754) continue;
      ctx.save();
      ctx.translate(595.28 / 2, centerY);
      ctx.rotate(tilt);
      ctx.fillText(source, 0, -12, maxWidth);
      ctx.fillText(manager, 0, 12, maxWidth);
      ctx.restore();
    }
    ctx.restore();
  }
  async function flush() {
    watermark();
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
  function wrap(value, width, size = 9, keepWords = false) {
    ctx.font = size + "px Arial, Assamese, sans-serif";
    const lines = [];
    for (const para of String(value ?? "").split("\n")) {
      let line = "";
      for (const { segment } of segments.segment(para)) {
        if (ctx.measureText(line + segment).width > width - 12) {
          const split = keepWords ? line.lastIndexOf(" ") : -1;
          if (split > 0 && ctx.measureText(line.slice(split + 1) + segment).width <= width - 12) {
            lines.push(line.slice(0, split));
            line = line.slice(split + 1);
          } else {
            lines.push(line);
            line = "";
          }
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
  const displayName = (r) => {
    if (r.kind === "Expense") return expenseTitle(r, as);
    return r.anonymous ? translate("Anonymous") : r.label;
  };
  const label = (r) => [displayName(r), notes(r)].filter(Boolean).join("\n");
  // Both reports use the same published expense fields. Keep figures separate
  // from descriptive text, including when a long entry continues on a new page.
  async function expenseCard(row, serial) {
    const date = row.date.split("-").reverse().join("/");
    const parts = [
      ["Expense title", expenseTitle(row, as)],
      ["Location", row.location],
      ["Paid by", row.paidBy],
      ["Paid to", row.paidTo],
      ["Payment method", translate(row.method)],
      ["Transaction reference", row.reference],
      ["Detailed reason", row.reason],
      ["English description", row.descriptionEn],
      ["অসমীয়া", row.descriptionAs],
      ["Remarks", row.remarks],
    ].filter(([, value]) => value).map(([title, value]) => ({
      title: translate(title), lines: wrap(value, 396, 11, true),
    }));
    let receipt, imageHeight = 0;
    if (row.bill || row.receipt) {
      try {
        const image = new Image();
        image.src = expenseReceiptUrl(row);
        await image.decode();
        receipt = image;
        imageHeight = Math.min(320, 507 * image.height / image.width);
      } catch {
        parts.push({title: translate("Receipt image"), lines: [translate("Receipt unavailable")]});
      }
    }
    const height = 40 + parts.reduce((h, part) => h + part.lines.length * 16 + 8, 0)
      + (receipt ? imageHeight + 30 : 0);
    await room(Math.min(height + (serial === 1 ? 23 : 0), 735));
    if (serial === 1) await heading(mode === "pdf" ? "Expense details" : "E   Expenses by category");
    function header(continued) {
      ctx.fillStyle = "#faeae4";
      ctx.fillRect(32, y, 531, 29);
      const title = translate("Expense") + " #" + serial + "   " + date + "   ·   " + translate(row.category)
        + (continued ? "  (" + translate("Continued") + ")" : "");
      ctx.save();
      ctx.fillStyle = "#85351e";
      ctx.font = "bold 11px Arial, Assamese, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(title, 42, y + 15, 365);
      ctx.textAlign = "right";
      ctx.font = "bold 13px Arial, Assamese, sans-serif";
      ctx.fillText(money(row.amount), 551, y + 15, 136);
      ctx.restore();
      y += 29;
    }
    header(false);
    for (const {title, lines} of parts) {
      while (lines.length) {
        if (await room(24)) header(true);
        const count = Math.min(lines.length, Math.floor((795 - y - 8) / 16));
        const h = count * 16 + 8;
        ctx.fillStyle = "#f0f6f3";
        ctx.fillRect(32, y, 127, h);
        ctx.fillStyle = "#dce7e1";
        ctx.fillRect(32, y + h - 1, 531, 1);
        ctx.fillStyle = green;
        ctx.font = "bold 10px Arial, Assamese, sans-serif";
        ctx.textBaseline = "top";
        ctx.fillText(title, 41, y + 5, 110);
        lines.splice(0, count).forEach((line, i) => text(line, 168, y + 5 + i * 16, 11));
        y += h;
      }
    }
    if (receipt) {
      if (await room(imageHeight + 30)) header(true);
      const width = imageHeight * receipt.width / receipt.height;
      text(translate("Receipt image"), 41, y + 6, 10, true, green);
      ctx.drawImage(receipt, (595 - width) / 2, y + 23, width, imageHeight);
      y += imageHeight + 30;
    }
    y += 10;
  }

  // Keep the everyday report separate from the full registers and audit IDs.
  const allMembers = mode === "all-members-pdf";
  const memberPending = mode === "member-pending-pdf";
  const donorPending = mode === "donor-pending-pdf";
  const pendingList = memberPending || donorPending;
  const numberedList = pendingList || allMembers;
  const donorList = mode === "donor-received-pdf";
  async function simpleReport() {
    const day = (date) => date.split("-").reverse().join("/");
    const muted = "#486158", amber = "#914900", red = "#a6382a";
    const fill = (x, top, width, height, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, top, width, height);
    };
    function fit(value, x, top, width, size, color, right = false, bold = true) {
      ctx.textAlign = right ? "right" : "left";
      ctx.font = (bold ? "bold " : "") + size + "px Arial, Assamese, sans-serif";
      const measured = ctx.measureText(value).width;
      text(value, x, top, measured > width ? size * width / measured : size, bold, color);
      ctx.textAlign = "left";
    }
    function section(title, total = "") {
      const size = numberedList ? 13 : 16;
      fit(translate(title), 32, y, total ? 300 : 531, size, green);
      if (total) fit(total, 563, y, 220, size, amber, true);
      y += numberedList ? 22 : 27;
    }
    function breakdown(x, title, rows, color) {
      text(translate(title), x, y, 14, true, color);
      rows.forEach(([key, amount], i) => {
        const top = y + 26 + 23 * i;
        fit(translate(key), x, top, 133, 12, navy, false, false);
        fit(money(amount), x + 250, top, 112, 12, color, true);
      });
    }
    // Only the description wraps. Amounts stay aligned and never break across rows.
    async function list(title, columns, rows, total = "", note = "") {
      if (!rows.length) return;
      const head = () => {
        section(title, total);
        if (note) {
          fit(note, 32, y, 531, 11, muted, false, false);
          y += 21;
        }
        fill(32, y, 531, 26, "#e5efe9");
        for (const [key, x, width, right] of columns)
          fit(translate(key), x, y + 6, width, 11, green, right);
        y += 26;
      };
      for (const [index, row] of rows.entries()) {
        const lines = wrap(row[0], columns[0][2], 12);
        const rowHeight = 16 * lines.length + 12;
        if (!index) {
          // Keep short tables together and avoid a heading with just one entry.
          const reserve = rows.length <= 8
            ? rows.reduce((sum, r) => sum + 12 + 16 * wrap(r[0], columns[0][2], 12).length, 0)
            : rowHeight + 28;
          await room(53 + (note ? 21 : 0) + Math.min(reserve, 640));
          head();
        } else if (await room(Math.min(rowHeight, 640))) head();
        let offset = 0;
        while (offset < lines.length) {
          const n = Math.min(lines.length - offset, Math.floor((795 - y - 12) / 16));
          const height = n * 16 + 12;
          if (index % 2) fill(32, y, 531, height, "#f6f9f7");
          for (let i = 0; i < n; i++)
            text(lines[offset + i], 40, y + 6 + 16 * i, 12, false);
          if (!offset) {
            for (let i = 1; i < columns.length; i++) {
              const [, x, width, right, color] = columns[i];
              fit(row[i], x, y + 6, width, 12, color || navy, right, !!color);
            }
          }
          y += height;
          fill(32, y - 0.6, 531, 0.6, "#d6e1db");
          offset += n;
          if (offset < lines.length) {
            await flush();
            start();
            head();
          }
        }
      }
      y += 20;
    }

    fit(translate("Uttar Kawadanga First Annual Islamic Jalsa"), 32, y, 531, numberedList ? 16 : 21, navy);
    y += numberedList ? 24 : 33;
    if (numberedList || donorList) {
      const title = allMembers ? "All members" : memberPending ? "Pending member fees" : donorPending ? "Pending donations" : "Donations received";
      const sourceRows = memberPending || allMembers ? registeredMembers(s.people) : s.donorRows;
      const records = pendingList ? sourceRows.filter(r => r.pending > 0) : sourceRows;
      const amount = r => pendingList ? r.pending : r.paid;
      const total = allMembers ? translate("Total members") + "  " + records.length :
        money(records.reduce((sum, r) => sum + amount(r), 0));
      if (!records.length) {
        section(title, total);
        text(translate("No records"), 32, y, 12, false, muted);
        y += 24;
        return;
      }
      if (numberedList) {
        // Read down each column, then across. Reserve room for the summary and footer.
        const perColumn = memberPending ? 20 : allMembers ? 25 : 30;
        const rowHeight = memberPending ? 32 : allMembers ? 25 : 22.2;
        const inset = donorPending ? 0 : (rowHeight - 22) / 2;
        for (let first = 0; first < records.length; first += perColumn * 2) {
          if (first) {
            await flush();
            start();
          }
          section(title, total);
          if (allMembers) {
            const stats = [
              ["Fully Paid", s.full, green], ["Partially Paid", s.partial, amber],
              ["Unpaid", s.unpaid, red], ["Collected fees", money(s.fees), green],
              ["Pending fees", money(s.pending), amber],
            ];
            stats.forEach(([key, value, color], index) => {
              const x = 32 + index * 107;
              fill(x, y, 103, 34, "#f0f5f3");
              fit(translate(key), x + 6, y + 3, 91, 9, muted, false, false);
              fit(String(value), x + 6, y + 15, 91, 13, color);
            });
            y += 41;
          }
          const batch = records.slice(first, first + perColumn * 2);
          const width = batch.length > perColumn ? 259 : 531;
          for (let i = 0; i < batch.length; i++) {
            const x = i < perColumn ? 32 : 304;
            const right = x + width - 6;
            const row = i % perColumn;
            if (!row) {
              fill(x, y, width, 26, "#e5efe9");
              text("#", x + 10, y + 6, 11, true, green);
              text(translate("Name"), x + 30, y + 6, 11, true, green);
              if (allMembers) fit(translate("Paid"), right - 52, y + 6, 49, 10, green, true);
              fit(translate("Pending"), right, y + 6, allMembers ? 48 : 64, 11, green, true);
            }
            const rowTop = y + 26 + row * rowHeight;
            const top = rowTop + inset;
            if (row % 2) fill(x, rowTop, width, rowHeight, "#f6f9f7");
            fit(String(first + i + 1) + ".", x + 23, top + 5, 21, 10, muted, true, false);
            const pending = money(batch[i].pending);
            ctx.font = "bold 12px Arial, Assamese, sans-serif";
            const amountWidth = allMembers ? 100 : Math.min(64, ctx.measureText(pending).width);
            const nameWidth = width - 42 - amountWidth;
            const name = displayName(batch[i]) + (allMembers && batch[i].waived
              ? " · " + translate("Fee waived") + " " + money(batch[i].waived) : "");
            const nameSize = allMembers ? 12 : 14;
            const lines = wrap(name, nameWidth + 12, nameSize, true);
            if (lines.length === 1 || (!donorPending && ctx.measureText(name).width <= nameWidth * 1.15)) {
              fit(name, x + 30, top + (allMembers ? 4 : 3), nameWidth, nameSize, navy, false, false);
            } else {
              // Split the original name only at a word or grapheme boundary.
              const split = lines.length === 2 ? lines[0].length :
                [...segments.segment(name)].slice(1).reduce((best, part) => {
                  const score = index => Math.abs(index - name.length / 2) +
                    (name[index] === " " ? 0 : name.length / 5);
                  return score(part.index) < score(best) ? part.index : best;
                }, lines[0].length);
              fit(name.slice(0, split), x + 30, top + 0.5, nameWidth, 9.5, navy, false, false);
              fit(name.slice(split).trimStart(), x + 30, top + 11.3, nameWidth, 9.5, navy, false, false);
            }
            if (allMembers) {
              // Excess membership payments belong to donations, not the fee column.
              fit(money(batch[i].fee), right - 52, top + 5, 48, 11, green, true);
              fit(pending, right, top + 5, 48, 11, batch[i].pending ? amber : muted, true);
            } else fit(pending, right, top + 4, amountWidth, 12, amber, true);
            fill(x, rowTop + rowHeight - 0.6, width, 0.6, "#d6e1db");
          }
          y += 26 + Math.min(batch.length, perColumn) * rowHeight;
        }
        return;
      }
      await list(title, [
        ["Name", 40, 350],
        ["Received", 555, 150, true, green],
      ], records.map(r => [displayName(r), money(amount(r))]), total);
      return;
    }
    const dates = s.ledger.map((r) => day(r.date));
    const period = dates.length
      ? dates[0] === dates.at(-1) ? dates[0] : dates[0] + " – " + dates.at(-1)
      : translate("No transactions");
    text(translate("Financial summary"), 32, y, 14, true, green);
    fit(period, 563, y, 270, 12, muted, true, false);
    y += 26;
    const totals = [
      ["Total received", s.received],
      ["Total expenses", s.spent],
      ["Available balance", s.balance],
    ];
    totals.forEach(([key, amount], i) => {
      const x = 32 + i * 177;
      fill(x, y, 177, 78, i === 2 ? green : "#eef5f1");
      const color = i === 2 ? "white" : i === 1 ? red : green;
      fit(translate(key), x + 12, y + 12, 153, 12, color);
      fit(money(amount), x + 12, y + 35, 153, 23, color);
    });
    y += 98;
    breakdown(32, "Total received", [
      ["Membership", s.fees], ["Donations", s.direct + s.extra],
    ], green);
    breakdown(313, "Pending payments", [
      ["Pending fees", s.pending], ["Pending donations", s.donationPending],
    ], amber);
    y += 77;
    fill(32, y, 531, 1, "#c7d9cf");
    y += 13;
    const counts = [["Registered members", s.people.length], ["Fully paid", s.full],
      ["Partially paid", s.partial], ["Unpaid", s.unpaid]];
    counts.forEach(([key, count], i) => {
      const x = 32 + i * 134;
      fit(translate(key), x, y, 127, 11.5, muted, false, false);
      text(count, x, y + 18, 17, true);
    });
    y += 53;
    if (s.waived) {
      text(translate("Fee waived") + " · " + money(s.waived), 32, y, 11, true, muted);
      y += 20;
    }
    const due = [...s.people, ...s.promises].filter((r) => r.pending > 0);
    await list("Pending payments", [
      ["Name", 40, 191], ["Type", 235, 98], ["Paid", 433, 94, true],
      ["Pending", 555, 115, true, amber],
    ], due.map((r) => [label(r), translate(r.kind === "Member" ? "Member" : "Donor"),
      money(r.paid), money(r.pending)]), money(s.pending + s.donationPending),
      translate("Pending amounts are not included in the available balance."));
    if (!due.length) {
      text(translate("No pending membership fees or donations."), 32, y, 12, true, green);
      y += 34;
    }
    await list("Expenses by category", [
      ["Category", 40, 345], ["Amount", 555, 160, true, red],
    ], Array.from(s.categories, ([key, value]) => [translate(key), money(value)]));
    await list("Transaction history", [
      ["Description", 40, 216], ["Date", 257, 74],
      ["Amount", 439, 103, true, navy], ["Balance", 555, 110, true, green],
    ], s.ledger.filter((r) => r.amount !== 0).map((r) => {
      const detail = [translate(r.kind), displayName(r),
        r.kind === "Expense" ? translate(r.category) : "", r.reason].filter(Boolean);
      if (r.excess) detail.push(translate("Donation") + " " + money(r.excess));
      const sign = r.kind === "Expense" ? "−" : "+";
      return [detail.join(" · "), day(r.date), sign + money(r.amount), money(r.balance)];
    }), "", translate("+ Money received     − Money spent"));
    await list("Historical receipts awaiting classification · excluded from totals", [
      ["Description", 40, 263], ["Date", 310, 85], ["Amount", 555, 145, true, muted],
    ], s.legacy.map((r) => [label(r), day(r.date), money(r.amount)]));
    let serial = 0;
    for (const row of s.expenses) await expenseCard(row, ++serial);
  }

  async function detailedReport() {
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
        money(m.required),
        money(m.paid),
        money(m.fee),
        money(m.pending),
        money(m.excess),
        translate(m.status) + (m.waived ? "\n" + translate("Fee waived") + " " + money(m.waived) : ""),
      ]),
    );
    await summary([
      ...(s.waived ? [["Fee waived", money(s.waived)]] : []),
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
    if (!s.expenses.length) await heading("E   Expenses by category");
    let serial = 0;
    for (const [name, total] of s.categories) {
      for (const row of s.expenses) {
        if (row.category === name) await expenseCard(row, ++serial);
      }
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
        [translate(r.kind), displayName(r), r.reason].filter(Boolean).join(" · "),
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
  }
  start();
  if (mode === "pdf" || numberedList || donorList) await simpleReport();
  else await detailedReport();
  await flush();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([await pdf.save()], { type: "application/pdf" }),
  );
  a.download =
    (localCopy ? "Unofficial_" : privateCopy ? "Private_" : "") +
    (allMembers ? "Jalsa_All_Members_" : memberPending ? "Jalsa_Pending_Members_" : donorPending ? "Jalsa_Pending_Donors_" :
      donorList ? "Jalsa_Donors_" :
      mode === "pdf" ? "Jalsa_Summary_" : "Jalsa_Financial_Report_") +
    at.slice(0, 16).replace(" ", "_").replace(":", "-") +
    ".pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
