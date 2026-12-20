"use strict";
const $ = (s) => document.querySelector(s),
  esc = (x) =>
    String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const root = "/jalsa-management/",
  dlg = $("dialog"),
  form = $("#editor"),
  content = $("#content");
let state,
  stream,
  page = "overview",
  offline = [],
  historyRows = [],
  statusText = "",
  pageNo = 0,
  loading = 0,
  busy = false;
const id = () => crypto.randomUUID().replaceAll("-", ""),
  today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const title = (x) =>
  x.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const money = (n) =>
  (n < 0 ? "−" : "") +
  "₹" +
  (BigInt(Math.abs(n)) / 100n).toLocaleString("en-IN") +
  "." +
  String(Math.abs(n) % 100).padStart(2, "0");
function paise(v) {
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(v))
    throw Error("Use rupees with at most two decimal places.");
  const [a, b = ""] = v.split(".");
  return Number(a + b.padEnd(2, "0"));
}
const rupees = (n) =>
  String(Math.trunc(n / 100)) + "." + String(n % 100).padStart(2, "0");
const dt = (d) => (d ? d.split("-").reverse().join("/") : "—"),
  stamp = (t) =>
    new Date(t * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
const button = (label, action, key = "", cls = "") =>
  '<button type="button" class="' +
  cls +
  '" data-op="' +
  action +
  '" data-id="' +
  esc(key) +
  '">' +
  esc(label) +
  "</button>";
const opts = (values, v) =>
  values
    .map((item) => {
      const [k, label] = Array.isArray(item) ? item : [item, item];
      return (
        '<option value="' +
        esc(k) +
        '" ' +
        (v === k ? "selected" : "") +
        ">" +
        esc(label) +
        "</option>"
      );
    })
    .join("");
const pick = (name, values, value, label = title(name)) =>
  "<label>" +
  esc(label) +
  '<select name="' +
  name +
  '">' +
  opts(values, value) +
  "</select></label>";
const input = (name, v = "", type = "text", attr = "", label = title(name)) =>
  "<label>" +
  esc(label) +
  '<input name="' +
  name +
  '" type="' +
  type +
  '" value="' +
  esc(v) +
  '" ' +
  attr +
  "></label>";
const check = (k, v, l = title(k)) =>
  input(k, "yes", "checkbox", v ? "checked" : "", l);
const pin = (k) =>
  input(
    k,
    "",
    "password",
    'required inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}"',
    k === "code" ? "Six-digit authorization code" : "New code",
  );
const admin = () => state.user.role === "Super Admin",
  allDrafts = () => [
    ...state.drafts.filter((r) => !offline.some((d) => d.id === r.id)),
    ...offline,
  ],
  record = (k) => state.records.find((r) => r.id === k);
const translations = {
  overview: ["সাৰাংশ", "सारांश"],
  member: ["সদস্য", "सदस्य"],
  fee: ["সদস্যৰ বৰঙণি", "सदस्य शुल्क"],
  donation: ["দান", "दान"],
  expense: ["খৰচ", "खर्च"],
  payment: ["বিল পৰিশোধ", "भुगतान"],
  budget: ["বাজেট", "बजट"],
  cashbook: ["হিচাপ", "खाता"],
  reports: ["প্ৰতিবেদন", "रिपोर्ट"],
  receipts: ["ৰচিদ", "रसीद"],
  settings: ["ছেটিংছ", "सेटिंग"],
  sync: ["তথ্য ছিংক কৰক", "सिंक करें"],
  balance: ["অৱশিষ্ট", "शेष"],
  income: ["আয়", "आय"],
  task: ["কাম", "कार्य"],
  meeting: ["সভা", "बैठक"],
  donations: ["দান", "दान"],
  expenses: ["খৰচ", "खर्च"],
  membership: ["সদস্যৰ বৰঙণি", "सदस्य शुल्क"],
};
function tr(k) {
  return (
    translations[k]?.[["as", "hi"].indexOf($("#lang").value)] ||
    {
      fee: "Membership fees",
      payment: "Vendor payments",
      sync: "Sync Data",
      member: "Members",
      history: "Audit logs",
      expense: "Expenses",
      donation: "Donations",
      handover: "Cash handovers",
    }[k] ||
    title(k)
  );
}
function message(s = "") {
  $("#message").textContent = s;
  $("#message").hidden = !s;
}
function fail(err) {
  message(err.message);
  if (
    err.code === 401 ||
    (err.code === 403 && err.message === "Event access denied")
  ) {
    stream?.close();
    content.textContent = "Access expired. Sign in again.";
    dlg.close();
    location.assign("/jalsa-management");
  }
}
async function api(path, body) {
  const res = await fetch(root + $("#event").value + "/" + path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": $("meta[name=csrf]").content,
          },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json().catch(() => ({ error: "Service unavailable" }));
  if (!res.ok) {
    const err = Error(data.error || "Request failed");
    err.code = res.status;
    throw err;
  }
  return data;
}
// Only encrypted unsent drafts live on this device. The decryption key is session gated.
function prefix() {
  return "jalsa:" + state.event.id + ":" + state.user.uid + ":";
}
async function vaultKey() {
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(state.offline), (c) => c.charCodeAt(0)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
async function storeLocal(d) {
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    bytes = new TextEncoder().encode(JSON.stringify(d));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await vaultKey(),
    bytes,
  );
  localStorage.setItem(
    prefix() + d.id,
    JSON.stringify([[...iv], [...new Uint8Array(cipher)]]),
  );
}
async function readLocal() {
  const list = [];
  for (const key of Object.keys(localStorage).filter((k) =>
    k.startsWith(prefix()),
  )) {
    const [iv, bytes] = JSON.parse(localStorage.getItem(key)),
      raw = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(iv) },
        await vaultKey(),
        new Uint8Array(bytes),
      );
    list.push({ ...JSON.parse(new TextDecoder().decode(raw)), local: true });
  }
  return list;
}
async function save(d) {
  if (navigator.onLine) {
    try {
      await api("draft", d);
      localStorage.removeItem(prefix() + d.id);
      return;
    } catch (e) {
      if (e.code) throw e;
    }
  }
  await storeLocal(d);
  offline = await readLocal();
}
function status(s = statusText) {
  statusText = s;
  const n = allDrafts().length,
    online = navigator.onLine;
  $("#network").textContent = online ? "● Online" : "○ Offline";
  $("#last").textContent = state.event.last.at
    ? "Last sync · " +
      stamp(state.event.last.at) +
      " IST · " +
      state.event.last.name
    : "No successful sync yet";
  $("#pending").textContent = n + " pending";
  $("#sync").textContent = tr("sync");
  $("#sync").disabled = !online || !state.user.sync || !n || busy;
  $("#status").textContent = !online
    ? "Offline"
    : s || (n ? "Unsynced Changes" : "Up to Date");
  $("#status").className = n ? "warn" : "green";
}
async function refresh(s = "") {
  if (!navigator.onLine) {
    if (state) {
      offline = await readLocal();
      render();
      status();
    }
    return;
  }
  const seq = ++loading,
    updated = await api("state");
  if (seq !== loading) return;
  if (page === "history" && updated.user.role === "Super Admin")
    historyRows = await api("history");
  if (seq !== loading) return;
  state = updated;
  offline = await readLocal();
  render();
  status(s);
  stream?.close();
  stream = new EventSource(
    root +
      state.event.id +
      "/updates?version=" +
      encodeURIComponent(state.version),
  );
  stream.onmessage = () => {
    stream.close();
    refresh().catch(fail);
  };
  stream.onerror = () => {
    if (!navigator.onLine) status();
    else if (stream.readyState === EventSource.CLOSED) {
      setTimeout(() => refresh().catch(fail), 5000);
    }
  };
}
function modal(name, body, submit, fn) {
  $("#body").innerHTML = "<h2>" + esc(name) + "</h2>" + body;
  $("#error").textContent = "";
  $("#submit").hidden = !submit;
  $("#submit").textContent = submit || "";
  $("#cancel").textContent = submit ? "Cancel" : "Close";
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!submit || busy) return;
    busy = true;
    $("#submit").disabled = true;
    $("#cancel").disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      form
        .querySelectorAll("input[type=password]")
        .forEach((i) => (i.value = ""));
      await fn(values);
      dlg.close();
      message();
    } catch (e) {
      $("#error").textContent = e.message;
      status(e.code === 409 ? "Conflict Detected" : "Synchronization Failed");
      if (e.code === 409) await refresh("Conflict Detected").catch(fail);
    } finally {
      busy = false;
      $("#submit").disabled = false;
      $("#cancel").disabled = false;
      status();
    }
  };
  if (!dlg.open) dlg.showModal();
}
$("#cancel").onclick = () => dlg.close();
dlg.oncancel = (e) => {
  if (busy) e.preventDefault();
};
dlg.onclose = () => {
  $("#body").replaceChildren();
  if (statusText === "Authorization Required") status("");
};
function describe(r) {
  if (!r) return "Unavailable";
  const d = r.data;
  return (
    d.name ||
    record(d.member)?.data.name ||
    record(d.source)?.data.name ||
    d.category ||
    title(r.module)
  );
}
function choices(m) {
  return [
    ["", "Select…"],
    ...state.records
      .filter((r) => r.module === m)
      .map((r) => [r.id, describe(r) + " · " + r.id.slice(0, 7)]),
  ];
}
function field(k, v, m) {
  if (k === "sections")
    return (
      "<section>Public sections (off by default)" +
      state.sections
        .map((x) => check("public_" + x, v?.includes(x), title(x)))
        .join("") +
      "</section>"
    );
  if (k === "file")
    return '<label>Private attachment (PDF, JPEG, PNG ≤ 2.5 MB)<input type="file" name="file" accept=".jpg,.jpeg,.png,.pdf"></label>';
  if (k === "member" || k === "assignee") return pick(k, choices("member"), v);
  if (k === "source")
    return pick(
      k,
      [
        ["", "Select…"],
        ...state.records
          .filter((r) =>
            m === "refund"
              ? ["donation", "income", "payment", "fee"].includes(r.module) &&
                r.status === "Verified"
              : r.module === "expense" && r.status === "Approved",
          )
          .map((r) => [
            r.id,
            describe(r) +
              " · " +
              money(r.data.amount) +
              " · " +
              (r.receipt || r.id.slice(0, 8)),
          ]),
      ],
      v,
    );
  if (state.options[k]) return pick(k, state.options[k], v);
  if (["anonymous", "consent", "archived"].includes(k))
    return check(
      k,
      v,
      k === "consent" ? "Consent to publish donor name" : title(k),
    );
  if (["amount", "fee", "limit"].includes(k))
    return input(
      k,
      rupees(v ?? (m === "member" ? state.event.data.fee : 0)),
      "text",
      'required inputmode="decimal"',
      {
        limit: "President approval limit (0 = unlimited)",
        fee: "Default fee",
        amount: m === "member" ? "Assigned fee" : "Amount",
      }[k] + " (₹)",
    );
  if (k === "date")
    return input(k, v ?? (m === "settings" ? "" : today()), "date");
  if (["notes", "agenda", "resolutions"].includes(k))
    return (
      "<label>" +
      title(k) +
      '<textarea name="' +
      k +
      '" maxlength="1500">' +
      esc(v) +
      "</textarea></label>"
    );
  return input(
    k,
    v,
    "text",
    'maxlength="200"' + (k === "name" ? " required" : ""),
    k === "category" && m === "budget"
      ? "Category (Overall for total)"
      : title(k),
  );
}
async function upload(file) {
  if (file.size > 2500000) throw Error("Maximum 2.5 MB");
  const content = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  return (await api("upload", { content })).id;
}
function editor(m, r = null, draft = null, seed = {}) {
  const p = draft?.payload,
    old = p?.data || r?.data || seed,
    keys = state.fields[m];
  const target = p?.target || r?.id;
  const conflict = target && p && p.version !== (r?.version ?? r?.revision);
  const version = r?.version ?? r?.revision ?? 0;
  const key = draft?.id || id();
  modal(
    (conflict ? "Resolve conflict · " : target ? "Edit · " : "New · ") + tr(m),
    (conflict
      ? "<h3>Current official record</h3>" +
        pretty(r?.data) +
        check(
          "confirmRebase",
          false,
          "I compared both versions. Use my edited values.",
        )
      : "") +
      '<div class="grid">' +
      keys.map((k) => field(k, old[k], m)).join("") +
      "</div>" +
      (target
        ? input("reason", p?.reason, "text", "required", "Correction reason")
        : ""),
    "Save private draft",
    async (values) => {
      if (conflict && !values.confirmRebase)
        throw Error("Compare the current record first.");
      const data = {};
      for (const k of keys) {
        if (k === "file") {
          if (values.file?.size) data.file = await upload(values.file);
          else if (old.file) data.file = old.file;
        } else if (k === "sections")
          data.sections = state.sections.filter((x) => values["public_" + x]);
        else if (["amount", "limit", "fee"].includes(k))
          data[k] = paise(values[k]);
        else if (["consent", "anonymous", "archived"].includes(k))
          data[k] = !!values[k];
        else data[k] = values[k].trim();
      }
      await save({
        id: key,
        tag: draft?.tag,
        payload: {
          module: m,
          action: target ? "edit" : "create",
          target,
          version,
          data,
          reason: values.reason?.trim() || "",
        },
      });
      await refresh();
    },
  );
}
function pretty(o) {
  return "<pre>" + esc(JSON.stringify(o, null, 2)) + "</pre>";
}
function review(d) {
  const p = d.payload,
    r = p.module === "settings" ? state.event : record(p.target),
    conflict = p.target && (r?.version ?? r?.revision) !== p.version;
  return (
    "<section><strong>" +
    esc(title(p.action) + " · " + tr(p.module)) +
    "</strong> " +
    (d.local ? "Device only" : "Private") +
    (conflict ? '<p class="red">Conflict Detected</p>' : "") +
    (r
      ? "<details><summary>Official values</summary>" +
        pretty(r.data) +
        "</details>"
      : "") +
    (p.data
      ? pretty(p.data)
      : esc(describe(r) + " · " + money(r?.data.amount || 0))) +
    esc(p.reason) +
    "</section>"
  );
}
function pending() {
  modal(
    "Unsynced Changes · " + allDrafts().length,
    allDrafts()
      .map(
        (d) =>
          review(d) +
          '<div class="row">' +
          (d.payload.data ? button("Edit / resolve", "revise", d.id) : "") +
          button("Discard", "discard", d.id) +
          "</div>",
      )
      .join("") || "No pending changes.",
  );
}
async function authorize() {
  if (!state.user.sync || busy) return;
  for (const d of offline) await save(d);
  await refresh();
  if (offline.length) throw Error("Reconnect to save device drafts.");
  const list = state.drafts;
  if (!list.length) return;
  const batch = Object.fromEntries(list.map((d) => [d.id, d.tag]));
  status("Authorization Required");
  modal(
    "Sync Data · " + list.length + " pending",
    list.map(review).join("") + pin("code"),
    "Authorize & Sync",
    async (v) => {
      status("Synchronizing");
      await api("sync", { batch, code: v.code });
      await refresh("Successfully Synchronized");
    },
  );
}
$("#pending").onclick = pending;
$("#sync").onclick = () =>
  authorize().catch((e) => {
    status(e.code === 409 ? "Conflict Detected" : "Synchronization Failed");
    fail(e);
  });
