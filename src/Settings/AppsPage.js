import "./AppsPage.css";

const apps = [
  {
    id: "somalux",
    name: "Somalux",
    description: "Books and exam papers",
    logo: "./apps/somalux.png",
    packages: ["com.somalux.app", "com.somalux"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Somalux/Somalux.apk",
  },
  {
    id: "pokie",
    name: "Pokie",
    description: "Your gallery collection",
    logo: "./apps/pokie.png",
    packages: ["com.playerpal.app", "com.playerpal", "com.playpal"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/PlayPal/PlayPal.apk",
  },
  {
    id: "joblink",
    name: "Joblink",
    description: "Jobs and Talents",
    logo: "./apps/joblink.png",
    packages: ["com.joblink.app", "com.joblink"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Joblink/Joblink.apk",
  },
  {
    id: "luminar",
    name: "Luminar",
    description: "Learn and grow",
    logo: "./apps/luminar.png",
    packages: ["com.luminar.app", "com.luminar"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Luminar/Luminar.apk",
  },
  {
    id: "staylink",
    name: "Staylink",
    description: "Stay connected",
    logo: "./apps/staylink.png",
    packages: ["com.staylink.app", "com.staylink"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/StayLink/Staylink.apk",
  },
  {
    id: "simless",
    name: "Simless",
    description: "Calls and Contacts",
    logo: "./apps/simless.svg",
    packages: ["com.simles.contacts"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Simles/simless.apk",
  },
  {
    id: "cloe-messages",
    name: "Cloe",
    description: "Messages",
    logo: "./apps/cloe.png",
    packages: ["com.paltech.cloe.messages"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Cloe/Cloe.apk",
  },
  {
    id: "cloe",
    name: "Cloe",
    description: "Contacts",
    logo: "./apps/cloe.png",
    packages: ["com.cloe.contacts"],
    downloadUrl: "https://github.com/somalux254-ux/Somalux2.0Frontend/releases/download/Cloe/Cloe.apk",
  },
];

const appsWithMintLogoBackground = new Set(["pokie", "joblink", "somalux", "staylink", "luminar"]);

let removeDownloadListeners;

export function disposeAppsPage() {
  removeDownloadListeners?.();
  removeDownloadListeners = null;
}

export function renderAppsPage({ container }) {
  disposeAppsPage();
  container.innerHTML = `
    <section class="settings-section apps-catalog" aria-label="Paltech apps">
      <aside class="settings-app-download-panel" id="appDownloadPanel" hidden aria-live="polite">
        <img class="settings-app-download-logo" id="appDownloadLogo" alt="" hidden>
        <div class="settings-app-download-copy">
          <strong id="appDownloadTitle">Downloading app</strong>
          <div class="settings-app-download-track" aria-hidden="true">
            <span id="appDownloadBar"></span>
          </div>
        </div>
        <strong class="settings-app-download-percent" id="appDownloadPercent">…</strong>
        <button class="settings-app-download-cancel" id="appDownloadCancel" type="button">Cancel</button>
      </aside>
      <div class="settings-app-list">
        ${apps.map((app) => `
          <article class="settings-app-row">
            ${app.logo ? `<img class="settings-app-logo${appsWithMintLogoBackground.has(app.id) ? " settings-app-logo-branded" : ""}" src="${app.logo}" alt="">` : '<span class="settings-app-logo-placeholder" aria-hidden="true"></span>'}
            <span class="settings-app-details">
              <span class="settings-app-name">${app.name}</span>
              <span class="settings-app-description">${app.description}</span>
                <span class="settings-app-status" data-status="${app.id}" aria-live="polite"></span>
            </span>
            <span class="settings-app-action" data-app="${app.id}"></span>
          </article>`).join("")}
      </div>
    </section>`;

  const bridge = window.AndroidMessages;
  let activeDownloadId = bridge?.getActiveRelatedAppDownloadId?.() || null;
  const downloadPanel = container.querySelector("#appDownloadPanel");
  const downloadLogo = container.querySelector("#appDownloadLogo");
  const downloadTitle = container.querySelector("#appDownloadTitle");
  const downloadBar = container.querySelector("#appDownloadBar");
  const downloadPercent = container.querySelector("#appDownloadPercent");
  const downloadCancel = container.querySelector("#appDownloadCancel");

  const showDownloadPanel = (app, progress = -1) => {
    if (!downloadPanel) return;
    downloadPanel.hidden = false;
    downloadLogo.hidden = !app.logo;
    downloadLogo.classList.toggle("settings-app-logo-branded", appsWithMintLogoBackground.has(app.id));
    if (app.logo) downloadLogo.src = app.logo;
    else downloadLogo.removeAttribute("src");
    downloadTitle.textContent = `Downloading ${app.name}`;
    downloadBar.style.width = progress > 0 ? `${Math.min(progress, 100)}%` : "0%";
    downloadPercent.textContent = progress < 0 ? "…" : `${progress}%`;
  };

  const hideDownloadPanel = () => {
    if (downloadPanel) downloadPanel.hidden = true;
  };

  downloadCancel.addEventListener("click", () => {
    if (activeDownloadId) bridge?.cancelRelatedAppDownload?.(activeDownloadId);
  });

  const setStatus = (appId, message = "") => {
    const status = container.querySelector(`[data-status="${appId}"]`);
    if (status) status.textContent = message;
  };

  const renderAction = (app) => {
    const action = container.querySelector(`[data-app="${app.id}"]`);
    if (!action) return;
    action.replaceChildren();
    const installedPackage = app.packages.find((packageName) => bridge?.isRelatedAppInstalled?.(packageName));

    if (installedPackage) {
      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.className = "settings-app-button";
      openButton.textContent = "Open";
      openButton.setAttribute("aria-label", `Open ${app.name}`);
      openButton.addEventListener("click", () => {
        if (!bridge?.openRelatedApp?.(installedPackage)) {
          setStatus(app.id, "Unable to open app");
        }
      });
      action.append(openButton);
      return;
    }

    if (bridge?.isRelatedAppDownloaded?.(app.id)) {
      const installButton = document.createElement("button");
      installButton.type = "button";
      installButton.className = "settings-app-button";
      installButton.textContent = "Install";
      installButton.setAttribute("aria-label", `Install ${app.name}`);
      installButton.addEventListener("click", () => {
        if (!bridge.installRelatedApp?.(app.id)) {
          setStatus(app.id, "Allow installs from Cloe in Android settings, then try again");
        } else {
          setStatus(app.id, "Waiting for Android installer");
        }
      });
      action.append(installButton);
      return;
    }

    if (activeDownloadId === app.id) {
      renderDownloadProgress(app, action, -1);
      return;
    }

    if (bridge?.downloadRelatedApp) {
      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.className = "settings-app-button";
      downloadButton.textContent = "Download";
      downloadButton.setAttribute("aria-label", `Download ${app.name}`);
      downloadButton.addEventListener("click", () => {
        if (activeDownloadId) {
          setStatus(app.id, "Another app is downloading");
          return;
        }
        if (bridge.downloadRelatedApp(app.id)) {
          activeDownloadId = app.id;
          setStatus(app.id, "");
          showDownloadPanel(app, -1);
          renderDownloadProgress(app, action, -1);
        } else {
          setStatus(app.id, "Could not start download");
        }
      });
      action.append(downloadButton);
      return;
    }

    const downloadLink = document.createElement("a");
    downloadLink.className = "settings-app-button";
    downloadLink.href = app.downloadUrl;
    downloadLink.textContent = "Download";
    downloadLink.setAttribute("aria-label", `Download ${app.name}`);
    action.append(downloadLink);
  };

  const renderDownloadProgress = (app, action, progress) => {
    action.replaceChildren();
    const downloadControl = document.createElement("div");
    downloadControl.className = "settings-app-download-control";
    const progressBar = document.createElement("progress");
    progressBar.max = 100;
    progressBar.setAttribute("aria-label", `Downloading ${app.name}`);
    const progressLabel = document.createElement("span");
    progressLabel.textContent = progress < 0 ? "…" : `${progress}%`;
    if (progress >= 0) progressBar.value = progress;
    downloadControl.append(progressBar, progressLabel);

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "settings-app-cancel";
    cancelButton.textContent = "Cancel";
    cancelButton.setAttribute("aria-label", `Cancel ${app.name} download`);
    cancelButton.addEventListener("click", () => bridge?.cancelRelatedAppDownload?.(app.id));
    action.append(downloadControl, cancelButton);
  };

  const onProgress = (event) => {
    const { appId, progress } = event.detail || {};
    const app = apps.find((item) => item.id === appId);
    const action = app && container.querySelector(`[data-app="${appId}"]`);
    if (!app || !action || activeDownloadId !== appId) return;
    renderDownloadProgress(app, action, Number(progress));
    setStatus(appId, Number(progress) < 0 ? "Downloading" : "");
    showDownloadPanel(app, Number(progress));
  };
  const onComplete = (event) => {
    const { appId } = event.detail || {};
    const app = apps.find((item) => item.id === appId);
    if (!app) return;
    activeDownloadId = null;
    setStatus(appId, "Download complete");
    renderAction(app);
    hideDownloadPanel();
  };
  const onError = (event) => {
    const { appId, message } = event.detail || {};
    const app = apps.find((item) => item.id === appId);
    if (!app) return;
    activeDownloadId = null;
    setStatus(appId, message || "Download failed");
    renderAction(app);
    hideDownloadPanel();
  };
  const onCancelled = (event) => {
    const { appId } = event.detail || {};
    const app = apps.find((item) => item.id === appId);
    if (!app) return;
    activeDownloadId = null;
    setStatus(appId, "Download cancelled");
    renderAction(app);
    hideDownloadPanel();
  };

  window.addEventListener("appdownloadprogress", onProgress);
  window.addEventListener("appdownloadcomplete", onComplete);
  window.addEventListener("appdownloaderror", onError);
  window.addEventListener("appdownloadcancelled", onCancelled);
  removeDownloadListeners = () => {
    window.removeEventListener("appdownloadprogress", onProgress);
    window.removeEventListener("appdownloadcomplete", onComplete);
    window.removeEventListener("appdownloaderror", onError);
    window.removeEventListener("appdownloadcancelled", onCancelled);
  };

  for (const app of apps) renderAction(app);
  if (activeDownloadId) {
    const activeApp = apps.find((app) => app.id === activeDownloadId);
    if (activeApp) showDownloadPanel(activeApp, -1);
  }
}