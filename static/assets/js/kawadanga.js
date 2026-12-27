"use strict";
/** @typedef {{method:HTMLSelectElement,category:HTMLSelectElement,options:HTMLTemplateElement,
 * activity:HTMLDetailsElement,authorize:HTMLFormElement,entry:HTMLFormElement,
 * waiver:HTMLDialogElement,"waiver-form":HTMLFormElement,access:HTMLDialogElement,editor:HTMLDialogElement,members:HTMLDialogElement,profile:HTMLDialogElement,expenses:HTMLDetailsElement,details:HTMLDialogElement}} Controls */
/** @template {string} K
 * @param {K} id
 * @returns {K extends keyof Controls ? Controls[K] : HTMLInputElement} */
const $id = (id) => /** @type {any} */ (document.getElementById(id));
const apiRoot = "/jalsa-management/";
const prefix = "kawadanga.draft.";
const uid = () => crypto.randomUUID().replaceAll("-", "");
const node = (tag, text = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const button = (text, onclick) => {
  const el = node("button", tr(text));
  el.type = "button";
  el.onclick = onclick;
  return el;
};
const message = (text) => {
  $id("message").textContent = tr(text);
};
const methods = [...$id("method").options].slice(1).map((o) => o.value);
const categories = [
  ...$id("options").content.querySelector("select").options,
].map((o) => o.value);
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
let snapshot = null,
  local = false,
  preview = false,
  token = "",
  timer,
  busy = false,
  expires = 0;
let donorView = false,
  official,
  projected,
  pending = [];
const active = () => !!token && Date.now() < expires;
const statusOf = (row) =>
  row.failed
    ? "Synchronization Failed"
    : row.local
      ? "Local Only"
      : "Synchronized";
function drafts() {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(prefix))
    .map((key) => {
      const value = JSON.parse(localStorage.getItem(key));
      if (value.item) return value;
      return {
        op: "save",
        item: { ...value, method: value.method || "Cash" },
        version: 0,
        requestId: value.id,
      };
    });
}
function readPending() {
  try {
    pending = drafts();
  } catch {
    message("Cannot read saved drafts. Check browser storage.");
  }
}
function merge(rows, changes) {
  const map = new Map(rows.map((r) => [r.id, r]));
  for (const c of changes) {
    if (c.op === "delete") map.delete(c.item.id);
    else {
      const draft = asLocal(c);
      const saved = map.get(c.item.id);
      if (draft.kind === "Member" && saved?.waived) draft.waived = saved.waived;
      map.set(c.item.id, draft);
    }
  }
  return [...map.values()];
}
function asLocal(c) {
  return {
    ...c.item,
    version: c.version,
    local: true,
    failed: c.failed,
    deleted: c.op === "delete",
    createdAt: c.at,
    createdBy: "This device",
    modifiedBy: "This device",
  };
}
async function request(path, body) {
  const headers = {
    "X-CSRF-Token": document
      .querySelector("meta[name=csrf]")
      .getAttribute("content"),
  };
  if (body) headers["Content-Type"] = "application/json";
  if (token && path !== "report-authorize") headers["X-Jalsa-Sync"] = token;
  if (activityToken && (path.startsWith("cashbook-") || body?.change?.op === "restore"))
    headers["X-Jalsa-Activity"] = activityToken;
  const res = await fetch(apiRoot + path, {
    headers,
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 403 && (path.startsWith("cashbook-") || body?.change?.op === "restore")) lockActivity();
    else if ([401, 403].includes(res.status) && path === "report-sync" &&
             data.error !== "Incorrect activity password." && data.error !== "Permission denied.") off();
    const error = new Error(data.error || "Request failed. Please retry.");
    if (path === "expense-description") {
      error.expenseHint = {
        403: "Reopen with Data Sync enabled.",
        429: "AI request limit reached. Try again later.",
        504: "AI timed out. Retry or write the descriptions yourself.",
      }[res.status];
    }
    throw error;
  }
  return data;
}
function accept(data) {
  if (data.role && !active()) return;
  if (!data.role && token) { off(); return; }
  if (!snapshot || data.revision >= snapshot.revision) snapshot = data;
  render();
}
async function refresh() {
  if (activePeriod && periodDay !== today()) renderHistory();
  try {
    const currentToken = token;
    const data = await request("report-feed");
    if (currentToken !== token) return;
    if (data.revision !== snapshot?.revision || data.role !== snapshot?.role)
      accept(data);
  } catch {
    message(
      "Could not refresh the official report. Your drafts stay on this device.",
    );
    render();
  }
}
function off() {
  lockActivity();
  clearTimeout(timer);
  expires = 0;
  token = "";
  if (snapshot?.role) {
    snapshot = null;
    for (const dialog of [$id("details"), $id("profile"), $id("members"), $id("waiver"), $id("editor")]) dialog.close();
    $id("profile-body").replaceChildren();
    $id("info").replaceChildren();
    $id("people").replaceChildren();
    $id("fields").replaceChildren();
    render();
    refresh();
  }
  $id("sync").setAttribute("aria-checked", "false");
  message("Data Sync is off. Changes stay on this device.");
}
function setBusy(value) {
  busy = value;
  for (const el of document.querySelectorAll(
    "#sync,[data-add],#save,#authorize .primary",
  ))
    if (el instanceof HTMLButtonElement) el.disabled = value;
}
function forget(change) {
  const key = prefix + change.item.id;
  const current = JSON.parse(localStorage.getItem(key) || "null");
  if (current && (current.requestId || current.id) === change.requestId)
    localStorage.removeItem(key);
}
function deletionLabel(item) {
  return [
    tr(item.kind), item.label, item.date,
    item.amount ? money(item.amount) : "", "ID " + item.id.slice(-8),
  ].filter(Boolean).join(" · ");
}
const expenseNotice = "Once synced, all expense fields and the receipt will be public on the dashboard and in PDFs.";
function authorize(change = null, afterUnlock = null) {
  const deleting = change?.op === "delete";
  if (
    change && !deleting &&
    !confirm(
      isAssamese() ? "কেৱল এই তথ্য মূল প্ৰতিবেদনত প্ৰকাশ কৰিবনে?" : "Publish only this " +
        change.item.kind + " entry" +
        " to the official report?",
    )
  )
    return;
  const form = $id("authorize");
  $id("auth-title").textContent = tr(deleting ? (change.item.kind === "Member" ? "Delete member" : "Delete Entry") : change ? "Publish Entry" : "Enable Data Sync");
  $id("authorize").querySelector("button.primary").textContent =
    tr(deleting ? "Confirm deletion" : "Confirm authorisation");
  $id("consent").textContent = deleting
    ? isAssamese() ? deletionLabel(change.item) + " মূল প্ৰতিবেদনৰ পৰা মচিবনে? কেৱল এইবাৰ মচিবলৈ PIN দিয়ক। ছিংক বন্ধ থাকিব।" : "Delete " + deletionLabel(change.item) +
      " from the official report? Enter the PIN for this deletion only. Data Sync will stay off."
    : change
    ? tr("This changes the official report once. Sync will remain off.")
    : tr("Only new actions will sync for up to 1 hour. Saved drafts stay on this device.");
  if (change?.item.kind === "Expense" && !deleting)
    $id("consent").textContent += " " + tr(expenseNotice);
  $id("error").textContent = "";
  form.reset();
  $id("access").showModal();
  form.code.focus();
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    off();
    try {
      const data = await request("report-authorize", {
        code: form.code.value,
        publishId: change?.requestId,
      });
      if (change) {
        if (!$id("access").open) return;
        token = data.token;
        const result = await request("report-sync", { change });
        token = "";
        forget(change);
        accept(result);
        message(deleting ? "Entry deleted. Data Sync is off." : "Entry published. Data Sync is off.");
      } else if ($id("access").open) {
        token = data.token;
        expires = Date.now() + data.seconds * 1000;
        timer = setTimeout(off, data.seconds * 1000);
        $id("sync").setAttribute("aria-checked", "true");
        await refresh();
        if (active()) message("Data Sync on. Older drafts remain local.");
      }
      const unlocked = $id("access").open && active() && snapshot?.role;
      $id("access").close();
      if (unlocked && afterUnlock) afterUnlock();
    } catch (error) {
      token = "";
      $id("error").textContent = tr(error.message);
    } finally {
      form.reset();
      setBusy(false);
    }
  };
}
$id("sync").onclick = async () => {
  if (!active()) {
    authorize();
    return;
  }
  off();
  setBusy(true);
  try {
    await request("report-authorize", {});
  } catch {
    message(
      "Sync disabled locally. Server permission will expire automatically.",
    );
  } finally {
    setBusy(false);
  }
};
async function save(item, previous, op = "save", reason = "", due = null) {
  if (busy) return;
  const change = {
    item,
    op,
    reason,
    version: previous?.version || 0,
    requestId: uid(),
    at: Math.floor(Date.now() / 1000),
  };
  if (due) change.expectedPending = due.pending;
  const key = prefix + item.id;
  const send = active() && !previous?.local;
  const right = reason === "Refund" ? "refund" : op === "delete" ? "delete" : previous ? "edit" : "add";
  if (send && !allowedSync(right)) throw Error(tr("Permission denied."));
  if (
    previous?.local &&
    op === "delete" &&
    !change.version &&
    !snapshot?.entries.some((row) => row.id === item.id)
  ) {
    const linked = pending.find((c) => c.item.id === item.id)?.item.newMember;
    if (pending.some((c) => c.item.pledgeId === item.id))
      throw Error("Remove linked donor payments first.");
    if (linked && pending.some((c) => c.item.member === linked))
      throw Error("Remove linked installments first.");
    localStorage.removeItem(key);
    render();
    return;
  }
  if (!previous?.local && localStorage.getItem(key))
    throw Error("Review the existing local change first.");
  if (op === "delete" && !previous?.local && !send) {
    authorize(change);
    return;
  }
  localStorage.setItem(key, JSON.stringify(change));
  if (!send) {
    local = true;
    message("Saved on this device only.");
    render();
    return;
  }
  setBusy(true);
  try {
    const data = await request("report-sync", { change });
    forget(change);
    local = false;
    preview = false;
    accept(data);
    message(op === "delete" ? "Entry deleted from the official report." : "Official report updated.");
  } catch (error) {
    change.failed = true;
    local = true;
    localStorage.setItem(key, JSON.stringify(change));
    message((isAssamese() ? "ছিংক হোৱা নাই। " : "Synchronization Failed. ") + tr(error.message));
    render();
  } finally {
    setBusy(false);
  }
}
function summaryLine(target, title, value) {
  const row = node("div", tr(title));
  row.className = "row";
  row.append(node("b", value));
  target.append(row);
}
// Match the designation, including older spellings, without rewriting the ledger.
const committeeRoles = new Map([
  ["president", "president"], ["সভাপতি", "president"],
  ["vicepresident", "vice-president"], ["উপসভাপতি", "vice-president"],
  ["উপসভপতি", "vice-president"],
  ["secretary", "secretary"], ["সম্পাদক", "secretary"],
  ["vicesecretary", "assistant"], ["assistantsecretary", "assistant"],
  ["সহকাৰীসম্পাদক", "assistant"], ["উপসম্পাদক", "assistant"],
  ["prosarsecretary", "publicity"], ["publicitysecretary", "publicity"],
  ["প্ৰচাৰসম্পাদক", "publicity"], ["প্ৰ্চাৰসম্পাদক", "publicity"],
]);

