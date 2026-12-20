"use strict";
(() => {
  const form = document.querySelector("#jalsa-access");
  const endpoint = "/jalsa-management";
  async function post(path, body) {
    const response = await fetch(endpoint + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": document.querySelector("meta[name=csrf]").content,
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!data.ok) throw Error(data.error || "Please try again.");
    location.replace(location.search === "?report" ? endpoint : endpoint + "/committee");
  }
  document.querySelector("#logout")?.addEventListener("click", () =>
    post("/logout", {}).catch(() => location.reload()),
  );
  if (!form) return;
  const mode = form.querySelector("#mode");
  const submit = form.querySelector(".primary");
  const token = form.elements.token;
  const password = form.elements.password;
  const error = form.querySelector("[role=alert]");
  mode.onclick = () => {
    const setup = token.disabled;
    token.disabled = !setup;
    token.required = setup;
    document.querySelector("#setup-field").style.display = setup ? "block" : "none";
    document.querySelector("#setup-field").hidden = !setup;
    password.autocomplete = setup ? "new-password" : "current-password";
    document.querySelector("#password-label").textContent = setup ? "New password (12+ characters)" : "Password";
    mode.textContent = setup ? "Back to sign in" : "First time? Set password";
    submit.textContent = setup ? "Activate and sign in" : "Sign in";
    error.textContent = "";
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await post("/login", Object.fromEntries(new FormData(form)));
    } catch (err) {
      error.textContent = err.message;
      submit.disabled = false;
    }
  };
})();
