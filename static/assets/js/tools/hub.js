"use strict";
(() => {
  const search = document.getElementById("tp-search");
  const grid = document.getElementById("tp-grid");
  const count = document.getElementById("tp-visible");
  const empty = document.getElementById("tp-empty");
  const smart = document.getElementById("tp-smart");
  const smartHit = document.getElementById("tp-smart-hit");
  const smartLabel = document.getElementById("tp-smart-label");
  const examples = [...document.querySelectorAll("[data-smart-example]")];
  const chips = [...document.querySelectorAll(".tp-chip")];
  if (!search || !grid) return;
  let category = "All";
  let smartTarget = null;
  const cards = [...grid.querySelectorAll(".dir-tool")];
  const groups = [...grid.querySelectorAll(".dir-group")];
  const apply = () => {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    cards.forEach((card) => {
      const matchCategory = category === "All" || card.dataset.category === category;
      const matchQuery = !query || card.dataset.search.includes(query);
      const show = matchCategory && matchQuery;
      card.hidden = !show;
      if (show) visible += 1;
    });
    groups.forEach((group) => { group.hidden = !group.querySelector(".dir-tool:not([hidden])"); });
    count.textContent = visible;
    empty.hidden = visible !== 0 || Boolean(smartTarget);
  };
  const updateSmart = () => {
    smartTarget = window.ToolSmartSearch?.parse ? window.ToolSmartSearch.parse(search.value) : null;
    if (smart && smartHit && smartLabel) {
      smart.hidden = !smartTarget;
      smartLabel.textContent = smartTarget ? smartTarget.label : "";
    }
    apply();
  };
  const openSmart = () => {
    if (smartTarget) location.assign(smartTarget.href);
  };
  const setCategory = (value, syncUrl = true) => {
    category = value;
    chips.forEach((item) => {
      const active = item.dataset.category === category;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    if (syncUrl) {
      const url = new URL(location.href);
      if (category === "All") url.searchParams.delete("category");
      else url.searchParams.set("category", category);
      history.replaceState(null, "", url);
    }
    apply();
  };
  chips.forEach((chip) => chip.addEventListener("click", () => setCategory(chip.dataset.category)));
  examples.forEach((button) => button.addEventListener("click", () => {
    search.value = button.dataset.smartExample || button.textContent;
    updateSmart();
    search.focus();
  }));
  search.addEventListener("input", updateSmart);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && smartTarget) {
      event.preventDefault();
      openSmart();
    }
  });
  if (smartHit) smartHit.addEventListener("click", openSmart);
  const requested = new URLSearchParams(location.search).get("category");
  if (requested && chips.some((chip) => chip.dataset.category === requested)) setCategory(requested, false);
  updateSmart();
})();