function committeeRole(name) {
  const suffix = name.match(/\(([^()]*)\)\s*$/u);
  if (!suffix) return;
  const key = suffix[1].toLowerCase().replace(/[\s:ঃ.\-\u200c\u200d]/gu, "");
  const member = name.slice(0, suffix.index).trim().toLowerCase().replace(/\s+/gu, " ");
  if (["ছানোৱাৰ হুছাইন", "sanuwar hussain"].includes(member) &&
      ["treasurer", "বিত্তসম্পাদক", "কোষাধ্যক্ষ"].includes(key)) return "treasurer";
  if (["মহিবুল হুছাইন", "mohibul hussain"].includes(member) &&
      ["workingpresident", "কাৰ্যকৰীসভাপতি"].includes(key)) return "working-president";
  return committeeRoles.get(key);
}

const committeeRank = new Map([
  ["president", 0], ["secretary", 1], ["working-president", 2],
  ["treasurer", 3], ["vice-president", 4], ["assistant", 5], ["publicity", 6],
]);

function registeredMembers(people) {
  // Preserve ledger order within each designation and for other members.
  const rank = person => committeeRank.get(committeeRole(person.label)) ?? committeeRank.size;
  return [...people].sort((a, b) => rank(a) - rank(b));
}

function memberLabel(name) {
  const label = node("span", name);
  const role = committeeRole(name);
  if (role) label.dataset.committee = role;
  if (role === "president" || role === "secretary") {
    const ns = "http://www.w3.org/2000/svg";
    const arc = document.createElementNS(ns, "svg");
    arc.setAttribute("viewBox", "0 0 180 12");
    arc.setAttribute("preserveAspectRatio", "none");
    arc.setAttribute("aria-hidden", "true");
    arc.setAttribute("focusable", "false");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M1 6 23 5 31 3 28 7 54 5 61 8 80 2 74 9 107 4 115 6 137 3 132 8 150 5 179 6");
    path.setAttribute("pathLength", "100");
    arc.append(path, path.cloneNode());
    label.append(arc);
  }
  return label;
}

function profileName(person, kind, draft = preview) {
  const link = button("", () => {
    const dialog = $id("profile");
    dialog.dataset.person = person.id;
    dialog.dataset.kind = kind;
    dialog.dataset.draft = String(draft);
    if (renderProfile()) {
      dialog.showModal();
      dialog.scrollTop = 0;
    }
  });
  link.className = kind + "-name";
  if (kind === "member") link.append(memberLabel(person.label));
  else if (kind === "expense") link.textContent = expenseTitle(person, isAssamese());
  else link.textContent = person.anonymous ? tr("Anonymous") : person.label;
  link.setAttribute("aria-haspopup", "dialog");
  return link;
}

function expenseReceiptUrl(row) {
  if (row.receipt) return "data:image/jpeg;base64," + row.receipt;
  return apiRoot + "receipt/" + encodeURIComponent(row.bill) + "?expense=" + encodeURIComponent(row.id);
}

function appendReceipt(info, row) {
  if (row.kind === "Expense" && (row.receipt || row.bill)) {
    const image = node("img");
    image.alt = tr("Receipt image");
    image.className = "expense-receipt";
    image.src = expenseReceiptUrl(row);
    const download = node("a", tr("Download receipt"));
    download.href = image.src;
    download.download = row.receipt ? "receipt" : "receipt.jpg";
    image.onerror = () => {
      image.hidden = true;
      download.replaceWith(node("p", tr("Receipt unavailable")));
    };
    info.append(image, download);
    return;
  }
  if (row.bill) {
    info.append(
      button("Download receipt", async () => {
        const response = await fetch(apiRoot + "receipt/" + row.bill, {
          headers: { "X-Jalsa-Sync": token },
          cache: "no-store",
        });
        if (!response.ok)
          return alert(tr("Enable Data Sync again to view this receipt."));
        const link = document.createElement("a");
        link.href = URL.createObjectURL(await response.blob());
        link.download = "receipt.jpg";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }),
    );
  }
  if (row.receipt) {
    const a = node("a", tr("Download local receipt"));
    a.download = "receipt";
    a.href = "data:application/octet-stream;base64," + row.receipt;
    info.append(a);
  }
}

function privateDetailsPrompt(body) {
  if (snapshot?.role) return;
  const unlock = button("Enable Data Sync to view saved private details", () => authorize());
  unlock.className = "profile-unlock";
  body.append(unlock);
}

const allowedSync = right => !snapshot?.personal || snapshot.rights.includes(right);
const canManageRecords = () => active() && !!snapshot?.role;

function renderExpenseProfile(body, entry, draft) {
  if (!entry) {
    $id("profile").close();
    return false;
  }
  $id("profile-name").textContent = expenseTitle(entry, isAssamese());
  if (draft) body.append(node("p", tr("Unofficial local preview")));
  const amount = node("strong", money(entry.amount));
  amount.className = "expense-amount";
  body.append(amount);
  for (const [title, value] of [
    ["Assamese title", !isAssamese() && entry.titleAs],
    ["English title", isAssamese() && entry.titleEn],
    ["Paid by", entry.paidBy],
    ["Paid to", entry.paidTo],
    ["Expense date", entry.date.split("-").reverse().join("/")],
    ["Expense category", tr(entry.category)],
    ["Payment method", tr(entry.method)],
    ["Location", entry.location],
    ["Detailed reason", entry.reason],
    ["English description", entry.descriptionEn],
    ["অসমীয়া", entry.descriptionAs],
    ["Transaction reference", entry.reference],
    ["Remarks", entry.remarks],
  ]) {
    if (!value) continue;
    if (["Detailed reason", "English description", "অসমীয়া", "Remarks"].includes(title)) {
      const block = node("section");
      block.className = "expense-description";
      block.append(node("strong", tr(title)), node("p", value));
      body.append(block);
    } else summaryLine(body, title, value);
  }
  appendReceipt(body, entry);
  if (!canManageRecords() || !allowedSync("edit")) return true;
  const editExpense = button("Edit Expense", () => {
    if (!canManageRecords()) return;
    const current = entry.local ? entry : official.expenses.find(row => row.id === entry.id);
    if (!current) return;
    $id("profile").close();
    edit("Expense", current);
  });
  editExpense.className = "primary expense-edit";
  body.append(editExpense);
  return true;
}

function memberHasPayments(id) {
  return [official, projected].some(report =>
    report.people.some(member => member.id === id && member.history.length > 0)
  );
}

function memberActions(body, person) {
  const controls = node("div");
  controls.className = "member-actions";
  const rename = button("Edit name", () => {
    if (!canManageRecords() || busy) return;
    $id("profile").close();
    edit("Member", person);
    $id("entry").elements.namedItem("label").select();
  });
  const remove = button("Delete member", () => {
    if (canManageRecords()) deleteEntry(person);
  });
  remove.disabled = memberHasPayments(person.id);
  if (allowedSync("edit")) controls.append(rename);
  if (allowedSync("delete")) controls.append(remove);
  body.append(controls);
  if (remove.disabled && allowedSync("delete"))
    body.append(node("p", tr("This member has linked payments and cannot be deleted.")));
}

function renderProfile() {
  const dialog = $id("profile");
  const draft = dialog.dataset.draft === "true";
  const report = draft ? projected : official;
  const donor = dialog.dataset.kind === "donor";
  const id = dialog.dataset.person;
  const body = $id("profile-body");
  body.replaceChildren();
  if (dialog.dataset.kind === "expense") {
    return renderExpenseProfile(body, report.expenses.find((row) => row.id === id), draft);
  }
  const person = donor ? donorProfile(report, id) : report.people.find((m) => m.id === id);
  if (!person) {
    dialog.close();
    return false;
  }
  if (donor) $id("profile-name").textContent = person.anonymous ? tr("Anonymous") : person.label;
  else $id("profile-name").replaceChildren(memberLabel(person.label));
  const meta = node("p", [
    donor && tr(person.source),
    tr("ID") + " " + person.id,
    person.phone && tr("Phone number") + " · " + person.phone,
    person.village && tr("Address or village") + " · " + person.village,
  ]
    .filter(Boolean).join("\n"));
  body.append(meta);
  if (!person.local && !person.anonymous) privateDetailsPrompt(body);
  const status = node("strong", tr(person.status));
  status.className = person.pending ? "partial" : "full";
  body.append(status);
  if (draft) body.append(node("p", tr("Unofficial local preview")));
  const totals = node("div");
  totals.className = "profile-totals";
  for (const [title, amount] of [
    donor ? ["Promised", person.pledge] : ["Required", person.required],
    [donor ? "Received" : "Paid", person.paid],
    ["Pending", person.pending],
  ]) {
    const cell = node("div", tr(title));
    cell.append(node("b", amount == null ? "—" : money(amount)));
    totals.append(cell);
  }
  body.append(totals);
  addPaymentShortcut(body, person, donor ? "donor" : "member", false, draft);
  if (!donor && person.waived) {
    summaryLine(body, "Fee waived", money(person.waived));
    if (canManageRecords()) body.append(node("p", tr("Approved for financial hardship.")));
  }
  if (!donor && !person.implicit && !person.origin && canManageRecords())
    memberActions(body, person);
  if (person.excess) {
    summaryLine(body, "Fee", money(person.fee));
    summaryLine(body, "Donation", money(person.excess));
  }
  body.append(node("h3", tr("Payment history")));
  if (!person.paid) body.append(node("p", tr("No payments yet")));
  for (const payment of [...person.history].reverse()) {
    const item = node("div");
    item.className = "profile-payment";
    const line = node("div");
    line.className = "bar";
    line.append(node("strong", [payment.date.split("-").reverse().join("/"), payment.amount && tr(payment.method)]
      .filter(Boolean).join(" · ")), node("b", payment.amount ? money(payment.amount) : tr("Promised") + " " + money(payment.pledge)));
    item.append(line);
    if (payment.local) item.append(badge(payment));
    if (payment.collector) item.append(node("p", tr("Collected by") + " · " + payment.collector));
    if (payment.reference) item.append(node("p", tr("Transaction reference") + " · " + payment.reference));
    if (payment.remarks) item.append(node("p", tr("Remarks") + " · " + payment.remarks));
    body.append(item);
  }
  return true;
}

