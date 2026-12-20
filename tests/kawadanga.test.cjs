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
