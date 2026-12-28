"use strict";
function expenseTitle(row, assamese) {
  return (assamese ? row.titleAs : row.titleEn) || row.label || row.titleAs || row.titleEn;
}

const initialFee = 100000;
const requiredFee = member => initialFee - (member.waived || 0);
const dateOrder = (a, b) =>
  a.date.localeCompare(b.date) ||
  (a.createdAt || 0) - (b.createdAt || 0) ||
  (a.version || 0) - (b.version || 0) ||
  a.id.localeCompare(b.id);
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (value) =>
  currency.format(value / 100).replace(/\.\d$/, (part) => part + "0");
const tempName = (id) => "Member " + id.slice(0, 10).toUpperCase();

function calculateLedger(rows) {
  const pledges = new Map();
  for (const row of rows) {
    if (row.kind === "Donation" && row.pledge)
      pledges.set(row.id, { ...row, paid: row.amount });
  }
  const members = new Map(),
    categories = new Map();
  const donations = [],
    payments = [],
    expenses = [],
    ledger = [],
    legacy = [];
  let fees = 0,
    direct = 0,
    extra = 0,
    spent = 0,
    cash = 0,
    online = 0,
    balance = 0;
  for (const row of rows.filter((r) => r.kind === "Member")) {
    members.set(row.id, {
      ...row,
      label: row.label || tempName(row.id),
      paid: 0,
      history: [],
    });
  }
  for (const row of rows.filter(
    (r) => r.kind === "Membership" && !r.member && r.newMember,
  )) {
    members.set(row.newMember, {
      id: row.newMember,
      kind: "Member",
      label: row.label || tempName(row.newMember),
      phone: row.phone,
      village: row.village,
      paid: 0,
      history: [],
      local: true,
      origin: row,
    });
  }
  for (const row of rows.filter((r) => r.kind !== "Member").sort(dateOrder)) {
    const item = { ...row };
    if (item.kind === "Income") {
      legacy.push(item);
      continue;
    }
    const n = item.amount;
    if (item.kind === "Membership") {
      const id = item.member || item.newMember || item.id;
      if (!members.has(id))
        members.set(id, {
          id,
          label: item.label || tempName(id),
          kind: "Member",
          paid: 0,
          history: [],
          implicit: true,
          phone: item.phone,
          village: item.village,
        });
      const member = members.get(id);
      item.label = member.label;
      item.phone = member.phone;
      item.fee = Math.min(n, Math.max(0, requiredFee(member) - member.paid));
      item.excess = n - item.fee;
      member.paid += n;
      member.history.push(item);
      fees += item.fee;
      payments.push(item);
      if (item.excess) {
        extra += item.excess;
        donations.push({
          ...item,
          amount: item.excess,
          source: "Excess Membership Payment",
          parent: item.id,
        });
      }
    } else if (item.kind === "Donation") {
      const parent = pledges.get(item.pledgeId);
      if (parent) {
        parent.paid += n;
        item.label = parent.label;
      }
      item.label = item.anonymous || !item.label ? "Anonymous" : item.label;
      direct += n;
      donations.push({ ...item, source: "Direct Donation" });
    } else if (item.kind === "Expense") {
      item.category ||= "Uncategorised";
      spent += n;
      expenses.push(item);
      categories.set(item.category, (categories.get(item.category) || 0) + n);
    }
    if (item.kind !== "Expense") {
      if (item.method === "Cash") cash += n;
      if (["UPI", "Bank transfer"].includes(item.method)) online += n;
    }
    balance += item.kind === "Expense" ? -n : n;
    ledger.push({ ...item, balance });
  }
  const promises = [...pledges.values()];
  for (const pledge of promises) pledge.pending = Math.max(0, pledge.pledge - pledge.paid);
  const donationPending = promises.reduce((sum, p) => sum + p.pending, 0);
  const people = [...members.values()];
  for (const m of people) {
    m.required = requiredFee(m);
    m.fee = Math.min(m.required, m.paid);
    m.pending = m.required - m.fee;
    m.excess = m.paid - m.fee;
    m.status = !m.paid ? "Unpaid" : m.pending ? "Partially Paid" : "Fully Paid";
  }
  // Only explicit links establish identity. Separate gifts can have identical names.
  const donorRows = [];
  for (const gift of donations) {
    if (gift.parent || pledges.has(gift.pledgeId)) continue;
    const pledge = pledges.get(gift.id);
    donorRows.push({
      id: gift.id,
      label: gift.label,
      anonymous: gift.anonymous || gift.label === "Anonymous",
      paid: pledge ? pledge.paid : gift.amount,
      pending: pledge ? pledge.pending : 0,
      source: gift.source,
    });
  }
  for (const person of people) {
    if (person.excess) donorRows.push({
      id: person.id,
      label: person.label,
      paid: person.excess,
      pending: 0,
      source: "Excess Membership Payment",
    });
  }
  const receivedDonors = donorRows.filter((r) => r.paid > 0);
  const full = people.filter((m) => !m.pending).length,
    unpaid = people.filter((m) => !m.paid).length;
  const waived = people.reduce((sum, m) => sum + (m.waived || 0), 0);
  const expected = people.length * initialFee - waived;
  return {
    people,
    waived,
    promises,
    donationPending,
    full,
    unpaid,
    partial: people.length - full - unpaid,
    expected,
    fees,
    pending: expected - fees,
    percent: expected ? Math.round((fees * 10000) / expected) / 100 : 0,
    donorRows,
    receivedDonors,
    donors: receivedDonors.length,
    direct,
    extra,
    received: fees + direct + extra,
    balance,
    spent,
    cash,
    online,
    donations,
    payments,
    expenses,
    categories,
    ledger,
    legacy,
  };
}

// A donor is one gift (including its installments) or one member's excess.
function donorId(gift) {
  return gift.parent
    ? gift.member || gift.newMember || gift.parent
    : gift.pledgeId || gift.id;
}

function donorProfile(report, id) {
  const donor = report.donorRows.find((entry) => entry.id === id);
  if (!donor) return null;
  const gifts = report.donations.filter((gift) => donorId(gift) === id);
  const original = gifts.find((gift) => gift.id === id) || gifts[0];
  return {
    ...donor,
    phone: donor.anonymous ? undefined : original?.phone,
    village: donor.anonymous ? undefined : original?.village || report.people.find((m) => m.id === id)?.village,
    pledge: original?.pledge,
    status: !donor.paid ? "Unpaid" : donor.pending ? "Partially Paid" : "Fully Paid",
    history: gifts,
  };
}