function selectDues(key) {
  for (const group of ["member", "donor"]) {
    $id(group + "-switch").setAttribute("aria-pressed", String(key === group));
    $id(group + "-dues").hidden = key !== group;
  }
}
for (const key of ["member", "donor"])
  $id(key + "-switch").onclick = () => selectDues(key);

// Resolve by membership or pledge ID. Two donors can have the same name.
function paymentDue(report, key, id) {
  return (key === "member" ? report.people : report.promises).find(p => p.id === id);
}

function addPaymentShortcut(host, person, key, compact = false, draft = preview) {
  if (!person?.pending || person.implicit || draft || !allowedSync("add")) return;
  const pay = button("Pay", () => {
    if (busy || $id("editor").open) return;
    const due = paymentDue(official, key, person.id);
    const withDrafts = paymentDue(projected, key, person.id);
    if (withDrafts?.pending !== due?.pending || withDrafts?.label !== due?.label) {
      alert(tr("Review the existing local change first."));
      return;
    }
    if (!due?.pending || due.implicit || due.pending !== person.pending || due.label !== person.label) {
      alert(tr("Entry changed on another device. Refresh and review."));
      return;
    }
    edit(key === "member" ? "Membership" : "Donation", null, key === "member" ? due.id : "", due);
  });
  pay.className = "due-pay quick-payment";
  if (!compact) pay.append(" " + money(person.pending));
  pay.setAttribute("aria-label", [tr("Record payment"), person.label, money(person.pending)].join(" · "));
  pay.setAttribute("aria-haspopup", "dialog");
  host.append(pay);
}

function renderDues(s) {
  const total = s.pending + s.donationPending;
  $id("dues").hidden = !snapshot;
  $id("due-list").hidden = !total;
  $id("due-empty").hidden = !!total;
  $id("due-total").textContent = money(total);
  function group(key, entries, sum) {
    $id(key + "-due-total").textContent = money(sum);
    $id(key + "-switch").disabled = !sum;
    const rows = document.createDocumentFragment();
    for (const entry of entries.filter((e) => e.pending > 0)) {
      const row = node("div");
      row.className = "row due-person";
      const name = profileName(entry, key);
      name.append(node("small", "ID " + entry.id.slice(-6)));
      row.append(name, node("b", money(entry.pending)));
      addPaymentShortcut(row, entry, key, true);
      rows.append(row);
    }
    $id(key + "-dues").replaceChildren(rows);
  }
  group("member", s.people, s.pending);
  group("donor", s.promises, s.donationPending);
  const donorsSelected = $id("donor-switch").getAttribute("aria-pressed") === "true";
  selectDues(s.donationPending && (!s.pending || donorsSelected) ? "donor" : "member");
}
function renderExpenses() {
  const report = preview ? projected : official;
  $id("expenses").hidden = !snapshot;
  if (!report) return;
  const search = $id("expense-search");
  const query = search.value.trim().toLowerCase();
  search.hidden = report.expenses.length <= 5 && !search.value;
  const rows = document.createDocumentFragment();
  let total = 0;
  // The ledger is chronological. Walk it backwards without changing PDF order.
  for (let i = report.expenses.length - 1; i >= 0; i--) {
    const entry = report.expenses[i];
    const date = entry.date.split("-").reverse().join("/");
    const meta = [date, tr(entry.category), tr(entry.method)].filter(Boolean).join(" · ");
    if (query && ![entry.label, entry.titleAs, entry.titleEn, entry.reason, entry.descriptionEn, entry.descriptionAs, entry.location, entry.paidBy, entry.paidTo, entry.reference, entry.remarks, meta, entry.category, entry.date, entry.method]
      .join(" ").toLowerCase().includes(query)) continue;
    const row = node("li");
    const info = profileName(entry, "expense");
    info.append(node("small", meta));
    if (expenseText(entry)) info.append(node("small", expenseText(entry)));
    row.append(info, node("b", money(entry.amount)));
    rows.append(row);
    total += entry.amount;
  }
  if (!rows.childElementCount) rows.append(node("li", tr(query ? "No matches" : "No expenses yet")));
  $id("expenses-total").textContent = money(total);
  $id("expense-list").replaceChildren(rows);
}
$id("expense-search").oninput = renderExpenses;
const directoryKeys = ["member", "donor"];
for (const key of directoryKeys) {
  const more = $id(key + "-more");
  more.onclick = () => {
    const full = more.getAttribute("aria-expanded") === "true";
    more.setAttribute("aria-expanded", String(!full));
    renderRoster();
    if (full) $id(key + "-panel").scrollIntoView({block:"nearest"});
  };
}
function renderRoster() {
  const report = preview ? projected : official;
  $id("roster").hidden = !snapshot;
  if (!report) return;
  function group(key, rows, empty) {
    const more = $id(key + "-more");
    const full = more.getAttribute("aria-expanded") === "true";
    const list = $id(key + "-list");
    const fragment = document.createDocumentFragment();
    const count = rows.length;
    for (const entry of full ? rows : rows.slice(0, 3)) {
      const row = node("li");
      const identity = profileName(entry, key);
      const source = entry.source === "Excess Membership Payment" ? tr(entry.source) + " · " : "";
      identity.append(node("small", source + "ID " + entry.id.slice(-6)));
      const amounts = node("b", tr("Paid") + " " + money(entry.fee ?? entry.paid));
      const status = node("small", entry.pending
        ? tr("Pending") + " " + money(entry.pending)
        : tr("Fully paid"));
      if (entry.pending) status.className = "outstanding";
      amounts.append(status);
      row.append(identity, amounts);
      addPaymentShortcut(row, entry, key, true);
      fragment.append(row);
    }
    if (!count) fragment.append(node("li", tr(empty)));
    more.hidden = count <= 3;
    more.textContent = full ? tr("Show less") : tr(key === "member" ? "View all members" : "View all donors") + " →";
    $id(key + "-count").textContent = String(count);
    list.replaceChildren(fragment);
  }
  group("member", registeredMembers(report.people), "No registered members yet");
  group("donor", report.donorRows, "No donations yet");
}
function theme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $id("theme").setAttribute("aria-pressed", String(dark));
}
try { theme(localStorage.getItem("kawadanga.theme") === "dark"); } catch { theme(false); }
$id("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  theme(dark);
  try { localStorage.setItem("kawadanga.theme", dark ? "dark" : "light"); } catch { /* session only */ }
};
// Only tween the displayed paise. The ledger and exports always use exact totals.
const amountCounters = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function showAmounts(s = {}) {
  const masked = $id("conceal").getAttribute("aria-pressed") === "true";
  // Excess membership payments appear in the donor register, not in fees.
  const totals = { received: s.received, spent: s.spent, balance: s.balance,
    "member-collected": s.fees, "donor-collected": s.direct + s.extra };
  for (const [key, amount] of Object.entries(totals)) {
    const el = $id(key);
    const previous = amountCounters.get(key);
    const target = masked || !snapshot ? null : amount;
    const animate = !document.hidden && !reducedMotion.matches;
    if (previous && previous.target === target && animate) continue;
    if (previous) cancelAnimationFrame(previous.frame);
    const start = animate && previous ? previous.current : target;
    const counter = { current: start, target, frame: 0 };
    amountCounters.set(key, counter);
    const finalText = masked ? "••••" : target === null ? "—" : money(target);
    function size(length) {
      el.classList.toggle("long", length > 8);
      el.classList.toggle("wide", length > 12);
    }
    if (start === null || target === null || start === target) {
      counter.current = target;
      el.textContent = finalText;
      size(finalText.length);
      continue;
    }
    size(Math.max(money(start).length, finalText.length));
    const unit = start % 100 || target % 100 ? 1 : 100;
    const began = performance.now();
    function tick(now) {
      const t = Math.min(1, Math.max(0, now - began) / 500);
      if (t === 1 || reducedMotion.matches || document.hidden) {
        counter.current = target;
        el.textContent = finalText;
        size(finalText.length);
        return;
      }
      counter.current = Math.round((target + (start - target) * (1 - t) ** 3) / unit) * unit;
      el.textContent = money(counter.current);
      counter.frame = requestAnimationFrame(tick);
    }
    counter.frame = requestAnimationFrame(tick);
  }
}
$id("conceal").onclick = () => {
  $id("conceal").setAttribute("aria-pressed", String($id("conceal").getAttribute("aria-pressed") !== "true"));
  showAmounts(preview ? projected : official);
};
function revealExpenses() {
  if (location.hash === "#expenses") $id("expenses").open = true;
}
window.addEventListener("hashchange", revealExpenses);
document.querySelector('a[href="#expenses"]').addEventListener("click", () => { $id("expenses").open = true; });
revealExpenses();

