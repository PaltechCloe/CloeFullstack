import "./AppLockPage.css";

export function initAppLockPage() {
  if (document.querySelector("#appLockPage")) return;

  const page = document.createElement("section");
  page.id = "appLockPage";
  page.className = "app-lock-page";
  page.setAttribute("aria-label", "Cloe locked");
  page.hidden = !window.AndroidMessages?.isAppLockEnabled?.();
  page.innerHTML = `
    <div class="app-lock-content">
      <h1>App locked</h1>
      <button id="appLockUnlockButton" type="button">Unlock with biometrics</button>
    </div>
  `;
  document.body.appendChild(page);

  page.querySelector("#appLockUnlockButton").addEventListener("click", () => {
    window.AndroidMessages?.unlockAppLock?.();
  });

  window.addEventListener("cloeapplockshow", () => {
    page.hidden = false;
  });
  window.addEventListener("cloeapplockhide", () => {
    page.hidden = true;
  });
}