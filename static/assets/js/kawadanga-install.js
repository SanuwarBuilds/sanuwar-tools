(() => {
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
    if (installed || matchMedia("(display-mode: standalone)").matches || navigator["standalone"]) return;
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
