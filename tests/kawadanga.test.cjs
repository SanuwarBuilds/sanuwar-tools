const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const calculate = vm.runInNewContext(
  fs.readFileSync(
    path.join(__dirname, "../static/assets/js/kawadanga-ledger.js"),
    "utf8",
  ) + "\ncalculateLedger",
);
const member = { kind: "Member", id: "a", label: "A" };
const payment = (amount, id = "p") => ({
  id,
  member: "a",
  kind: "Membership",
  method: "UPI",
  amount: amount * 100,
  date: "2026-12-10",
});
test("membership payments, corrections, reversals and linked excess", () => {
  for (const [amount, fee, pending, extra] of [
    [1000, 1000, 0, 0],
    [600, 600, 400, 0],
    [1500, 1000, 0, 500],
  ]) {
    const s = calculate([member, payment(amount)]);
    assert.equal(s.fees, fee * 100);
    assert.equal(s.pending, pending * 100);
    assert.equal(s.extra, extra * 100);
    assert.equal(s.received, amount * 100);
  }
  const rows = [member, payment(600), payment(700, "q")];
  const s = calculate(rows);
  assert.equal(s.people.length, 1);
  assert.equal(s.extra, 30000);
  assert.equal(s.donations[0].parent, "q");
  assert.equal(s.balance, 130000);
  rows[1] = payment(200);
  assert.equal(calculate(rows).pending, 10000);
  assert.equal(calculate(rows).donations.length, 0);
  rows.pop();
  assert.equal(calculate(rows).pending, 80000);
  rows.pop();
  assert.equal(calculate(rows).unpaid, 1);
});
test("cashbook balances exclude unclassified income and count each paise once", () => {
  const donation = { ...payment(100, "d"), kind: "Donation", method: "Cash" };
  const expense = { ...payment(50, "e"), kind: "Expense", category: "Stage" };
  const rows = [
    member,
    payment(1500),
    donation,
    expense,
    { ...payment(300, "old"), kind: "Income" },
  ];
  const s = calculate(rows);
  assert.equal(s.legacy.length, 1);
  assert.equal(s.balance, 155000);
  assert.equal(s.cash, 10000);
  assert.equal(s.online, 150000);
  assert.equal(s.categories.get("Stage"), 5000);
  assert.equal(s.ledger.at(-1).balance, s.balance);
  donation.amount = 20005;
  assert.equal(calculate(rows).balance, 165005);
  rows.splice(3, 1);
  assert.equal(calculate(rows).balance, 170005);
});
test("custom pledges track each donor separately and only received cash is counted", () => {
  const pledge = { ...payment(0, "first"), kind: "Donation", label: "A", pledge: 45675 };
  const other = { ...pledge, id: "other", amount: 50000, pledge: 150000 };
  const part = { ...payment(56.75, "part"), kind: "Donation", pledgeId: pledge.id };
  const rows = [member, payment(300), pledge, other, part];
  const s = calculate(rows);
  assert.equal(s.donationPending, 140000);
  assert.equal(s.promises[0].pending, 40000);
  assert.equal(s.promises[1].pending, 100000);
  assert.equal(s.pending, 70000);
  assert.equal(s.received, 85675);
  assert.equal(s.balance, 85675);
  assert.equal(calculate([pledge]).donors, 0);
  rows.push({ ...part, amount: 40000, id: "final" });
  assert.equal(calculate(rows).promises[0].pending, 0);
  rows.pop();
  assert.equal(calculate(rows).promises[0].pending, 40000);
});
