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
  const pledge = {
    ...payment(0, "first"),
    kind: "Donation",
    label: "A",
    pledge: 45675,
  };
  const other = { ...pledge, id: "other", amount: 50000, pledge: 150000 };
  const part = {
    ...payment(56.75, "part"),
    kind: "Donation",
    pledgeId: pledge.id,
  };
  const rows = [member, payment(300), pledge, other, part];
  const s = calculate(rows);
  assert.equal(s.donationPending, 140000);
  assert.equal(s.promises[0].pending, 40000);
  assert.equal(s.promises[1].pending, 100000);
  assert.equal(s.pending, 70000);
  assert.equal(s.received, 85675);
  assert.equal(s.balance, 85675);
  assert.equal(calculate([pledge]).donors, 0);
  assert.equal(calculate([pledge]).receivedDonors.length, 0);
  assert.deepEqual(Array.from(s.receivedDonors, d => [d.id, d.paid]), [
    [pledge.id, 5675], [other.id, 50000],
  ]);
  rows.push({ ...part, amount: 40000, id: "final" });
  assert.equal(calculate(rows).promises[0].pending, 0);
  rows.pop();
  assert.equal(calculate(rows).promises[0].pending, 40000);
});

test("Assamese labels preserve submitted values, names and language preference", () => {
  const picker = { value: "en" };
  const storage = new Map([["kawadanga.language", "en"]]);
  class Option {
    textContent = "Donation";
    childNodes = [{ nodeType: 3, textContent: this.textContent }];
    closest() {
      return null;
    }
    hasAttribute() {
      return false;
    }
    getAttribute() {
      return null;
    }
  }
  const option = new Option();
  const document = {
    title: "Kawadanga Purabosti Jalsa",
    documentElement: {},
    getElementById: () => picker,
    body: { querySelectorAll: () => [option] },
  };
  const { tr, applyLanguage } = vm.runInNewContext(
    fs.readFileSync(
      path.join(__dirname, "../static/assets/js/kawadanga-i18n.js"),
      "utf8",
    ) + "\n({ tr, applyLanguage })",
    {
      document,
      HTMLOptionElement: Option,
      Node: { TEXT_NODE: 3 },
      localStorage: {
        getItem: (k) => storage.get(k),
        setItem: (k, v) => storage.set(k, v),
      },
    },
  );
  assert.equal(document.documentElement.lang, "as");
  assert.equal(storage.has("kawadanga.languageChoice"), false);
  assert.equal(document.title, "কাৱাদাঙা পুৰাবস্তি জলছা");
  assert.equal(option.childNodes[0].textContent, "অনুদান");
  assert.equal(option.value, "Donation");
  assert.equal(tr("Pending"), "বাকী");
  assert.equal(tr("Test donor"), "Test donor");
  picker.value = "en";
  applyLanguage();
  assert.equal(option.childNodes[0].textContent, "Donation");
  assert.equal(storage.get("kawadanga.languageChoice"), "en");
  assert.equal(tr("Pending"), "Pending");
});

test("roster includes unpaid members and named pledges without duplicating installments", () => {
  const gift = {
    kind: "Donation", label: "Same name", method: "Cash",
    date: "2026-12-20", amount: 0, pledge: 50000, id: "gift",
  };
  const rows = [
    member, { ...member, id: "b" }, payment(1100), payment(50, "q"),
    gift, { ...gift, id: "other" },
    { ...gift, id: "part", pledgeId: "gift", pledge: undefined, amount: 20000 },
    { ...gift, id: "anon", pledge: undefined, anonymous: true, amount: 2500 },
  ];
  const s = calculate(rows);
  assert.equal(s.people.length, 2);
  assert.equal(s.people[1].pending, 100000);
  assert.equal(s.donorRows.length, 4);
  assert.equal(s.donorRows.find(r => r.id === "gift").pending, 30000);
  assert.equal(s.donorRows.find(r => r.id === "other").paid, 0);
  assert.equal(s.donorRows.find(r => r.id === "anon").label, "Anonymous");
  assert.equal(s.donorRows.find(r => r.id === "a").paid, 15000);
  assert.equal(s.donorRows.reduce((sum, r) => sum + r.paid, 0), s.direct + s.extra);
  assert.equal(calculate([]).donorRows.length, 0);
});

test("donor profiles separate names and count only linked installments or excess", () => {
  const profile = vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../static/assets/js/kawadanga-ledger.js"), "utf8") + "\ndonorProfile",
  );
  const gift = {kind: "Donation", label: "A", date: "2026-12-10", method: "Cash", amount: 0};
  const report = calculate([
    member, payment(1100), payment(100, "q"),
    {...gift, id: "d", pledge: 50000, village: "Village"},
    {...gift, id: "single", amount: 3000},
    {...gift, id: "part", pledgeId: "d", amount: 20000},
    {...gift, id: "anon", anonymous: true, phone: "hidden", amount: 1000},
  ]);
  const pledge = profile(report, "d");
  assert.equal(pledge.village, "Village");
  assert.equal(pledge.pending, 30000);
  assert.equal(pledge.paid, 20000);
  assert.equal(pledge.history.length, 2);
  assert.equal(profile(report, "single").history.length, 1);
  assert.equal(profile(report, "anon").phone, undefined);
  assert.equal(profile(report, "a").history.reduce((sum, r) => sum + r.amount, 0), 20000);
  assert.equal(profile(report, "missing"), null);
});

test("a hardship waiver settles the fee without inventing receipts or a donor", () => {
  const approved = { ...member, waived: 50000 };
  const rows = [approved, payment(200), payment(300, "q")];
  const s = calculate(rows);
  assert.equal(s.people.length, 1);
  assert.equal(s.full, 1);
  assert.equal(s.people[0].status, "Fully Paid");
  assert.equal(s.waived, 50000);
  assert.equal(s.expected, 50000);
  assert.equal(s.pending, 0);
  assert.equal(s.received, 50000);
  assert.equal(s.balance, 50000);
  assert.equal(s.fees, 50000);
  assert.equal(s.cash, 0);
  assert.equal(s.online, 50000);
  assert.equal(s.ledger.length, 2);
  assert.equal(s.donorRows.length, 0);
  assert.equal(calculate([approved, payment(200)]).pending, 30000);
  const later = calculate([...rows, payment(100, "extra")]);
  assert.equal(later.extra, 10000);
  assert.equal(later.received, 60000);
  assert.equal(later.fees, 50000);
});

test("flexible waivers settle only the remaining fee, including paise", () => {
  for (const amount of [20000, 80000, 90000, 99999]) {
    const waived = 100000 - amount;
    const s = calculate([{ ...member, waived }, { ...payment(0), amount }]);
    assert.equal(s.fees, amount);
    assert.equal(s.balance, amount);
    assert.equal(s.waived, waived);
    assert.equal(s.pending, 0);
    assert.equal(s.full, 1);
    assert.equal(s.extra, 0);
  }
});