function render() {
  readPending();
  const rows = snapshot?.entries || [];
  official = calculateLedger(rows);
  $id("all-members-count").textContent = snapshot ? String(official.people.length) : "—";
  projected = calculateLedger(merge(rows, pending));
  const s = preview ? projected : official;
  renderDues(s);
  renderExpenses();
  renderRoster();
  $id("scope").textContent = preview
    ? tr("Unofficial local preview")
    : tr("Official report");
  $id("preview").textContent = preview ? tr("Show official") : tr("Local preview");
  showAmounts(s);
  if ($id("profile").open) renderProfile();
  $id("expense-categories").hidden = !s.categories.size;
  $id("categories").replaceChildren();
  for (const [name, n] of s.categories)
    summaryLine($id("categories"), name, money(n));
  $id("private-pdf").hidden = snapshot?.role !== "Super Admin";
  $id("drafts").textContent = tr("On this device") + " (" + pending.length + ")";
  $id("drafts").setAttribute("aria-pressed", String(local));
  $id("published").setAttribute("aria-pressed", String(!local));
  const selected = $id("category").value;
  $id("category").replaceChildren(
    new Option(tr("All categories"), ""),
    ...[
      ...new Set([...s.categories.keys(), ...projected.categories.keys()]),
    ].map((c) => new Option(tr(c), c)),
  );
  $id("category").value = selected;
  renderHistory();
  if ($id("members").open) renderPeople();
  updateActivity();
}
function badge(row) {
  const b = node("span", tr(statusOf(row)));
  b.className = "badge " + (row.failed ? "failed" : row.local ? "local" : "");
  return b;
}
async function deleteEntry(row) {
  if (busy) return;
  if (row.kind === "Member" && !canManageRecords()) return;
  if (row.kind === "Member" && memberHasPayments(row.id)) {
    alert(tr("This member has payments. Review them in Transaction history before removing the member."));
    return;
  }
  if (row.pledge && projected.donations.some((d) => d.pledgeId === row.id)) {
    alert(tr("Reverse the linked payments before deleting this pledge."));
    return;
  }
  // With sync off, save opens the single-entry PIN confirmation instead.
  if (row.local || active()) {
    const label = deletionLabel(row);
    const prompt = isAssamese()
      ? label + (row.local ? " কেৱল এই ডিভাইচৰ পৰা মচিবনে?" : " মূল প্ৰতিবেদনৰ পৰা মচিবনে?")
      : "Delete " + label + (row.local ? " on this device only?" : " from the official report?");
    if (!confirm(prompt)) return;
  }
  try {
    const { id, kind, label, date, amount } = row;
    await save({ id, kind, label, date, amount }, row, "delete");
  } catch (error) {
    alert(tr(error.message));
  }
}

