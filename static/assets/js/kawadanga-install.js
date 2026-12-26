(() => {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator["standalone"];
  const navigation = performance.getEntriesByType("navigation")[0];
  if (standalone && (!navigation || navigation.type === "navigate")) {
    document.documentElement.classList.add("jalsa-launch");
    document.addEventListener("DOMContentLoaded", () => {
      const splash = document.getElementById("jalsa-splash");
      if (!splash) return;
      const dismiss = () => splash.remove();
      splash.addEventListener("animationend", event => {
        if (event.target === splash) dismiss();
      });
      splash.addEventListener("click", dismiss);
      window.addEventListener("pagehide", dismiss, {once: true});
      setTimeout(dismiss, 2300);
    }, {once: true});
  }

  let promptEvent;
  let installed = false;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    const button = document.getElementById("install-app");
    if (button) button.hidden = true;
  });

  document.addEventListener("DOMContentLoaded", () => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/jalsa-management/sw.js", {
        scope: "/jalsa-management",
      }).catch((error) => console.warn("Jalsa offline screen unavailable", error));
    }
    if (installed || standalone) return;
    const button = document.getElementById("install-app");
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const platform = ios ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "desktop";
    document.getElementById("install-" + platform).hidden = false;
    button.hidden = false;
    button.onclick = async () => {
      if (promptEvent) {
        const event = promptEvent;
        promptEvent = null;
        try {
          await event.prompt();
          return;
        } catch {
          // Some browsers withdraw the native prompt after navigation.
        }
      }
      const help = document.getElementById("install-help");
      if (help instanceof HTMLDialogElement) help.showModal();
    };
  });
})();
