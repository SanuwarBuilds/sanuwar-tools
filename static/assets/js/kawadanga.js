"use strict";
/** @typedef {{method:HTMLSelectElement,category:HTMLSelectElement,options:HTMLTemplateElement,
 * authorize:HTMLFormElement,entry:HTMLFormElement,progress:HTMLProgressElement,"paid-meter":HTMLProgressElement,
 * access:HTMLDialogElement,editor:HTMLDialogElement,members:HTMLDialogElement,details:HTMLDialogElement}} Controls */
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
let memberFilter = "All",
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
    else map.set(c.item.id, asLocal(c));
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
  const res = await fetch(apiRoot + path, {
    headers,
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    if ([401, 403].includes(res.status) && path === "report-sync") off();
    throw Error(data.error || "Request failed. Please retry.");
  }
  return data;
}
function accept(data) {
  if (data.role && !active()) return;
  if (!snapshot || data.revision >= snapshot.revision) snapshot = data;
  if (!data.role && token) off();
  render();
}
async function refresh() {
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
  clearTimeout(timer);
  expires = 0;
  token = "";
  if (snapshot?.role) {
    snapshot = null;
    for (const dialog of [$id("details"), $id("members"), $id("editor")]) dialog.close();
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
function authorize(change = null) {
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
    : tr("Only new actions will sync for up to 15 minutes. Saved drafts stay on this device.");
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
      $id("access").close();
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
async function save(item, previous, op = "save", reason = "") {
  if (busy) return;
  const change = {
    item,
    op,
    reason,
    version: previous?.version || 0,
    requestId: uid(),
    at: Math.floor(Date.now() / 1000),
  };
  const key = prefix + item.id;
  const send = active() && !previous?.local;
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
function reportIcon(key) {
  const template = /** @type {HTMLTemplateElement} */ (document.getElementById("symbol-" + key));
  return template.content.cloneNode(true);
}
function summaryLine(target, title, value) {
  const row = node("div", tr(title));
  row.className = "row";
  row.append(node("b", value));
  if (target.id === "summary") row.prepend(reportIcon(title));
  target.append(row);
}
function avatar(name) {
  const parts = name.trim().split(/\s+/u);
  const initials = parts.slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  const icon = node("i", initials);
  icon.className = "avatar";
  icon.setAttribute("aria-hidden", "true");
  return icon;
}

function listLimit(control, count, limit) {
  control.hidden = count <= limit;
  const expanded = control.getAttribute("aria-expanded") === "true";
  control.textContent = tr(expanded ? "Show less" : "View all");
  return expanded ? count : limit;
}
function bindExpand(control, update) {
  control.onclick = () => {
    const open = control.getAttribute("aria-expanded") !== "true";
    control.setAttribute("aria-expanded", String(open));
    update();
  };
}
bindExpand($id("all-history"), renderHistory);
bindExpand($id("all-dues"), () => renderDues(preview ? projected : official));
bindExpand($id("toggle-metrics"), () => {
  $id("more-metrics").hidden = $id("toggle-metrics").getAttribute("aria-expanded") !== "true";
});
function distribution(s) {
  const total = s.people.length;
  const target = $id("distribution");
  target.replaceChildren();
  for (const [title, filter, count] of [
    ["Total members", "All", total],
    ["Paid in full", "Fully Paid", s.full],
    ["Partial", "Partially Paid", s.partial],
    ["Unpaid", "Unpaid", s.unpaid],
  ]) {
    if (filter === "Unpaid" && !count) continue;
    const row = button(title, () => showMembers(filter));
    row.disabled = !total;
    row.prepend(node("b", String(count)));
    target.append(row);
  }
  const percent = total ? Math.round(s.full * 100 / total) : 0;
  $id("paid-meter").value = percent;
  $id("paid-label").textContent = percent + (isAssamese() ? "% সম্পূৰ্ণ পৰিশোধ" : "% paid");
}
function renderDues(s) {
  const total = s.pending + s.donationPending;
  $id("dues").hidden = !snapshot;
  $id("due-list").hidden = !total;
  $id("due-empty").hidden = !!total;
  $id("due-total").textContent = money(total);
  const members = s.people.filter((r) => r.pending > 0);
  const donors = s.promises.filter((r) => r.pending > 0);
  const limit = listLimit($id("all-dues"), members.length + donors.length, 2);
  const memberLimit = Math.min(members.length, limit - (donors.length ? 1 : 0));
  function group(id, title, entries, kind) {
    const target = $id(id);
    target.replaceChildren();

    for (const entry of entries) {
      const row = node("div");
      row.className = "row due-person";
      const name = node("span", entry.label);
      name.append(node("em", tr(title)));
      const expected = entry.pledge || initialFee;
      name.append(node("small", (isAssamese()
        ? money(expected) + "ৰ ভিতৰত " + money(entry.paid) + " জমা"
        : money(entry.paid) + " of " + money(expected) + " paid") + " · " + entry.id.slice(-6)));
      row.append(avatar(entry.label), name, node("b", money(entry.pending)));
      if (!preview && !entry.implicit) {
        const pay = button("Pay", () => edit(kind, null,
          kind === "Membership" ? entry.id : "", entry));
        pay.prepend(reportIcon("Pay"));
        row.append(pay);
      }
      target.append(row);
    }
  }
  group("member-dues", "Member", members.slice(0, memberLimit), "Membership");
  group("donor-dues", "Donor", donors.slice(0, limit - memberLimit), "Donation");
}
function renderRoster() {
  const report = preview ? projected : official;
  $id("roster").hidden = !snapshot;
  if (!report) return;

  function group(key, rows, empty) {
    const query = $id(key + "-search").value.trim().toLowerCase();
    const panel = $id(key + "-panel");
    const more = panel.querySelector("button");
    const list = $id(key + "-list");
    const fragment = document.createDocumentFragment();
    const expanded = more.getAttribute("aria-expanded") === "true";
    let count = 0;
    for (const entry of rows) {
      const name = entry.anonymous ? tr("Anonymous") : entry.label;
      if (query && !name.toLowerCase().includes(query) && !entry.id.includes(query)) continue;
      count++;
      if (!expanded && count > 3) continue;
      const row = node("li");
      const identity = node("strong", name);
      const source = entry.source === "Excess Membership Payment" ? tr(entry.source) + " · " : "";
      identity.append(node("small", source + "ID " + entry.id.slice(-6)));
      const amounts = node("b", tr("Paid") + " " + money(entry.fee ?? entry.paid));
      const status = node("small", entry.pending
        ? tr("Pending") + " " + money(entry.pending)
        : tr("Fully paid"));
      if (entry.pending) status.className = "outstanding";
      amounts.append(status);
      row.className = entry.pending ? "waiting" : "settled";
      row.append(avatar(name), identity, amounts);
      fragment.append(row);
    }
    if (!count) fragment.append(node("li", tr(query ? "No matches" : empty)));
    $id(key + "-count").textContent = query ? count + " / " + rows.length : String(count);
    panel.classList.toggle("expanded", expanded);
    more.hidden = !expanded && count <= 3;
    more.textContent = tr(expanded ? "Show less" : "View all");
    list.replaceChildren(fragment);
  }
  group("member", report.people, "No registered members yet");
  group("donor", report.donorRows, "No donations yet");
}
for (const key of ["member", "donor"]) {
  $id(key + "-search").oninput = renderRoster;
  bindExpand($id(key + "-panel").querySelector(".expand"), renderRoster);
}
function render() {
  readPending();
  const rows = snapshot?.entries || [];
  official = calculateLedger(rows);
  projected = calculateLedger(merge(rows, pending));
  const s = preview ? projected : official;
  distribution(s);
  renderDues(s);
  renderRoster();
  $id("scope").textContent = preview
    ? tr("Unofficial local preview")
    : tr("Official report");
  $id("preview").textContent = preview ? tr("Show official") : tr("Local preview");
  for (const key of ["received", "spent", "balance"]) {
    const value = snapshot ? money(s[key]) : "—";
    $id(key).textContent = value;
    $id(key).classList.toggle("long", value.length >= 9);
    $id(key).classList.toggle("very-long", value.length >= 12);
  }
  $id("progress").value = s.percent;
  $id("percent").textContent = s.percent + (isAssamese() ? "% সংগৃহীত" : "% collected");
  $id("metrics").replaceChildren();
  for (const [label, value, filter, style] of [
    ["Registered members", s.people.length, "All"],
    ["Have paid", s.people.length - s.unpaid, "Paid"],
    ["Fully paid", s.full, "Fully Paid", "full"],
    ["Partially paid", s.partial, "Partially Paid", "partial"],
    ["Unpaid", s.unpaid, "Unpaid", "unpaid"],
    ["Expected", money(s.expected), "All"],
    ["Fees received", money(s.fees), "Paid"],
    ["Pending fees", money(s.pending), "Pending"],
    ["Excess donations", money(s.extra), "Excess"],
    ["Collection", s.percent + "%", "All"],
  ]) {
    const el = button(label, () => showMembers(filter));
    el.className = style || "";
    el.append(node("strong", String(value)));
    $id("metrics").append(el);
  }
  $id("summary").replaceChildren();
  $id("extra-summary").replaceChildren();
  for (const [label, value] of [
    ["Membership", money(s.fees)],
    ["Donations", money(s.direct + s.extra)],
    ["Pending donations", money(s.donationPending)],
    ["Cash received", money(s.cash)],
    ["Online received", money(s.online)],
    ["Donor records with payments", s.donors],
    ["Expense entries", s.expenses.length],
    ["Financial entries", s.ledger.length],
  ]) {
    summaryLine($id(["Membership", "Donations"].includes(String(label)) ? "summary" : "extra-summary"), label, value);
  }
  $id("categories").replaceChildren();
  for (const [name, n] of s.categories)
    summaryLine($id("categories"), name, money(n));
  $id("private-pdf").hidden = snapshot?.role !== "Super Admin";
  $id("drafts").textContent = tr("On this device") + " (" + pending.length + ")";
  $id("draft-alert").hidden = !pending.length || local;
  $id("draft-alert").textContent = $id("drafts").textContent + " ›";
  if (local) showHistoryOptions(true);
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
}
function badge(row) {
  const b = node("span", tr(statusOf(row)));
  b.className = "badge " + (row.failed ? "failed" : row.local ? "local" : "");
  return b;
}
async function deleteEntry(row) {
  if (busy) return;
  if (row.kind === "Member" && [official, projected].some((report) =>
    report.people.some((person) => person.id === row.id && person.history.length)
  )) {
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
  const toggle = node("summary", "⋮");
  toggle.setAttribute("aria-label", tr("Actions ▾"));
  toggle.title = tr("Actions ▾");
  menu.append(toggle);
  menu.append(button("View Details", () => details(row)));
  const writable = row.local || snapshot?.role;
  if (
    writable &&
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
    !writable || (legacy && snapshot?.role !== "Super Admin");
  if (!row.deleted) menu.append(editAction);
  if (!row.deleted) {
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
  for (const [key, value] of Object.entries(row)) {
    if (
      ["receipt", "bill", "history", "local", "failed", "deleted"].includes(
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
          const log = await request("cashbook-history/" + row.id);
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
function showMembers(filter) {
  memberFilter = filter;
  $id("find").value = "";
  renderPeople();
  $id("members").showModal();
}
function renderPeople() {
  const people = (preview ? projected : official).people;
  $id("member-title").textContent = tr(memberFilter) + (isAssamese() ? " সদস্য" : " members");
  const list = $id("people");
  list.replaceChildren();
  let count = 0;
  for (const m of people) {
    if (!(
      memberFilter === "All" ||
      memberFilter === m.status ||
      (memberFilter === "Paid" && m.paid) ||
      (memberFilter === "Pending" && m.pending) ||
      (memberFilter === "Excess" && m.excess)
    ))
      continue;
    if (
      ![m.id, m.label, m.phone]
        .join(" ")
        .toLowerCase()
        .includes($id("find").value.toLowerCase())
    )
      continue;
    const article = node("article");
    const title = node("strong", ++count + ". " + m.label + " · " + tr(m.status));
    title.className = !m.paid ? "unpaid" : m.pending ? "partial" : "full";
    article.append(
      title,
      node(
        "p",
        [
          m.phone,
          tr("Required") + " " + money(initialFee),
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
    article.append(
      button("Add installment", () => edit("Membership", null, m.id)),
    );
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
function showHistoryOptions(open) {
  $id("history-options").hidden = !open;
  $id("filter-toggle").setAttribute("aria-expanded", String(open));
}
$id("filter-toggle").onclick = () => showHistoryOptions($id("history-options").hidden);
$id("draft-alert").onclick = () => $id("drafts").click();
function renderHistory() {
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
    if (
      (val("from") && r.date < val("from")) ||
      (val("to") && r.date > val("to"))
    )
      return false;
    return [r.label, r.phone, r.id, r.reason, r.category, r.remarks, r.member]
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
  $id("hint").textContent =
    rows.length +
    (isAssamese() ? "টা তথ্য" : " entries") +
    (local ? (isAssamese() ? " · মূল হিচাপত ধৰা হোৱা নাই" : " · Excluded from official totals") : "");
  const filtered = ["query", "kind", "status", "from", "to", "method", "category"].some(val);
  $id("filter-toggle").textContent = (local ? tr("On this device") : tr("Filter")) + (filtered ? " •" : "");
  const limit = listLimit($id("all-history"), rows.length, local || filtered ? rows.length : 2);
  if (!rows.length) list.append(node("p", tr((local ? pending.length : s.ledger.length + s.legacy.length) ? "No matches" : "No transactions yet")));
  rows.slice(0, limit).forEach((row) => {
    const article = node("article"),
      head = node("div");
    head.className = "bar";
    article.className = row.deleted || row.kind === "Income" || !row.amount ? "neutral" : row.kind === "Expense" ? "expense" : "incoming";
    const label =
      (row.anonymous || row.label === "Anonymous" ? tr("Anonymous") : row.label) ||
      projected.people.find((m) => m.id === row.member)?.label ||
      tr(row.kind);
    head.append(
      node("span", label),
      node(
        "b",
        row.amount != null
          ? (row.deleted ? "" : row.kind === "Expense" ? "−" : row.amount && row.kind !== "Income" ? "+" : "") + money(row.amount)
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
          row.date,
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
    if (row.reason) article.append(node("strong", row.reason));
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
    list.append(article);
  });
}
function edit(kind, row = null, memberId = "", due = null) {
  const form = $id("entry"),
    fields = $id("fields");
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
      input.maxLength = ["remarks", "reason"].includes(key) ? 500 : 100;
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
      member.onchange = () => {
        for (const input of [name, phone]) {
          input.disabled = !!member.value;
          input.parentElement.hidden = input.disabled;
        }
      };
      member.dispatchEvent(new Event("change"));
    } else if (kind === "Member") {
      field("label", "Member name (optional)");
      field("phone", "Phone number", "tel");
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
      field("label", "Expense title", "text", true);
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
      field("reason", "Detailed expense reason (optional)", "textarea");
      field("paidTo", "Paid to");
      field("paidBy", "Paid by");
      const file = /** @type {HTMLInputElement} */ (
        field("file", "Receipt image (up to 350 KB)", "file")
      );
      file.accept = "image/jpeg,image/png,image/webp";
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
      amount.max = "100000000";
      amount.inputMode = "decimal";
      amount.readOnly = originalKind === "Income";
      if (parent) amount.max = String((parent.pending + (initial.amount || 0)) / 100);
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
  $id("title").textContent = due ? tr("Record payment") + " · " + due.label : tr((row ? "Edit " : "Add ") + originalKind);
  $id("notice").textContent = willSync
    ? tr("This will update the official report.")
    : tr("Local Only · Saved in this browser.");
  $id("save").textContent = willSync ? tr("Save and sync") : tr("Save locally");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const item = { id, kind };
    for (const [k, v] of new FormData(form)) {
      if (typeof v !== "string" || ["classification", "custom"].includes(k))
        continue;
      if (v.trim()) item[k] = v.trim();
    }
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
    if (kind === "Expense" && (!item.category || !item.label)) {
      $id("notice").textContent =
        tr("Enter a title and category.");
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
      await save(item, row);
      $id("editor").close();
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
for (const key of ["pdf", "local-pdf", "private-pdf"]) {
  $id(key).onclick = async () => {
    const trigger = $id(key);
    trigger.disabled = true;
    try {
      const data = await request("report-feed");
      if (key === "private-pdf" && data.role !== "Super Admin")
        throw Error("Administrator access required.");
      const rows =
        key === "local-pdf" ? merge(data.entries, drafts()) : data.entries;
      await exportLedger(calculateLedger(rows), data, key);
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
  if (!connected && !document.hidden && !busy) refresh();
}, 5000);
setInterval(() => {
  if (connected && !document.hidden && !busy) refresh();
}, 60000);