const countKeys = ["members", "paid", "partial", "unpaid", "donors"];
function cards(t, keys) {
  return (
    '<div class="cards">' +
    keys
      .map(
        (k) =>
          '<div class="panel ' +
          ({ balance: "hero", expenses: "red", income: "green", due: "warn" }[
            k
          ] || "") +
          '"><small>' +
          esc(tr(k)) +
          "</small><b>" +
          (countKeys.includes(k) ? t[k] : money(t[k])) +
          "</b></div>",
      )
      .join("") +
    "</div>"
  );
}
function bars(name, map) {
  const max = Math.max(1, ...Object.values(map).map(Math.abs));
  return (
    "<section><h3>" +
    esc(name) +
    "</h3>" +
    (Object.entries(map)
      .map(
        ([k, n]) =>
          "<div>" +
          esc(k) +
          " · " +
          money(n) +
          '<progress max="' +
          max +
          '" value="' +
          Math.abs(n) +
          '"></progress></div>',
      )
      .join("") || "No verified activity") +
    "</section>"
  );
}
const table = (headers, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  headers.map((h) => "<th>" + esc(h) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) => "<tr>" + row.map((v) => "<td>" + v + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
function overview() {
  const s = state.summary,
    t = s.totals;
  let out =
    cards(t, ["balance", "income", "expenses", "due"]) +
    '<div class="split">' +
    bars("Income & expenditure", {
      Membership: t.membership,
      Donations: t.donations,
      Other: t.other,
      Expenses: t.expenses,
    }) +
    bars("Paid expenses", s.categories || {}) +
    "</div>";
  out +=
    "<section><h3>Membership · " +
    money(t.membership) +
    " / " +
    money(t.expected) +
    '</h3><progress value="' +
    t.membership +
    '" max="' +
    Math.max(1, t.expected) +
    '"></progress></section>';
  out += cards(
    t,
    Object.keys(t).filter(
      (k) => !["balance", "income", "expenses", "due"].includes(k),
    ),
  );
  if (s.daily)
    out += bars(
      "Daily net movement",
      Object.fromEntries(Object.entries(s.daily).slice(-10)),
    );
  return (
    out +
    "<h2>Pending review</h2>" +
    register(
      state.records.filter((r) => r.status.startsWith("Pending")).slice(0, 8),
    ) +
    "<h2>Recent records</h2>" +
    register(
      [...state.records]
        .sort((a, b) => (b.data.date || "").localeCompare(a.data.date || ""))
        .slice(0, 8),
    )
  );
}
function register(list) {
  if (!list.length) return "<section>No matching records.</section>";
  return table(
    ["Record", "Date", "Amount", "Status", "Actions"],
    list.map((r) => {
      const m = r.module,
        d = r.data,
        a = state.summary.members[r.id] || state.summary.vendors?.[r.id];
      const buttons =
        button("View", "view", r.id) +
        r.actions.map((x) => button(title(x), x, r.id)).join("") +
        (state.fields[m] && r.status === "Active"
          ? button("Edit", "edit", r.id)
          : "") +
        (r.receipt ? button("Receipt", "receipt", r.id) : "") +
        (m === "member" && a?.due ? button("Reminder", "remind", r.id) : "");
      return [
        "<b>" +
          esc(describe(r)) +
          "</b><br><small>" +
          esc(tr(m)) +
          " · " +
          r.id.slice(0, 7) +
          "</small>",
        esc(dt(d.date)),
        d.amount == null
          ? "—"
          : money(d.amount) + (a ? "<br>Due " + money(a.due) : ""),
        '<span class="pill">' + esc(a?.status || r.status) + "</span>",
        buttons,
      ];
    }),
  );
}
function settings() {
  const url = location.origin + root + "public?event=" + state.event.id;
  return (
    "<section><h3>Event and publication</h3>" +
    pretty(state.event.data) +
    '<div class="row">' +
    button("Edit settings", "settings") +
    button("New event", "new-event") +
    (state.event.data.sections?.length
      ? '<a href="' +
        url +
        '">Public summary</a>' +
        button("Share", "public-link")
      : "") +
    "</div></section>" +
    "<section><h3>Security</h3><p>Rotate the organization-wide sync code. Each batch still requires separate authorization.</p>" +
    button("Change code", "rotate") +
    "</section>"
  );
}
function users() {
  return (
    "<section>" +
    button("Invite by email", "invite") +
    table(
      ["Jalsa account", "Role", "Can sync", "Access"],
      state.users.map((u, i) => [
        esc(u.email),
        esc(u.role),
        u.sync ? "Yes" : "No",
        u.uid === state.user.uid
          ? "You"
          : button("Edit", "invite", i) + button("Revoke", "revoke", i),
      ]),
    ) +
    "</section>"
  );
}
function filters() {
  return (
    '<div class="row filters"><input type="search" id="search" placeholder="Search records" aria-label="Search"><label>From<input id="from" type="date"></label><label>Through<input id="to" type="date"></label><select aria-label="Status" id="filter">' +
    opts([
      "All",
      "Active",
      "Pending approval",
      "Pending verification",
      "Approved",
      "Verified",
      "Rejected",
      "Paid",
      "Partially Paid",
      "Pending",
      "Waived",
    ]) +
    '</select><select aria-label="Method" id="method">' +
    opts(["All", ...state.options.method]) +
    '</select></div><div id="results"></div>'
  );
}
function filtered() {
  const base = page === "history" ? historyRows : state.records;
  return base.filter((r) => {
    if (
      !["history", "reports", "receipts", "cashbook"].includes(page) &&
      r.module !== page
    )
      return false;
    if (
      (page === "receipts" && !r.receipt) ||
      (page === "cashbook" && r.status !== "Verified")
    )
      return false;
    const d = r.data || {},
      s = $("#filter").value,
      method = $("#method").value;
    return (
      (s === "All" ||
        s === r.status ||
        s === state.summary.members[r.id]?.status) &&
      (method === "All" || d.method === method) &&
      (!$("#from").value || d.date >= $("#from").value) &&
      (!$("#to").value || d.date <= $("#to").value) &&
      JSON.stringify(r).toLowerCase().includes($("#search").value.toLowerCase())
    );
  });
}
function listPage() {
  const rows = filtered(),
    part = rows.slice(pageNo * 25, pageNo * 25 + 25);
  let out =
    page === "history"
      ? part
          .map(
            (r) =>
              "<details><summary>" +
              esc(
                stamp(r.at) +
                  " · " +
                  r.name +
                  " · " +
                  r.result +
                  " · " +
                  r.count,
              ) +
              "</summary>" +
              pretty(r) +
              "</details>",
          )
          .join("")
      : register(part);
  if (page === "cashbook") {
    const ids = new Set(rows.map((r) => r.id));
    out =
      table(
        ["Date", "Entry", "Account", "Net change"],
        state.summary.ledger
          .filter((r) => ids.has(r.id))
          .map((r) => [
            dt(r.date),
            esc(tr(r.module)),
            esc(r.account),
            money(r.change),
          ]),
      ) + out;
  }
  $("#results").innerHTML =
    out +
    '<div class="row">' +
    (pageNo ? button("Previous", "prev") : "") +
    " " +
    rows.length +
    " records " +
    (rows.length > (pageNo + 1) * 25 ? button("Next", "next") : "") +
    "</div>";
}
function render() {
  const e = state.event,
    s = state.summary,
    role = state.user.role;
  const pages = [
    "overview",
    ...new Set([
      ...Object.keys(state.fields).filter((x) => x !== "settings"),
      ...state.records.map((r) => r.module),
    ]),
    ...(s.ledger ? ["cashbook"] : []),
    "receipts",
    "reports",
    ...(admin() ? ["users", "history", "settings"] : []),
  ];
  if (!pages.includes(page)) page = "overview";
  $("nav").innerHTML = pages
    .map((p) => button(tr(p), "page", p, p === page ? "active" : ""))
    .join("");
  $("#identity").textContent = role + " · " + state.user.email;
  let out =
    "<small>" +
    esc(e.data.name) +
    " · " +
    esc(role) +
    '</small><div class="heading"><h1>' +
    esc(tr(page)) +
    '</h1><div class="row">';
  if (page === "overview")
    out += ["fee", "donation", "expense"]
      .filter((m) => state.fields[m])
      .map((m) => button("+ " + tr(m), "add", m))
      .join("");
  if (page === "member" && state.fields.member) {
    out += button("Import CSV", "import");
    if (
      !state.records.some((r) => r.module === "member") &&
      e.data.name === "Uttar Kawadanga First Annual Islamic Jalsa"
    )
      out += button("Prepare known committee", "committee");
  }
  if (state.fields[page] && page !== "settings")
    out += button("+ Add record", "add", page, "primary");
  if (!["history", "settings", "users"].includes(page))
    out += button("Print / PDF", "print");
  out += "</div></div>";
  if (page === "overview") {
    out += overview();
    if (e.data.upi && e.data.payee) {
      const qr = qrcode(0, "M");
      qr.addData(
        "upi://pay?" +
          new URLSearchParams({ pa: e.data.upi, pn: e.data.payee, cu: "INR" })
            .toString()
            .replaceAll("+", "%20"),
      );
      qr.make();
      out +=
        "<section><h3>Donation UPI</h3>" +
        qr.createSvgTag(4, 16) +
        "<p>" +
        esc(e.data.payee) +
        " · " +
        esc(e.data.upi) +
        "</p>Check the payee in your bank app. Payment requires separate verification.</section>";
    }
  } else if (page === "settings") out += settings();
  else if (page === "users") out += users();
  else {
    if (page === "reports")
      out +=
        cards(s.totals, ["membership", "donations", "expenses", "balance"]) +
        '<div class="row">' +
        button("Excel report", "xlsx") +
        button("CSV", "csv") +
        button("Share summary", "summary") +
        "</div>";
    if (page === "cashbook") out += bars("Account balances", s.accounts);
    if (page === "budget" && s.budget)
      out += table(
        ["Category", "Plan", "Spent", "Remaining"],
        Object.entries(s.budget).map(([k, n]) => {
          const used =
            k === "Overall" ? s.totals.expenses : s.categories[k] || 0;
          return [
            esc(k),
            money(n),
            money(used),
            '<span class="' +
              (used > n ? "red" : "green") +
              '">' +
              money(n - used) +
              "</span>",
          ];
        }),
      );
    if (page === "handover" && s.collectors)
      out += table(
        ["Collector ID", "Cash", "Online", "Submitted", "Held"],
        Object.entries(s.collectors).map(([k, v]) => [
          esc(k),
          money(v.cash),
          money(v.online),
          money(v.submitted),
          money(v.held),
        ]),
      );
    out += filters();
  }
  content.innerHTML = out;
  pageNo = 0;
  if ($("#results")) {
    listPage();
    document.querySelectorAll(".filters input,.filters select").forEach(
      (el) =>
        (el.oninput = () => {
          pageNo = 0;
          listPage();
        }),
    );
  }
}
function share(msg) {
  window.open(
    "https://wa.me/?text=" + encodeURIComponent(msg),
    "_blank",
    "noopener,noreferrer",
  );
}
function printSheet(html) {
  $("#print").innerHTML = html;
  document.body.classList.add("printing");
  window.print();
}
window.onafterprint = () => {
  document.body.classList.remove("printing");
  $("#print").replaceChildren();
};
function words(n) {
  const units =
    "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
      " ",
    );
  if (n < 20) return units[n];
  if (n < 100)
    return (
      [
        "",
        "",
        "Twenty",
        "Thirty",
        "Forty",
        "Fifty",
        "Sixty",
        "Seventy",
        "Eighty",
        "Ninety",
      ][Math.trunc(n / 10)] + (n % 10 ? " " + words(n % 10) : "")
    );
  for (const [factor, unit] of [
    [10000000, "Crore"],
    [100000, "Lakh"],
    [1000, "Thousand"],
    [100, "Hundred"],
  ]) {
    if (n >= factor)
      return (
        words(Math.trunc(n / factor)) +
        " " +
        unit +
        (n % factor ? " " + words(n % factor) : "")
      );
  }
}
function receipt(r) {
  const url = location.origin + root + "verify/" + r.token,
    qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const labels = { as: "ৰচিদ", hi: "रसीद", en: "Receipt" };
  const original = r.module === "refund" ? record(r.data.source) : r;
  const amountText =
    words(Math.trunc(r.data.amount / 100)) +
    " Rupees" +
    (r.data.amount % 100
      ? " and " + words(r.data.amount % 100) + " Paise"
      : "") +
    " Only";
  const html =
    "<section><small>" +
    esc(state.event.data.committee) +
    "</small><h2>" +
    esc(state.event.data.name) +
    "</h2><h3>" +
    labels[$("#lang").value] +
    " · " +
    esc(r.receipt) +
    "</h3><h1>" +
    money(r.data.amount) +
    "</h1><p>" +
    amountText +
    "</p><p>" +
    esc(describe(original || r)) +
    " · " +
    esc(tr(r.module)) +
    "</p><p>" +
    esc(dt(r.data.date)) +
    " · " +
    esc(original?.data.method || (r.module === "handover" ? "Cash" : "—")) +
    " · " +
    esc(r.data.reference) +
    "</p><p>Recorded by " +
    esc(r.recorded_by) +
    " · Verified by " +
    esc(r.verified_by) +
    "</p>" +
    qr.createSvgTag(3, 12) +
    "<p>Scan to verify · Signature __________________ </p></section>";
  modal(
    "Verified receipt",
    html +
      button("Print / Save PDF", "print-receipt", r.id) +
      button("Share verification", "share-receipt", r.id),
  );
}
async function action(op, k) {
  const r = record(k),
    d = allDrafts().find((x) => x.id === k),
    u = state.users[k],
    e = state.event;
  if (op === "page") {
    page = k;
    if (k === "history") historyRows = await api("history");
    render();
    return;
  }
  if (op === "next" || op === "prev") {
    pageNo += op === "next" ? 1 : -1;
    listPage();
    return;
  }
  if (op === "add") return editor(k);
  if (op === "edit") return editor(r.module, r);
  if (op === "settings") return editor("settings", e);
  if (op === "view")
    return modal(
      describe(r),
      pretty(r.data) +
        (r.data.file
          ? '<a href="' +
            root +
            e.id +
            "/file/" +
            r.data.file +
            '">Download private file</a>'
          : "") +
        (r.module === "member"
          ? register(state.records.filter((x) => x.data.member === k))
          : ""),
    );
  if (op === "revise")
    return editor(
      d.payload.module,
      d.payload.module === "settings" ? e : record(d.payload.target),
      d,
    );
  if (op === "discard" && confirm("Discard this private draft?")) {
    if (d.local) localStorage.removeItem(prefix() + d.id);
    else await api("discard", { id: d.id, tag: d.tag });
    await refresh();
    pending();
    return;
  }
  if (["approve", "verify", "reject"].includes(op)) {
    const key = id();
    return modal(
      title(op) + " · " + describe(r),
      pretty(r.data) +
        (r.data.file
          ? '<a href="' +
            root +
            e.id +
            "/file/" +
            r.data.file +
            '">Download proof</a>'
          : "") +
        input("reason", "", "text", op === "reject" ? "required" : ""),
      "Save review draft",
      async (v) => {
        await save({
          id: key,
          payload: {
            action: op,
            module: r.module,
            version: r.version,
            target: r.id,
            reason: v.reason,
          },
        });
        await refresh();
      },
    );
  }
  if (op === "rotate")
    return modal(
      "Security settings",
      pin("code") + pin("new"),
      "Change code",
      async (v) => {
        await api("rotate", v);
        status("Code changed");
      },
    );
  if (op === "new-event")
    return modal(
      "Create event",
      input("name", "", "text", "required") +
        input("fee", rupees(e.data.fee)) +
        check("copy", false, "Copy committee as private drafts"),
      "Create event",
      async (v) => {
        const res = await api(op, {
          data: { name: v.name.trim(), fee: paise(v.fee), sections: [] },
          copy: !!v.copy,
        });
        location.assign(root + "?event=" + res.event);
      },
    );
  if (op === "invite")
    return modal(
      "Jalsa account access",
      input("email", u?.email, "email", u ? "readonly" : "required") +
        pick("role", [...state.roles].reverse(), u?.role) +
        pick(
          "member",
          choices("member"),
          u?.member,
          "Linked member (Committee Member only)",
        ) +
        check("sync", u?.sync, "Can authorize sync") +
        "<p>Share the management URL privately. New users need the one-time setup code. The invitation expires in seven days.</p>",
      "Save access",
      async (v) => {
        const saved=await api(op, { ...v, sync: !!v.sync });
        if(saved.activation) window.prompt("Share privately with "+v.email+" only. One-time setup code (7 days)",saved.activation);
        await refresh();
      },
    );
  if (op === "revoke" && confirm("Revoke access for " + u.email + "?")) {
    await api(op, { email: u.email });
    await refresh();
  }
  if (op === "receipt") return receipt(r);
  if (op === "share-receipt")
    return share(
      e.data.name +
        " · " +
        r.receipt +
        " " +
        location.origin +
        root +
        "verify/" +
        r.token,
    );
  if (op === "print-receipt") {
    const sheet = $("#body section").outerHTML;
    dlg.close();
    return printSheet(sheet);
  }
  if (op === "print") {
    if ($("#results"))
      return printSheet(
        "<h1>" +
          esc(e.data.name) +
          "</h1><h2>" +
          esc(tr(page)) +
          "</h2>" +
          register(filtered()),
      );
    return window.print();
  }
  if (op === "remind") {
    const amount = money(state.summary.members[k].due);
    return share(
      {
        en:
          "Dear " +
          r.data.name +
          ", your outstanding membership fee is " +
          amount +
          ". Thank you.",
        as:
          "সন্মানীয় " +
          r.data.name +
          ", আপোনাৰ সদস্যৰ বৰঙণিৰ " +
          amount +
          " বাকী আছে। অনুগ্ৰহ কৰি জমা দিব। ধন্যবাদ।",
        hi:
          "प्रिय " +
          r.data.name +
          ", आपका सदस्यता शुल्क " +
          amount +
          " बाकी है। कृपया जमा करें। धन्यवाद।",
      }[$("#lang").value],
    );
  }
  if (op === "public-link")
    return share(location.origin + root + "public?event=" + e.id);
  if (op === "summary")
    return share(
      e.data.name +
        " · " +
        ["income", "expenses", "balance"]
          .map((x) => tr(x) + " " + money(state.summary.totals[x]))
          .join(" · "),
    );
  if (op === "csv" || op === "xlsx") return exportReport(op);
  if (op === "committee")
    return modal(
      "Initial committee",
      "<p>Secretary · Mohibul Islam Hussain</p><p>Vice Secretary · Sanuwar Hussain</p>",
      "Prepare two drafts",
      async () => {
        await api("import", {
          text: "name,designation\nMohibul Islam Hussain,Secretary\nSanuwar Hussain,Vice Secretary",
        });
        await refresh();
      },
    );
  if (op === "import")
    return modal(
      "Import members",
      input(
        "csv",
        "",
        "file",
        'required accept=".csv"',
        "UTF-8 CSV with name,designation,mobile headers",
      ),
      "Save private drafts",
      async (v) => {
        await api("import", { text: await v.csv.text() });
        await refresh();
      },
    );
}
async function exportReport(format) {
  const res = await fetch(root + state.event.id + "/report/" + format, {
    method: "POST",
    headers: {
      "X-CSRF-Token": $("meta[name=csrf]").content,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ids: filtered().map((r) => r.id) }),
  });
  if (!res.ok) throw Error("Export failed. Check permissions and filters.");
  const link = document.createElement("a");
  link.download = "jalsa." + format;
  link.href = URL.createObjectURL(await res.blob());
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-op]");
  if (b && !busy) action(b.dataset.op, b.dataset.id).catch(fail);
});
$("#lang").onchange = () => {
  document.documentElement.lang = $("#lang").value;
  render();
  status();
};
$("#event").onchange = () =>
  location.assign(root + "?event=" + $("#event").value);
const selected = new URLSearchParams(location.search).get("event");
if ([...$("#event").options].some((o) => o.value === selected))
  $("#event").value = selected;
window.addEventListener("online", () => refresh().catch(fail));
window.addEventListener("offline", () => {
  stream?.close();
  if (state) status();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !dlg.open) refresh().catch(fail);
});
refresh().catch(fail);
