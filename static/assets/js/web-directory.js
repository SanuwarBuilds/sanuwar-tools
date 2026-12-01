(() => {
  const root = document.querySelector(".wd");
  if (!root) return;
  const key = "sanuwar.webDirectory.v1";
  let state = {};
  try { state = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const list = name => Array.isArray(state[name]) ? state[name] : [];
  const status = root.querySelector("[data-directory-status]");
  function write() {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { status.textContent = "Browser storage is unavailable. Changes last for this page only."; }
  }
  function refresh() {
    for (const [attr, group, active, idle] of [["save","saved","Saved","Save"],["compare","compare","Selected","Compare"]]) {
      root.querySelectorAll("[data-" + attr + "]").forEach(button => {
        const selected = list(group).some(r => r.id === button.closest("[data-record]").dataset.record);
        button.textContent = selected ? active : idle;
        button.setAttribute("aria-pressed", String(selected));
      });
    }
    root.querySelector("#wd-results")?.classList.toggle("is-list", !!state.listView);
    const view = root.querySelector("[data-view]");
    if (view) view.textContent = state.listView ? "Grid view" : "List view";
  }
  function panel(group) {
    const target = root.querySelector("[data-library-panel]");
    target.replaceChildren();
    const title = document.createElement("h3");
    title.textContent = {saved:"Bookmarks",recent:"Recently visited",compare:"Website comparison"}[group];
    target.append(title);
    const ul = document.createElement("ul");
    for (const item of list(group)) {
      if (!/^[a-z0-9-]+$/.test(item.id)) continue;
      const li = document.createElement("li"), a = document.createElement("a");
      a.href = "/websites/site/" + item.id + "/";
      a.textContent = item.name;
      li.append(a);
      if (group === "compare") li.append(" · " + item.price + " · " + item.platform + " · " + item.score + "/100");
      ul.append(li);
    }
    target.append(ul.children.length ? ul : document.createTextNode("No websites here yet."));
    target.dataset.open = group;
  }
  root.querySelector("[data-directory-controls]")?.removeAttribute("hidden");
  const query = root.querySelector("#wd-query");
  if (query) {
    if (query.value) { state.searches = [query.value,...list("searches").filter(q=>q!==query.value)].slice(0,6); write(); }
    for (const term of list("searches")) {
      const option = document.createElement("option"); option.value = term; query.list.prepend(option);
    }
  }
  refresh();
  root.addEventListener("click", async event => {
    const el = event.target.closest("button,a");
    if (!el) return;
    const d = el.dataset, record = el.closest("[data-record]")?.dataset;
    if ("library" in d) return panel(d.library);
    if ("view" in d) { state.listView = !state.listView; write(); refresh(); return; }
    if ("copy" in d || "share" in d) {
      try {
        if ("share" in d && navigator.share) await navigator.share({url:location.href,title:document.title});
        else { await navigator.clipboard.writeText(d.copy || location.href); status.textContent = "Link copied."; }
      } catch (error) { if (error.name !== "AbortError") status.textContent = "Copy the link from the address bar or Visit website button."; }
      return;
    }
    const group = "save" in d ? "saved" : "compare" in d ? "compare" : "visit" in d ? "recent" : "";
    if (!record || !group) return;
    const item = {id:record.record,name:record.name,price:record.price,platform:record.platform,score:record.score};
    const old = list(group), rest = old.filter(r => r.id !== item.id);
    state[group] = group !== "recent" && rest.length < old.length ? rest : [item,...rest].slice(0,group === "compare" ? 4 : 100);
    write(); refresh();
    const open = root.querySelector("[data-library-panel]")?.dataset.open;
    if (open) panel(open);
  });
})();