function actions(row) {
  const menu = node("details");
  menu.append(node("summary", tr("Actions ▾")));
  menu.append(button("View Details", () => details(row)));
  const writable = row.local || snapshot?.role;
  if (
    writable && (row.local || allowedSync("refund")) &&
    !row.deleted && row.amount > 0 &&
    ["Donation", "Membership"].includes(row.kind)
  ) {
    menu.append(
      button("Record refund", async () => {
        const text = prompt(tr("Refund amount in rupees"));
        if (!text) return;
        const amount = Math.round(Number(text) * 100);
        if (
          !/^\d+(\.\d{1,2})?$/.test(text) ||
          amount <= 0 ||
          amount > row.amount
        ) {
          alert(tr("Enter a valid refund up to the payment amount."));
          return;
        }
        const source = row.local
          ? pending.find((c) => c.item.id === row.id)?.item
          : snapshot.entries.find((r) => r.id === row.id);
        if (
          !source ||
          !confirm(
            isAssamese() ? money(amount) + (row.local ? " কেৱল এই ডিভাইচত ঘূৰাই দিয়া দেখুৱাবনে?" : " মূল প্ৰতিবেদনত ঘূৰাই দিয়া দেখুৱাবনে?") : "Refund " +
              money(amount) +
              (active() && !row.local
                ? " in the official report?"
                : " on this device only?"),
          )
        )
          return;
        const item = { ...source, amount: row.amount - amount };
        for (const key of [
          "version",
          "createdAt",
          "modifiedAt",
          "createdBy",
          "modifiedBy",
        ])
          delete item[key];
        try {
          await save(item, row, item.amount || item.pledge ? "save" : "delete", "Refund");
        } catch (error) {
          alert(tr(error.message));
        }
      }),
    );
  }
  const legacy = row.kind === "Income";
  const editAction = button(legacy ? "Classify entry" : "Edit Entry", () =>
    edit(row.kind, row),
  );
  editAction.disabled =
    !writable || (!row.local && !allowedSync("edit")) || (legacy && snapshot?.role !== "Super Admin");
  if (!row.deleted && (!["Expense", "Member"].includes(row.kind) || canManageRecords()))
    menu.append(editAction);
  if (!row.deleted && (row.local || allowedSync("delete")) && (row.kind !== "Member" || canManageRecords())) {
    const remove = button("Delete Entry", () => deleteEntry(row));
    if (!writable) remove.textContent = tr("Delete Entry (PIN)");
    menu.append(remove);
  }
  if (row.local) {
    const change = pending.find((c) => c.item.id === row.id);
    if (change) {
      menu.append(button(change.op === "delete" ? "Confirm deletion" : "Publish Entry", () => authorize(change)));
      if (change.version || change.failed)
        menu.append(
          button("Discard change", () => {
            if (confirm(tr("Discard this local change?"))) {
              forget(change);
              render();
            }
          }),
        );
    }
  }
  return menu;
}
function details(row) {
  const info = $id("info");
  info.replaceChildren();
  if (!row.deleted && !row.local && ["Member", "Membership", "Donation"].includes(row.kind)) {
    const key = row.kind === "Donation" ? "donor" : "member";
    const id = key === "donor" ? donorId(row) : row.member || row.id;
    addPaymentShortcut(info, paymentDue(official, key, id), key);
  }
  for (const [key, value] of Object.entries(row)) {
    if (
      ["payerIds", "receipt", "bill", "history", "local", "failed", "deleted"].includes(
        key,
      ) ||
      !value
    )
      continue;
    const text = [
      "amount",
      "pledge",
      "paid",
      "fee",
      "pending",
      "excess",
      "balance",
    ].includes(key)
      ? money(value)
      : ["createdAt", "modifiedAt"].includes(key)
        ? new Date(value * 1000).toLocaleString("en-IN")
        : String(value);
    info.append(node("p", tr(key) + " · " + (["kind", "method", "status", "source", "category"].includes(key) ? tr(text) : text)));
  }
  appendReceipt(info, row);
  for (const payment of row.history || [])
    info.append(
      button(payment.date + " · " + money(payment.amount), () =>
        details(payment),
      ),
    );
  if (snapshot?.role && !row.local) {
    info.append(
      button("Correction history", async () => {
        try {
          if (!activityToken) {
            $id("details").close();
            $id("activity").open = true;
            updateActivity();
            $id("activity-password").focus();
            return;
          }
          const grant = activityToken;
          const log = await request("cashbook-history/" + row.id);
          if (grant !== activityToken || !$id("details").open) return;
          info.replaceChildren();
          for (const event of log.items)
            info.append(
              node(
                "p",
                [
                  new Date(event.at * 1000).toLocaleString("en-IN"),
                  event.actor,
                  tr(event.action),
                  event.before != null ? money(event.before) : "",
                  event.after != null ? "→ " + money(event.after) : "",
                ].join(" · "),
              ),
            );
          if (!log.items.length)
            info.append(node("p", tr("No corrections recorded.")));
        } catch (error) {
          alert(tr(error.message));
        }
      }),
    );
  }
  if (!$id("details").open) $id("details").showModal();
}
$id("member-directory").onclick = () => showMembers(false);
$id("donor-directory").onclick = () => showMembers(true);
function showMembers(donors) {
  donorView = donors;
  $id("find").value = "";
  renderPeople();
  $id("members").showModal();
}
function renderPeople() {
  const report = preview ? projected : official;
  const field = $id("find");
  field.placeholder = tr(donorView ? "Donor name or ID" : "Search member name, ID or phone");
  field.setAttribute("aria-label", tr(donorView ? "Search donors" : "Search members"));
  if (donorView) {
    const list = $id("people");
    list.replaceChildren();
    $id("member-title").textContent = tr("Donors");
    const query = field.value.trim().toLowerCase();
    for (const donor of report.donorRows) {
      const status = !donor.paid ? "Unpaid" : donor.pending ? "Partially Paid" : "Fully Paid";
      const name = donor.anonymous ? tr("Anonymous") : donor.label;
      if (!(name + " " + donor.id).toLowerCase().includes(query)) continue;
      const article = node("article");
      article.append(profileName(donor, "donor"), " · " + tr(status),
        node("p", tr("Paid") + " " + money(donor.paid) + " · " + tr("Pending") + " " + money(donor.pending)));
      addPaymentShortcut(article, donor, "donor");
      list.append(article);
    }
    if (!list.childElementCount) list.append(node("p", tr("No matches")));
    return;
  }
  const people = registeredMembers(report.people);
  $id("member-title").textContent = tr("Registered members");
  const list = $id("people");
  list.replaceChildren();
  let count = 0;
  for (const m of people) {
    if (
      ![m.id, m.label, m.phone]
        .join(" ")
        .toLowerCase()
        .includes($id("find").value.toLowerCase())
    )
      continue;
    const article = node("article");
    const title = node("strong", ++count + ". ");
    title.append(profileName(m, "member"), " · " + tr(m.status));
    title.className = !m.paid ? "unpaid" : m.pending ? "partial" : "full";
    article.append(
      title,
      node(
        "p",
        [
          m.phone,
          tr("Required") + " " + money(m.required),
          m.waived && tr("Fee waived") + " " + money(m.waived),
          tr("Paid") + " " + money(m.paid),
          tr("Fee") + " " + money(m.fee),
          tr("Pending") + " " + money(m.pending),
          tr("Donation") + " " + money(m.excess),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      badge(m),
    );
    if (!m.implicit) article.append(actions(m.origin || m));
    if (m.pending) addPaymentShortcut(article, m, "member");
    else if (allowedSync("add"))
      article.append(button("Add installment", () => edit("Membership", null, m.id)));
    for (const payment of m.history)
      article.append(
        button(payment.date + " · " + money(payment.amount), () =>
          details(payment),
        ),
      );
    list.append(article);
  }
  if (!count) list.append(node("p", tr("No matching members.")));
}
const dateButtons = document.querySelectorAll(".date-shortcuts button");
let activePeriod = "";
let periodDay = "";
function setPeriod(period) {
  activePeriod = period;
  periodDay = today();
  // Use UTC only for calendar arithmetic on the Kolkata date, independent of device timezone.
  const start = new Date(periodDay + "T00:00:00Z");
  if (period === "yesterday") start.setUTCDate(start.getUTCDate() - 1);
  if (period === "week") start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (period === "month") start.setUTCDate(1);
  $id("from").value = period ? start.toISOString().slice(0, 10) : "";
  $id("to").value = period === "yesterday" ? $id("from").value : period ? periodDay : "";
}
function selectPeriod(period) {
  setPeriod(activePeriod === period ? "" : period);
  historyToggle.setAttribute("aria-expanded", "false");
  renderHistory();
}
for (const button of dateButtons) {
  button.addEventListener("click", () => selectPeriod(button.getAttribute("data-period")));
}
$id("clear-dates").onclick = () => {
  selectPeriod("");
  if (dateButtons[0] instanceof HTMLElement) dateButtons[0].focus();
};
function updateDateSelection(from, to) {
  for (const button of dateButtons)
    button.setAttribute("aria-pressed", String(activePeriod === button.getAttribute("data-period")));
  $id("date-selection").hidden = !from && !to;
  const format = (date) => date.split("-").reverse().join("/");
  $id("date-range").textContent = from && to
    ? from === to ? format(from) : format(from) + " – " + format(to)
    : from ? tr("From") + " " + format(from) : to ? tr("To") + " " + format(to) : "";
}
const historyToggle = $id("more-history");
historyToggle.onclick = () => {
  const expanded = historyToggle.getAttribute("aria-expanded") === "true";
  historyToggle.setAttribute("aria-expanded", String(!expanded));
  renderHistory();
  if (expanded) $id("list").scrollIntoView({ block: "start" });
};
function renderHistory() {
  if (activePeriod && periodDay !== today()) setPeriod(activePeriod);
  const from = $id("from").value, to = $id("to").value;
  updateDateSelection(from, to);
  const val = (id) => $id(id).value;
  const s = official;
  let rows = local ? pending.map(asLocal) : [...s.ledger, ...s.legacy];
  if (!local && val("kind") === "Donation") rows = s.donations;
  const list = $id("list");
  list.replaceChildren();
  rows = rows.filter((r) => {
    if (val("kind") && r.kind !== val("kind") && !r.parent) return false;
    if (val("status") && statusOf(r) !== val("status")) return false;
    if (
      (val("method") && r.method !== val("method")) ||
      (val("category") && r.category !== val("category"))
    )
      return false;
    if ((from || to) && (!r.date || (from && r.date < from) || (to && r.date > to)))
      return false;
    return [r.label, r.phone, r.id, r.titleAs, r.titleEn, r.reason, r.descriptionEn, r.descriptionAs, r.location, r.category, r.remarks, r.member]
      .join(" ")
      .toLowerCase()
      .includes(val("query").toLowerCase());
  });
  rows.sort((a, b) =>
    val("sort") === "Amount"
      ? (b.amount || 0) - (a.amount || 0)
      : val("sort") === "Category"
        ? (a.category || "").localeCompare(b.category || "")
        : (val("sort") === "Oldest" ? 1 : -1) *
          dateOrder({ ...a, date: a.date || "" }, { ...b, date: b.date || "" }),
  );
  $id("hint").textContent = local
    ? (isAssamese() ? "মূল হিচাপত ধৰা হোৱা নাই" : "Excluded from official totals")
    : "";
  if (!rows.length) list.append(node("p", tr(from && to && from > to ? "Check date order" : "No matches")));
  const expanded = historyToggle.getAttribute("aria-expanded") === "true";
  historyToggle.hidden = rows.length <= 5;
  historyToggle.textContent = tr(expanded ? "Show less" : "View all");
  const report = local ? projected : official;
  const people = new Map(report.people.map((m) => [m.id, m]));
  const donors = new Map(report.donorRows.map((d) => [d.id, d]));
  (expanded ? rows : rows.slice(0, 5)).forEach((row) => {
    const article = node("article"),
      head = node("div");
    head.className = "bar";
    const expense = row.kind === "Expense";
    const neutral = row.deleted || row.kind === "Income" || !row.amount;
    article.className = neutral ? "neutral" : expense ? "outgoing" : "incoming";
    const label =
      (row.anonymous || row.label === "Anonymous" ? tr("Anonymous") : row.label) ||
      projected.people.find((m) => m.id === row.member)?.label ||
      tr(row.kind);
    const member = row.kind === "Member" || row.kind === "Membership"
      ? people.get(row.member || row.newMember || row.id) : null;
    const donor = row.kind === "Donation" || row.parent ? donors.get(donorId(row)) : null;
    head.append(
      donor ? profileName(donor, "donor", local) :
        member ? profileName(member, "member", local) :
        expense && !row.deleted ? profileName(row, "expense", local) : node("span", label),
      node(
        "b",
        row.amount
          ? (neutral ? "" : expense ? "−" : "+") + money(row.amount)
          : "",
      ),
    );
    article.append(
      head,
      node(
        "p",
        [
          tr(row.deleted ? "Deletion" : row.source || row.kind),
          tr(row.category),
          row.date?.split("-").reverse().join("/"),
          tr(row.method),
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    if (row.pledge) {
      const pledge = (local ? projected : official).promises.find((p) => p.id === row.id);
      if (pledge) article.append(node("strong", tr("Promised") + " " + money(pledge.pledge) +
        " · " + tr("Received") + " " + money(pledge.paid) + " · " + tr("Pending") + " " + money(pledge.pending)));
    }
    if (row.pledgeId) article.append(node("small", (isAssamese() ? "প্ৰতিশ্ৰুতিৰ কিস্তি " : "Payment for pledge ") + row.pledgeId.slice(-6)));
    if (expenseText(row)) article.append(node("strong", expenseText(row)));
    if (row.kind === "Income")
      article.append(
        node(
          "p",
          tr("Historical income excluded from totals. Use Actions to delete with a PIN. Only an admin can classify it."),
        ),
      );
    if (row.excess && !row.parent)
      article.append(node("p", money(row.excess) + (isAssamese() ? " অনুদানত যোগ হৈছে" : " allocated to donations")));
    article.append(
      node(
        "small",
        [
          row.id,
          row.createdAt
            ? new Date(row.createdAt * 1000).toLocaleTimeString("en-IN")
            : "",
          row.createdBy ? (isAssamese() ? "লিখিছে " : "Created by ") + row.createdBy : "",
          row.modifiedBy ? (isAssamese() ? "সংশোধন কৰিছে " : "Modified by ") + row.modifiedBy : "",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      node("br"),
      badge(row),
      actions(row.parent ? s.ledger.find((r) => r.id === row.parent) : row),
    );
    if (!row.deleted && !local)
      addPaymentShortcut(article, donor || member, donor ? "donor" : "member", false, false);
    const toggle = article.querySelector("summary");
    toggle.setAttribute("aria-label", tr("Actions ▾") + " · " + label);
    toggle.title = tr("Actions ▾");
    toggle.textContent = "⋮";
    list.append(article);
  });
}
function expenseText(row) {
  return (isAssamese() ? row.descriptionAs : row.descriptionEn) || row.reason ||
    row.descriptionEn || row.descriptionAs || "";
}

// paidBy remains a readable snapshot for historical reports, including free text.
// IDs are only for restoring checkbox selections when editing an expense.
function expensePayers(fields, field, people, initial) {
  const members = people.filter(person => !person.implicit)
    .sort((a, b) => a.label.localeCompare(b.label));
  const byId = new Map(members.map(person => [person.id, person]));
  const selected = new Set(initial.payerIds || []);
  const names = () => [...selected].map(id => byId.get(id).label).join(", ");
  let manual = initial.paidBy || "";
  if (selected.size) {
    const prefix = [...selected].every(id => byId.has(id)) && names();
    if (prefix && (manual === prefix || manual.startsWith(prefix + ", ")))
      manual = manual.slice(prefix.length + 2);
    else selected.clear(); // Preserve old names after a rename or removal.
  }

  const group = node("fieldset");
  group.className = "expense-payers";
  const chips = node("div");
  chips.className = "payer-chips";
  const picker = node("details");
  picker.append(node("summary", tr("Select members") + " (" + members.length + ")"));
  const search = node("input");
  search.type = "search";
  search.placeholder = tr("Search members");
  search.setAttribute("aria-label", search.placeholder);
  search.onkeydown = event => {
    if (event.key === "Enter") event.preventDefault();
  };
  const list = node("div");
  list.className = "payer-options";
  const empty = node("small", tr("No matches"));
  const done = button("Done", () => {
    picker.open = false;
    picker.querySelector("summary").focus();
  });
  picker.append(search, list, empty, done);
  group.append(node("legend", tr("Paid by")), chips,
    members.length ? picker : node("small", tr("No registered members yet")));
  fields.append(group);
  const other = field("paidBy", "Other payer names (optional)", "text", false, manual);
  other.maxLength = 500;
  group.append(other.parentElement);
  const value = () => [names(), other.value.trim()].filter(Boolean).join(", ");
  const choices = new Map();
  function refresh() {
    chips.replaceChildren();
    for (const id of selected) {
      const person = byId.get(id);
      const chip = button("", () => {
        const input = choices.get(id);
        input.checked = false;
        input.dispatchEvent(new Event("change"));
      });
      chip.textContent = person.label + " ×";
      chip.setAttribute("aria-label", tr("Remove payer") + " " + person.label + " " + id.slice(0, 6));
      chips.append(chip);
    }
    other.dispatchEvent(new Event("input"));
  }
  for (const person of members) {
    const label = node("label");
    const input = node("input");
    input.type = "checkbox";
    input.checked = selected.has(person.id);
    input.onchange = () => {
      if (input.checked) selected.add(person.id);
      else selected.delete(person.id);
      refresh();
    };
    choices.set(person.id, input);
    label.append(input, memberLabel(person.label), node("small", person.id.slice(0, 6)));
    list.append(label);
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    for (const person of members)
      choices.get(person.id).parentElement.hidden =
        !(person.label + " " + person.id).toLowerCase().includes(query);
    empty.hidden = !!list.querySelector("label:not([hidden])");
  }
  search.oninput = filter;
  picker.ontoggle = () => {
    if (!picker.open) {
      search.value = "";
      filter();
    }
  };
  other.oninput = () => other.setCustomValidity(
    value().length > 500 ? tr("Payer names must fit within 500 characters.") : "",
  );
  filter();
  refresh();
  return { value, ids: () => [...selected] };
}

function expensePreview(form, fields, field, sessionToken, payers) {
  const titleBox = node("div");
  titleBox.className = "expense-titles";
  const titleAction = button("AI title", () => run(true, true));
  titleAction.hidden = !sessionToken;
  const titleStatus = node("small");
  titleStatus.setAttribute("role", "status");
  const titleAs = field("titleAs", "Expense title");
  const titleEn = field("titleEn", "English title");
  titleAs.lang = "as";
  titleEn.lang = "en";
  const titles = [titleAs, titleEn];
  const hasTitles = () => titles.some(input => input.value.trim());
  function revealTitles() {
    for (const input of titles) input.parentElement.hidden = false;
    // Keep the original prompt for regeneration without duplicating the editable title.
    const purpose = form.elements.label.parentElement;
    if (titleAs.value && !titleBox.contains(purpose)) {
      purpose.before(titleAs.parentElement);
      purpose.firstChild.textContent = tr("Original purpose");
      titleBox.append(purpose);
    }
  }
  titleBox.append(titleAction, titleStatus, titleAs.parentElement, titleEn.parentElement);
  fields.querySelector(".expense-tip").after(titleBox);
  for (const input of titles) input.parentElement.hidden = !hasTitles();
  titleBox.hidden = !sessionToken && !hasTitles();
  if (hasTitles()) revealTitles();
  const panel = node("details");
  panel.className = "expense-preview";
  panel.append(node("summary", tr("AI descriptions · English + অসমীয়া")));
  const hint = node("small", tr(sessionToken
    ? "Gemini, Groq or Cloudflare receives purpose, category and location. Keep personal details out of these fields. Payer spelling stays unchanged."
    : "Enable Data Sync before opening a new expense to use AI. You can write both descriptions here."));
  const auto = node("input");
  auto.type = "checkbox";
  const toggle = node("label");
  toggle.append(auto, document.createTextNode(tr("Auto-generate")));
  const status = node("small");
  status.setAttribute("role", "status");
  const generate = button("Generate", () => run(true));
  const actions = node("div");
  actions.append(toggle, generate);
  actions.hidden = !sessionToken;
  if (sessionToken) titleBox.prepend(hint);
  else panel.append(hint);
  panel.append(actions, status);
  const en = field("descriptionEn", "English description", "textarea");
  const as = field("descriptionAs", "অসমীয়া", "textarea");
  en.lang = "en";
  as.lang = "as";
  for (const input of [en, as]) {
    input.rows = 4;
    panel.append(input.parentElement);
  }
  fields.append(panel);
  const hasText = () => !!(en.value.trim() || as.value.trim());
  panel.open = !!sessionToken || hasText();
  const { label, amount, category, custom, location, paidBy } = form.elements;
  const facts = () => ({
    purpose: label.value.trim(), location: location.value.trim(), paidBy: payers.value(),
    category: category.value === "Custom Category" ? custom.value.trim() : category.value,
    amount: Math.round(amount.valueAsNumber * 100),
  });
  let timer, serial = 0, modified = hasText(), stale = false;
  const titleSource = () => {
    const {purpose, location, category} = facts();
    return {purpose, location, category};
  };
  const titleKey = () => JSON.stringify(titleSource());
  let titleOrigin = titleKey();
  let editedTitle = hasTitles();
  let lastProvider = "";
  let last = hasText() ? JSON.stringify(facts()) : "";
  function idle(text = "", titleOnly = false) {
    clearTimeout(timer);
    timer = undefined;
    serial++;
    titleAction.disabled = false;
    titleAction.textContent = tr(hasTitles() ? "Regenerate title" : "AI title");
    titleStatus.textContent = titleOnly ? tr(text) :
      hasTitles() && titleKey() !== titleOrigin ? tr("Review the title after changing the details.") : "";
    generate.disabled = false;
    generate.textContent = tr(hasText() ? "Regenerate" : "Generate");
    status.textContent = titleOnly ? "" : tr(text);
    panel.setAttribute("aria-busy", "false");
  }
  function changed() {
    const same = JSON.stringify(facts()) === last;
    stale = hasText() && !same;
    idle(stale ? "Details changed. Review or regenerate both descriptions." : "");
    if (auto.checked && !modified && !same && amount.value && amount.validity.valid)
      timer = setTimeout(() => run(false), 1100);
  }
  for (const input of [label, amount, category, custom, location, paidBy])
    input.addEventListener("input", changed);
  for (const input of [en, as]) input.oninput = () => {
    modified = hasText();
    auto.checked = false;
    stale = false;
    last = JSON.stringify(facts());
    idle();
  };
  for (const input of titles) input.oninput = () => {
    editedTitle = hasTitles();
    titleOrigin = titleKey();
    idle();
  };
  auto.onchange = changed;
  function authorized() {
    return sessionToken && active() && sessionToken === token && panel.isConnected && $id("editor").open;
  }
  async function run(manual, titleOnly = false) {
    if (!authorized()) return idle("Reopen with Data Sync enabled.", titleOnly);
    const body = facts();
    if (titleOnly && !body.purpose && !body.location)
      return idle("Enter a few words or a location first.", true);
    if (titleOnly && editedTitle && !confirm(tr("Replace the saved or edited titles?"))) return;
    if (!titleOnly && !paidBy.validity.valid) return idle("Payer names must fit within 500 characters.");
    if (!titleOnly && (!body.category || !body.amount || !amount.validity.valid || (!manual && !body.purpose && !body.location)))
      return idle("Enter the amount and category. For auto-generation, add a place or a short purpose.");
    if (!titleOnly && modified && !confirm(tr("Replace both descriptions with new AI drafts?"))) {
      auto.checked = false;
      return;
    }
    const mode = titleOnly ? "titles" : editedTitle || (hasTitles() && titleKey() === titleOrigin)
      ? "descriptions" : "both";
    idle(titleOnly ? "Writing titles…" : "Generating both descriptions…", titleOnly);
    const id = serial;
    panel.setAttribute("aria-busy", "true");
    titleAction.disabled = generate.disabled = true;
    try {
      const repeat = titleOnly ? hasTitles() : hasText() && last === JSON.stringify(body);
      const preferGroq = manual && repeat && lastProvider !== "Groq";
      const source = titleOnly ? titleSource() : body;
      const data = await request("expense-description", { ...source, mode, preferGroq });
      if (serial !== id || !authorized()) return;
      lastProvider = data.provider;
      if (mode !== "descriptions") {
        titleAs.value = data.titleAs;
        titleEn.value = data.titleEn;
        titleOrigin = titleKey();
        editedTitle = false;
        revealTitles();
      }
      if (titleOnly) {
        idle("Check and edit both titles before saving.", true);
        titleStatus.textContent = lastProvider + " · " + titleStatus.textContent;
        return;
      }
      en.value = data.descriptionEn;
      as.value = data.descriptionAs;
      last = JSON.stringify(body);
      modified = stale = false;
      idle(mode === "both" ? "Review the titles above and both descriptions." : "Check both drafts and edit before saving.");
      if (lastProvider) status.textContent = lastProvider + " · " + status.textContent;
    } catch (error) {
      if (serial === id) idle(error.expenseHint || "AI unavailable. Retry or write the descriptions yourself.", titleOnly);
    }
  }
  idle();
  $id("editor").addEventListener("close", () => idle(), { once: true });
  return () => {
    if (hasTitles() && titleOrigin !== titleKey() && !confirm(tr("Details changed. Keep these titles?"))) return false;
    if (stale && !confirm(tr("Details changed. Save with the current descriptions?"))) return false;
    if ((generate.disabled || timer) && !confirm(tr("Save without waiting for AI?"))) return false;
    idle();
    return true;
  };
}

function waiverText(label, member) {
  const format = value => isAssamese()
    ? money(value).replace(/[0-9]/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)])
    : money(value);
  return tr(label).replace("{paid}", format(member.paid)).replace("{pending}", format(member.pending));
}

function openWaiver(member, sessionToken, revision) {
  const dialog = $id("waiver");
  const password = $id("waiver-password");
  const error = $id("waiver-error");
  const form = $id("waiver-form");
  const change = {op: "waive", item: {id: member.id}, version: member.version, revision, pending: member.pending, requestId: uid()};
  $id("waiver-summary").textContent = waiverText(
    "For financial hardship only. Accept {paid} already paid as the full fee and waive the remaining {pending}. No new money will be recorded.", member);
  $id("approve-waiver").textContent = waiverText("Approve {pending} waiver", member);
  $id("waiver-member").textContent = member.label + " · ID " + member.id.slice(-6);
  error.textContent = "";
  form.reset();
  dialog.onclose = () => { form.reset(); form.onsubmit = null; };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    for (const el of form.querySelectorAll("button")) el.disabled = true;
    try {
      if (!canManageRecords() || token !== sessionToken) throw Error("Enable Data Sync");
      if (snapshot.revision !== revision) throw Error("Entry changed on another device. Refresh and review.");
      if (drafts().some(c => c.item.id === member.id || c.item.member === member.id ||
          member.history.some(r => r.id === c.item.id))) throw Error("Review the existing local change first.");
      // Never pass the password or an approval through the offline draft queue.
      const response = request("report-sync", {change, password: password.value});
      password.value = "";
      const data = await response;
      if (!active() || token !== sessionToken) return;
      dialog.close();
      $id("editor").close();
      preview = false;
      accept(data);
      message(waiverText("{pending} waived. Membership fee settled.", member));
      if (activityToken && $id("activity").open) await loadActivity();
    } catch (e) {
      password.value = "";
      const reason = e.message === "Incorrect activity password." ? "Incorrect special password."
        : e.message === "Activity password is not configured." ? "Special password is not configured." : e.message;
      error.textContent = tr(reason);
    } finally {
      setBusy(false);
      for (const el of form.querySelectorAll("button")) el.disabled = false;
    }
  };
  dialog.showModal();
}

function edit(kind, row = null, memberId = "", due = null) {
  if (["Expense", "Member"].includes(kind) && row && !canManageRecords()) return;
  const form = $id("entry"),
    fields = $id("fields");
  let reviewExpense, payers;
  const originalKind = kind;
  const isLocal = !!row?.local;
  const willSync = active() && !isLocal;
  const formToken = token;
  const initial = row || {};
  const pledgeId = initial.pledgeId || (kind === "Donation" ? due?.id : "");
  const account = willSync ? official : projected;
  const parent = account.promises.find((p) => p.id === pledgeId);
  const linked = account.promises.find((p) => p.id === initial.id);
  const alreadyPaid = linked ? linked.paid - linked.amount : 0;
  if (pledgeId && !parent) return alert(tr("Publish the donation pledge first."));
  const original = pending.find((c) => c.item.id === row?.id)?.item;
  const id = row?.id || uid();
  /** @param {string | Array<string | string[]>} type */
  function field(
    key,
    label,
    type = "text",
    required = false,
    value = initial[key] || "",
  ) {
    const wrap = node("label", tr(label) + (required ? " *" : ""));
    const input =
      /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (
        document.createElement(
          Array.isArray(type)
            ? "select"
            : type === "textarea"
              ? "textarea"
              : "input",
        )
      );
    input.name = key;
    input.required = required;
    if (input instanceof HTMLSelectElement && Array.isArray(type)) {
      for (const choice of type)
        input.add(
          Array.isArray(choice)
            ? new Option(choice[0] ? choice[1] : tr(choice[1]), choice[0])
            : new Option(tr(choice), choice),
        );
    } else if (input instanceof HTMLInputElement && typeof type === "string")
      input.type = type;
    if (input instanceof HTMLInputElement && type === "checkbox")
      input.checked = !!value;
    else if (type !== "file" && value !== "") input.value = value;
    if (
      !(input instanceof HTMLSelectElement) &&
      typeof type === "string" &&
      ["text", "tel", "textarea"].includes(type)
    )
      input.maxLength = ["remarks", "reason", "descriptionEn", "descriptionAs"].includes(key) ? 500 : 100;
    fields.append(wrap);
    wrap.append(input);
    return input;
  }
  function build() {
    fields.replaceChildren();
    if (originalKind === "Income") {
      if (kind === "Income") kind = "Donation";
      const select = field(
        "classification",
        "Classify as",
        ["Donation", "Membership"],
        true,
        kind,
      );
      select.onchange = () => {
        kind = select.value;
        build();
      };
    }
    if (kind === "Membership") {
      const choices = (willSync ? official : projected).people.filter(
        (m) => !m.implicit,
      );
      const member = /** @type {HTMLSelectElement} */ (
        field(
          "member",
          "Member",
          [
            ["", "New member"],
            ...choices.map((m) => [m.id, m.label + " · " + m.id.slice(0, 6)]),
          ],
          false,
          memberId || initial.member || "",
        )
      );
      if (due) member.disabled = true;
      if ((initial.member || memberId) && !member.value)
        member.add(
          new Option(
            tr("Member unavailable"),
            initial.member || memberId,
            true,
            true,
          ),
        );
      const name = field(
        "label",
        "New member name (optional)",
        "text",
        false,
        initial.member ? "" : initial.label || "",
      );
      const phone = field(
        "phone",
        "Phone number",
        "tel",
        false,
        initial.member ? "" : initial.phone || "",
      );
      const village = field("village", "Address or village", "text", false,
        initial.member ? "" : initial.village || "");
      member.onchange = () => {
        for (const input of [name, phone, village]) {
          input.disabled = !!member.value;
          input.parentElement.hidden = input.disabled;
        }
      };
      member.dispatchEvent(new Event("change"));
    } else if (kind === "Member") {
      field("label", row ? "Member name" : "Member name (optional)", "text", !!row);
      field("phone", "Phone number", "tel");
      field("village", "Address or village");
    } else if (kind === "Donation" && parent) {
      fields.append(node("strong", parent.label + " · " + money(parent.pending) + (isAssamese() ? " বাকী" : " pending")));
      field("collector", "Collected by");
    } else if (kind === "Donation") {
      const anon = /** @type {HTMLInputElement} */ (
        field("anonymous", "Anonymous donation", "checkbox")
      );
      const personal = [
        field("label", "Donor name"),
        field("phone", "Phone number", "tel"),
        field("village", "Address or village"),
      ];
      anon.onchange = () =>
        personal.forEach((el) => {
          el.disabled = anon.checked;
          el.parentElement.hidden = anon.checked;
        });
      anon.dispatchEvent(new Event("change"));
      field("collector", "Collected by");
    } else {
      const purpose = field("label", "Expense title / purpose");
      purpose.placeholder = tr("e.g. bus ka kiraya");
      const place = field("location", "Location");
      place.placeholder = tr("e.g. Guwahati");
      const tip = node("small", tr("Type or dictate a few words in Hinglish, English or Assamese."));
      tip.className = "expense-tip";
      fields.append(tip);
      const custom = initial.category && !categories.includes(initial.category);
      const category = field(
        "category",
        "Expense category",
        [["", "Choose a category"], ...categories],
        true,
        custom ? "Custom Category" : initial.category || "",
      );
      const other = field(
        "custom",
        "Custom category",
        "text",
        false,
        custom ? initial.category : "",
      );
      category.onchange = () => {
        other.required = category.value === "Custom Category";
        other.parentElement.hidden = !other.required;
      };
      category.dispatchEvent(new Event("change"));
      payers = expensePayers(fields, field, account.people, initial);
    }
    if (kind !== "Member") {
      const amount = /** @type {HTMLInputElement} */ (
        field(
          "amount",
          kind === "Expense" ? "Expense amount (₹)" : "Amount received (₹)",
          "number",
          true,
          initial.amount != null ? initial.amount / 100 : due ? due.pending / 100 : "",
        )
      );
      amount.min = "0.01";
      amount.step = "0.01";
      amount.max = due ? String(due.pending / 100) : "100000000";
      amount.inputMode = "decimal";
      amount.readOnly = originalKind === "Income";
      if (parent) amount.max = String((parent.pending + (initial.amount || 0)) / 100);
      if (kind === "Expense") {
        field("paidTo", "Paid to");
        reviewExpense = expensePreview(form, fields, field, willSync ? formToken : "", payers);
        field("reason", "Detailed expense reason (optional)", "textarea");
        const file = /** @type {HTMLInputElement} */ (
          field("file", "Receipt image (up to 350 KB)", "file")
        );
        file.accept = "image/jpeg,image/png,image/webp";
      }
      if (kind === "Donation" && !parent) {
        const pledge = /** @type {HTMLInputElement} */ (field(
          "pledge", "Total promised (₹)", "number", !!alreadyPaid,
          initial.pledge ? initial.pledge / 100 : "",
        ));
        pledge.placeholder = tr("Optional for paid donations");
        pledge.inputMode = "decimal";
        pledge.step = "0.01";
        pledge.min = "0.01";
        pledge.max = "100000000";
        const hint = node("p");
        hint.className = "pledge-note";
        hint.setAttribute("aria-live", "polite");
        fields.append(hint);
        const anon = /** @type {HTMLInputElement} */ (fields.querySelector('[name="anonymous"]'));
        const name = /** @type {HTMLInputElement} */ (fields.querySelector('[name="label"]'));
        const update = () => {
          const promised = Math.round(Number(pledge.value) * 100);
          const left = promised - alreadyPaid - Math.round(Number(amount.value) * 100);
          amount.min = promised ? "0" : "0.01";
          anon.disabled = !!promised || !!alreadyPaid;
          pledge.disabled = anon.checked;
          name.required = !!promised;
          name.setCustomValidity(promised && (!name.value.trim() || name.value.trim().toLowerCase() === "anonymous")
            ? tr("Enter the donor’s name for a pledge.") : "");
          pledge.setCustomValidity(promised && left < 0 ? tr("The promised total must cover all payments.") : "");
          hint.hidden = anon.checked;
          hint.textContent = promised
            ? (alreadyPaid ? money(alreadyPaid) + (isAssamese() ? " পৰৱৰ্তী কিস্তিত · " : " in later payments · ") : "") +
              (left < 0 ? tr("Payments exceed the promised total.") : tr("Pending") + " " + money(left) + (left ? (isAssamese() ? " · ছিংকৰ পিছত দাতাৰ নাম আৰু বাকী ধন সকলোৱে দেখিব।" : " · The donor name and balance will be public after sync.") : ""))
            : tr("For a pending donation, enter the donor’s name and total promised. Enter 0 received if unpaid.");
        };
        for (const input of [amount, pledge, anon, name]) input.addEventListener("input", update);
        update();
      }
      field(
        "date",
        kind === "Membership" ? "Payment date" : kind + " date",
        "date",
        true,
        initial.date || today(),
      );
      field(
        "method",
        "Payment method",
        methods,
        true,
        initial.method || "Cash",
      );
      field("reference", "Transaction reference");
      field("remarks", "Remarks", "textarea");
    }
  }
  build();
  const waiverButton = $id("waive-fee");
  waiverButton.hidden = !(kind === "Membership" && due && willSync && canManageRecords() && allowedSync("waive") &&
    due.paid > 0 && due.pending > 0 && !due.waived);
  waiverButton.onclick = null;
  if (!waiverButton.hidden) {
    waiverButton.textContent = waiverText("Financial hardship · Waive {pending} instead", due);
    const revision = snapshot.revision;
    form.elements.namedItem("member").addEventListener("change", () => {
      waiverButton.hidden = form.elements.namedItem("member").value !== due.id;
    });
    waiverButton.onclick = () => openWaiver(due, formToken, revision);
  }
  $id("title").textContent = due ? tr("Record payment") + " · " + due.label : tr((row ? "Edit " : "Add ") + originalKind);
  $id("notice").textContent = willSync
    ? tr("This will update the official report.")
    : tr("Local Only · Saved in this browser.");
  if (kind === "Expense") {
    $id("notice").textContent += " " + tr(expenseNotice);
  }
  $id("save").textContent = willSync ? tr("Save and sync") : tr("Save locally");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (reviewExpense && !reviewExpense()) return;
    const item = { id, kind };
    for (const [k, v] of new FormData(form)) {
      if (typeof v !== "string" || ["classification", "custom"].includes(k))
        continue;
      if (v.trim()) item[k] = v.trim();
    }
    if (kind === "Member" && row && !item.label) {
      $id("notice").textContent = tr("Enter a member name.");
      return;
    }
    if (kind === "Expense" && payers.ids().length) {
      item.payerIds = payers.ids();
      item.paidBy = payers.value();
    }
    if (due && kind === "Membership") item.member = due.id;
    if (kind === "Membership" && !item.member)
      item.newMember = original?.newMember || uid();
    if (item.amount) item.amount = Math.round(Number(item.amount) * 100);
    if (item.pledge) item.pledge = Math.round(Number(item.pledge) * 100);
    if (parent) {
      item.pledgeId = parent.id;
      item.label = parent.label;
    }
    if (item.anonymous) item.anonymous = true;
    if (kind === "Donation" && !item.label) item.label = "Anonymous";
    if (item.category === "Custom Category")
      item.category = form.custom.value.trim();
    if (kind === "Expense" && !item.label) item.label = item.location || item.titleAs || item.titleEn;
    if (kind === "Expense" && (!item.category || !item.label)) {
      $id("notice").textContent =
        tr("Select a category and enter a place or purpose.");
      return;
    }
    try {
      const file = form.file?.files[0];
      if (file) {
        if (file.size > 350000)
          throw Error("Choose an image smaller than 350 KB.");
        item.receipt = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } else if (original?.receipt) item.receipt = original.receipt;
      if (willSync && (!active() || formToken !== token))
        throw Error("Sync expired. Reopen this form to save locally.");
      if (due) {
        const current = paymentDue(willSync ? official : projected, kind === "Membership" ? "member" : "donor", due.id);
        if (current?.pending !== due.pending || current.label !== due.label)
          throw Error("Entry changed on another device. Refresh and review.");
      }
      await save(item, row, "save", "", due);
      $id("editor").close();
      if (due && $id("details").open) $id("details").close();
    } catch (error) {
      $id("notice").textContent = tr(error.message);
    }
  };
  $id("editor").showModal();
}
for (const el of document.querySelectorAll("[data-add]"))
  if (el instanceof HTMLButtonElement) el.onclick = () => edit(el.dataset.add);
for (const el of document.querySelectorAll("[data-close]"))
  if (el instanceof HTMLButtonElement)
    el.onclick = () => el.closest("dialog").close();
for (const key of [
  "query",
  "from",
  "to",
  "category",
  "method",
  "kind",
  "sort",
  "status",
]) {
  $id(key).oninput = () => {
    if (key === "from" || key === "to") {
      activePeriod = "";
      historyToggle.setAttribute("aria-expanded", "false");
    }
    if (key === "status" && $id(key).value) {
      local = $id(key).value !== "Synchronized";
      render();
    } else renderHistory();
  };
}
$id("find").oninput = renderPeople;
$id("preview").onclick = () => {
  preview = !preview;
  render();
};
$id("published").onclick = () => {
  local = false;
  $id("status").value = "";
  render();
};
$id("drafts").onclick = () => {
  local = true;
  $id("status").value = "";
  render();
};
$id("refresh").onclick = refresh;
for (const key of ["pdf", "detailed-pdf", "local-pdf", "private-pdf", "member-pending-pdf", "all-members-pdf", "donor-pending-pdf", "donor-received-pdf"]) {
  $id(key).onclick = async () => {
    const trigger = $id(key);
    trigger.disabled = true;
    try {
      const data = await request("report-feed");
      if (key === "private-pdf" && data.role !== "Super Admin")
        throw Error("Administrator access required.");
      const rows =
        key === "local-pdf" ? merge(data.entries, drafts()) : data.entries;
      await exportLedger(calculateLedger(rows), {asOf: data.asOf, actor: data.actor}, key);
    } catch (error) {
      message((isAssamese() ? "PDF তৈয়াৰ হোৱা নাই। " : "PDF export failed. ") + tr(error.message));
    } finally {
      trigger.disabled = false;
    }
  };
}
languagePicker.onchange = () => {
  applyLanguage();
  message("");
  render();
};
let activityToken = "";
let activityTimer;
function lockActivity() {
  clearTimeout(activityTimer);
  if (activityToken) {
    $id("details").close();
    $id("info").replaceChildren();
  }
  activityToken = "";
  $id("activity-password").value = "";
  $id("activity-error").textContent = "";
  updateActivity();
}
$id("activity-lock").onclick = lockActivity;
$id("activity-login").onsubmit = async (event) => {
  event.preventDefault();
  const field = $id("activity-password");
  const sessionToken = token;
  const serial = activityRequest;
  if (!active() || field.disabled) return;
  field.disabled = true;
  try {
    const result = await request("activity-authorize", {password: field.value});
    if (serial !== activityRequest || !active() || token !== sessionToken || !$id("activity").open) return;
    activityToken = result.token;
    $id("activity-error").textContent = "";
    activityTimer = setTimeout(lockActivity, 300000);
    updateActivity();
  } catch (error) {
    if (serial === activityRequest) $id("activity-error").textContent = tr(error.message);
  } finally {
    field.value = "";
    field.disabled = false;
  }
};
let activityRequest = 0;
let activityCursor = 0;
let activityKey = "";
const activityList = $id("activity-list");
const activityNote = $id("activity-note");
const deletedOnly = () => $id("activity-deleted").getAttribute("aria-pressed") === "true";

function updateActivity() {
  const synced = active() && !!snapshot?.role;
  const enabled = synced && !!activityToken;
  $id("activity").hidden = !!snapshot?.personal && !snapshot.owner;
  window.updateSyncPanel?.(enabled && snapshot?.owner && $id("activity").open);
  $id("unlock-activity").hidden = synced;
  $id("activity-login").hidden = !synced || enabled;
  $id("activity-body").hidden = !enabled;
  if (!enabled || !$id("activity").open) {
    activityRequest++;
    activityKey = "";
    activityList.replaceChildren();
    activityNote.textContent = "";
    return;
  }
  const key = [snapshot.revision, deletedOnly(), languagePicker.value].join("/");
  if (activityKey !== key) {
    activityKey = key;
    loadActivity();
  }
}
async function loadActivity(more = false) {
  if (!active() || !snapshot?.role || !activityToken) return;
  const serial = ++activityRequest;
  if (!more) activityList.replaceChildren();
  $id("activity-more").hidden = true;
  activityNote.textContent = tr("Loading…");
  const query = new URLSearchParams({deleted: deletedOnly() ? "1" : "0"});
  if (more) query.set("before", String(activityCursor));
  try {
    const result = await request("cashbook-activity?" + query);
    if (serial !== activityRequest || !active()) return;
    for (const entry of result.items) {
      const article = node("article");
      const name = entry.label && entry.label !== "Anonymous" ? entry.label : tr(entry.label || entry.kind);
      const amount = [entry.before, entry.after].filter(v => v != null)
        .map(money).filter((v, i, a) => !i || v !== a[i - 1]).join(" → ");
      const when = new Date(entry.at * 1000).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium",
      });
      const line = node("div");
      line.append(node("strong", [tr(entry.action), tr(entry.kind), name === tr(entry.kind) ? "" : name, amount].filter(Boolean).join(" · ")),
        node("small", when + " IST · " + entry.actor + " · #" + entry.id.slice(-6)));
      article.append(line);
      if (deletedOnly()) {
        if (entry.backup) article.append(button("Restore", () => restoreEntry(entry, line)));
      } else {
        const remove = button("Delete", () => deleteActivity(entry, line));
        remove.className = "remove-activity";
        article.append(remove);
      }
      activityList.append(article);
      activityCursor = entry.version;
    }
    activityNote.textContent = activityList.childElementCount ? "" : tr("No matches");
    $id("activity-more").hidden = !result.more;
  } catch (error) {
    if (serial !== activityRequest) return;
    activityNote.textContent = tr(error.message);
    $id("activity-more").hidden = !more;
  }
}
async function deleteActivity(entry, line) {
  if (!active() || !activityToken || busy) return;
  if (!confirm(tr("Delete this activity from history? The financial entry and backup will stay unchanged.") + "\n" + line.innerText)) return;
  const grant = activityToken;
  setBusy(true);
  try {
    await request("cashbook-activity/delete", {activityId: entry.activityId});
    if (grant === activityToken) { await loadActivity(); window.refreshSyncPanel?.(); }
  } catch (error) {
    if (grant === activityToken) activityNote.textContent = tr(error.message);
  } finally {
    setBusy(false);
  }
}
async function restoreEntry(entry, line) {
  if (!active() || busy || !confirm(tr("Restore this entry to the official report?") + "\n" + line.innerText)) return;
  const sessionToken = token;
  setBusy(true);
  try {
    const result = await request("report-sync", {change: {
      op: "restore", item: {id: entry.id}, backup: entry.backup,
      version: entry.version, requestId: uid(),
    }});
    if (sessionToken !== token) return;
    accept(result);
    message(tr("Restored"));
  } catch (error) {
    if (sessionToken === token) activityNote.textContent = tr(error.message);
    refresh();
  } finally {
    setBusy(false);
  }
}
$id("activity").ontoggle = () => $id("activity").open ? updateActivity() : lockActivity();
$id("unlock-activity").onclick = () => authorize();
$id("activity-refresh").onclick = () => loadActivity();
$id("activity-more").onclick = () => loadActivity(true);
for (const id of ["activity-all", "activity-deleted"]) {
  $id(id).onclick = () => {
    $id("activity-all").setAttribute("aria-pressed", String(id === "activity-all"));
    $id("activity-deleted").setAttribute("aria-pressed", String(id === "activity-deleted"));
    updateActivity();
  };
}
window.addEventListener("storage", render);
window.addEventListener("pageshow", () => {
  off();
  message("");
  refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (token && !active()) off();
    refresh();
  }
});
// Realtime carries only a change notification. Read the actual snapshot through Flask.
let connected = false;
function subscribe() {
  const socket = new WebSocket(
    "wss://ettbnqpwleowtqfpsgwo.supabase.co/realtime/v1/websocket?apikey=sb_publishable_QHhM2bgIkUWyKf3dq3qUKg_UVt_eReJ&vsn=1.0.0",
  );
  let heartbeat,
    ref = 0;
  const send = (topic, event, payload) =>
    socket.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
  socket.onopen = () => {
    send("realtime:kawadanga-report", "phx_join", {
      config: {
        broadcast: { self: false, ack: false },
        presence: { enabled: false },
        postgres_changes: [],
        private: false,
      },
    });
    heartbeat = setInterval(() => send("phoenix", "heartbeat", {}), 25000);
  };
  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.event === "phx_reply" && data.ref === "1")
      connected = data.payload.status === "ok";
    if (
      data.event === "broadcast" &&
      data.payload.event === "changed" &&
      !document.hidden
    )
      refresh();
  };
  socket.onclose = () => {
    connected = false;
    clearInterval(heartbeat);
    setTimeout(subscribe, 8000);
  };
}
subscribe();
setInterval(() => {
  if ((!connected || snapshot?.personal) && !document.hidden && !busy) refresh();
}, 5000);
setInterval(() => {
  if (connected && !snapshot?.personal && !document.hidden && !busy) refresh();
}, 60000);
