"use strict";
const byId = id => document.getElementById(id);
const prefix = "kawadanga.draft.";
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const money = paise => rupees.format(paise / 100).replace(/\.\d$/, fraction => fraction + "0");
const kinds = ["Donation", "Membership", "Income"];
let entries = null;
let local = false;
let token = "";
let timer;
let busy = false;
let revision = 0;

function drafts() {
  return Object.keys(localStorage).filter(key => key.startsWith(prefix))
    .map(key => JSON.parse(localStorage.getItem(key)));
}

async function request(path, body) {
  const headers = { "X-CSRF-Token": document.querySelector("meta[name=csrf]").content };
  if (body) headers["Content-Type"] = "application/json";
  if (path === "report-sync") headers["X-Jalsa-Sync"] = token;
  const response = await fetch("/jalsa-management/" + path, {
    method: body ? "POST" : "GET", headers, body: JSON.stringify(body), cache: "no-store",
  });
  if (response.status === 403 && path === "report-sync") turnOff();
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Unable to reach the report.");
  return data;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function render() {
  const sums = { Donation: 0, Membership: 0, Income: 0, Expense: 0 };
  for (const item of entries || []) sums[item.kind] += item.amount;
  const income = kinds.reduce((sum, kind) => sum + sums[kind], 0);
  const display = amount => entries ? money(amount) : "—";
  byId("received").textContent = display(income);
  byId("spent").textContent = display(sums.Expense);
  byId("balance").textContent = display(income - sums.Expense);
  byId("split").replaceChildren();
  for (const kind of kinds) {
    const row = element("div", kind);
    row.className = "row";
    row.append(element("b", display(sums[kind])));
    const bar = document.createElement("progress");
    bar.setAttribute("aria-label", kind + " share");
    bar.max = income || 1;
    bar.value = sums[kind];
    byId("split").append(row, bar);
  }
  let pending;
  try {
    pending = drafts();
  } catch {
    byId("message").textContent = "Device storage unavailable. Enable browser storage to save drafts.";
    pending = [];
  }
  byId("published").setAttribute("aria-pressed", String(!local));
  byId("drafts").setAttribute("aria-pressed", String(local));
  byId("drafts").textContent = "On this device (" + pending.length + ")";
  byId("retry").hidden = !local || !token || !pending.length;
  const rows = local ? pending : entries;
  byId("hint").textContent = local
    ? "Only visible here. Enable Data sync to publish these entries."
    : rows?.length ? "" : entries ? "No published entries yet." : "Report unavailable. Refresh to retry.";
  const list = byId("list");
  list.replaceChildren();
  for (const item of rows || []) {
    const row = document.createElement("div");
    row.className = "row";
    const name = element("span", item.label);
    name.append(element("small", item.kind + " · " + item.date));
    const expense = item.kind === "Expense";
    const amount = element("b", (expense ? "−" : "+") + money(item.amount));
    if (expense) amount.className = "expense";
    row.append(name, amount);
    if (local) {
      const remove = element("button", "Remove");
      remove.disabled = busy;
      remove.onclick = () => {
        if (confirm("Remove this local draft?")) {
          localStorage.removeItem(prefix + item.id);
          render();
        }
      };
      row.append(remove);
    }
    list.append(row);
  }
}

async function refresh() {
  const current = ++revision;
  try {
    const data = await request("report-feed");
    if (revision !== current) return;
    entries = data.entries;
    if (byId("message").dataset.failed) {
      byId("message").textContent = "";
      delete byId("message").dataset.failed;
    }
  } catch {
    byId("message").dataset.failed = "1";
    byId("message").textContent = "Report not updated. You can still save entries on this device.";
  }
  render();
}

function turnOff() {
  clearTimeout(timer);
  token = "";
  byId("sync").setAttribute("aria-checked", "false");
  byId("message").textContent = "Data sync is off. New entries stay on this device.";
  render();
}

async function publish(batch) {
  if (busy || !token || !batch.length) return;
  busy = true;
  byId("retry").disabled = true;
  byId("sync").disabled = true;
  byId("add").disabled = true;
  render();
  try {
    while (batch.length && token) {
      const chunk = batch.splice(0, 200);
      const data = await request("report-sync", { entries: chunk });
      revision++;
      entries = data.entries;
      for (const item of chunk) localStorage.removeItem(prefix + item.id);
    }
    local = drafts().length > 0;
    byId("message").textContent = local ? "Some drafts are still pending." : "Entries published to the public report.";
  } catch (error) {
    byId("message").textContent = "Sync incomplete. Pending entries are saved here. " + error.message;
    local = true;
  } finally {
    busy = false;
    byId("retry").disabled = false;
    byId("sync").disabled = false;
    byId("add").disabled = false;
    render();
  }
}

byId("sync").onclick = async () => {
  if (token) {
    turnOff();
    byId("sync").disabled = true;
    try { await request("report-authorize", {}); }
    catch { byId("message").textContent = "Sync off here. Server authorisation expires within 15 minutes."; }
    finally { byId("sync").disabled = false; }
    return;
  }
  try {
    const batch = drafts();
    byId("consent").textContent = "Publish " + batch.length + " pending entries and new entries for 15 minutes. Everyone can see descriptions, amounts and dates.";
    byId("error").textContent = "";
    byId("access").showModal();
    byId("authorize").elements.code.focus();
    byId("authorize").onsubmit = async event => {
      event.preventDefault();
      const form = event.target;
      const button = form.querySelector(".primary");
      button.disabled = true;
      try {
        const data = await request("report-authorize", { code: form.elements.code.value });
        if (!byId("access").open) return;
        token = data.token;
        timer = setTimeout(turnOff, 900000);
        byId("sync").setAttribute("aria-checked", "true");
        byId("access").close();
        byId("message").textContent = "Data sync on for 15 minutes. New entries will be public.";
        await publish(batch);
      } catch (error) {
        byId("error").textContent = error.message;
      } finally {
        form.reset();
        button.disabled = false;
      }
    };
  } catch { byId("message").textContent = "Enable browser storage to sync entries."; }
};
byId("access").onclose = () => byId("authorize").reset();
byId("add").onclick = () => {
  const form = byId("entry");
  form.reset();
  form.elements.date.value = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  byId("notice").textContent = token ? "Everyone will see this entry. Leave out private details." : "Sync is off. This entry stays in this browser.";
  byId("save").textContent = token ? "Publish entry" : "Save on this device";
  byId("editor").showModal();
};
byId("entry").onsubmit = async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  data.label = data.label.trim();
  if (!data.label) {
    byId("notice").textContent = "Enter a description.";
    return;
  }
  data.amount = Math.round(Number(data.amount) * 100);
  data.id = crypto.randomUUID().replaceAll("-", "");
  try { localStorage.setItem(prefix + data.id, JSON.stringify(data)); }
  catch {
    byId("notice").textContent = "Could not save. Check browser storage and try again.";
    return;
  }
  byId("editor").close();
  local = true;
  render();
  if (token) await publish([data]);
};
for (const button of document.querySelectorAll("[data-close]")) {
  button.onclick = () => button.closest("dialog").close();
}
byId("published").onclick = () => { local = false; render(); };
byId("drafts").onclick = () => { local = true; render(); };
byId("retry").onclick = () => publish(drafts());
byId("refresh").onclick = refresh;
window.addEventListener("storage", render);
window.addEventListener("pageshow", refresh);
setInterval(() => { if (!document.hidden && !busy) refresh(); }, 30000);
