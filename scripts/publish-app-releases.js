import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, statSync, mkdirSync, createReadStream } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import https from "node:https";
import { loadEnv } from "vite";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const home = homedir();
const configuration = { ...loadEnv("production", root, ""), ...process.env };
const repository = configuration.CLOE_RELEASE_REPOSITORY || "";
const githubUser = configuration.CLOE_RELEASE_GITHUB_USER || repository.split("/")[0];
const cloeApk = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, "android/app/build/outputs/apk/release/app-release.apk");
const outputDirectory = path.join(root, "release-assets");

const useColors = process.env.NO_COLOR === undefined;
const terminalColors = {
  cyan: "\u001b[36m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  reset: "\u001b[0m",
};

function executeHost(command, args, options = {}) {
  const executable = existsSync("/run/host") && existsSync("/usr/bin/flatpak-spawn")
    ? "/usr/bin/flatpak-spawn"
    : command;
  const commandArgs = executable === "/usr/bin/flatpak-spawn"
    ? ["--host", command, ...args]
    : args;
  const result = spawnSync(executable, commandArgs, {
    cwd: options.cwd || root,
    encoding: "utf8",
    stdio: "pipe",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${(result.stderr || result.stdout || "").trim()}`);
  }
  return (result.stdout || "").trim();
}

function runLocal(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    env: { ...process.env, ...(options.env || {}) },
    encoding: "utf8",
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

function ensureGithubRelease(tag, title) {
  const view = spawnSync("/usr/bin/flatpak-spawn", ["--host", "gh", "release", "view", tag, "--repo", repository, "--json", "tagName"], {
    cwd: root,
    encoding: "utf8",
    stdio: "pipe",
  });
  if (view.status === 0) return;

  executeHost("gh", [
    "release", "create", tag,
    "--repo", repository,
    "--title", title,
    "--notes", `Latest ${title} release APK`,
  ]);
}

function getGithubToken() {
  return executeHost("gh", ["auth", "token", "--hostname", "github.com", "--user", githubUser]);
}

function githubJson(token, method, requestPath, body) {
  return new Promise((resolve, reject) => {
    const request = https.request({
      hostname: "api.github.com",
      path: requestPath,
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "Cloe-Release-Builder",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }, (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`GitHub API HTTP ${response.statusCode}: ${text || response.statusMessage}`));
          return;
        }
        resolve(text ? JSON.parse(text) : null);
      });
    });
    request.on("error", reject);
    request.setTimeout(120000, () => request.destroy(new Error("GitHub release request timed out")));
    if (body) request.write(JSON.stringify(body));
    request.end();
  });
}

async function getOrCreateRelease(token, tag, title) {
  try {
    return await githubJson(token, "GET", `/repos/${repository}/releases/tags/${encodeURIComponent(tag)}`);
  } catch (error) {
    if (!error.message.includes("HTTP 404")) throw error;
    return githubJson(token, "POST", `/repos/${repository}/releases`, {
      tag_name: tag,
      name: title,
      body: `Latest ${title} release APK`,
      draft: false,
      prerelease: false,
    });
  }
}

function formatUploadProgress(assetName, uploaded, total) {
  const percentage = total ? Math.min(100, Math.floor(uploaded * 100 / total)) : 100;
  const width = 28;
  const filled = Math.floor(percentage * width / 100);
  const bar = `${"=".repeat(Math.max(0, filled - 1))}${filled ? ">" : ""}${" ".repeat(Math.max(0, width - filled))}`;
  process.stdout.write(useColors
    ? `\r${terminalColors.cyan}Uploading ${assetName} [${bar}] ${percentage}% ${Math.floor(uploaded / 1024)} / ${Math.floor(total / 1024)} KB${terminalColors.reset}`
    : `\rUploading ${assetName} [${bar}] ${percentage}% ${Math.floor(uploaded / 1024)} / ${Math.floor(total / 1024)} KB`);
}

function uploadAsset(token, uploadUrl, assetName, apkPath) {
  return new Promise((resolve, reject) => {
    const fileSize = statSync(apkPath).size;
    const url = new URL(uploadUrl.replace(/\{.*$/, ""));
    url.searchParams.set("name", assetName);
    if (url.hostname !== "uploads.github.com") {
      reject(new Error("GitHub returned an unexpected upload host"));
      return;
    }

    let uploaded = 0;
    let lastPercentage = -1;
    const request = https.request({
      hostname: url.hostname,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Length": fileSize,
        "Content-Type": "application/vnd.android.package-archive",
        "User-Agent": "Cloe-Release-Builder",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        process.stdout.write("\n");
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`GitHub upload HTTP ${response.statusCode}: ${body || response.statusMessage}`));
          return;
        }
        resolve(JSON.parse(body));
      });
    });

    const stream = createReadStream(apkPath);
    stream.on("data", (chunk) => {
      uploaded += chunk.length;
      const percentage = fileSize === 0 ? 100 : Math.floor(uploaded * 100 / fileSize);
      if (percentage !== lastPercentage) {
        lastPercentage = percentage;
        formatUploadProgress(assetName, uploaded, fileSize);
      }
    });
    stream.on("error", (error) => request.destroy(error));
    request.on("error", (error) => {
      process.stdout.write("\n");
      reject(error);
    });
    request.setTimeout(120000, () => request.destroy(new Error("GitHub APK upload timed out")));
    stream.pipe(request);
  });
}

async function publishAsset(token, tag, title, assetName, apkPath) {
  const release = await getOrCreateRelease(token, tag, title);
  const oldAssets = (release.assets || []).filter((asset) => asset.name === assetName);
  for (const asset of oldAssets) {
    console.log(useColors
      ? `${terminalColors.cyan}Replacing ${assetName} (old: ${asset.size} bytes)...${terminalColors.reset}`
      : `Replacing ${assetName} (old: ${asset.size} bytes)...`);
    await githubJson(token, "DELETE", `/repos/${repository}/releases/assets/${asset.id}`);
  }
  await uploadAsset(token, release.upload_url, assetName, apkPath);
  console.log(useColors
    ? `${terminalColors.green}Verified ${assetName}: ${statSync(apkPath).size} bytes${terminalColors.reset}`
    : `Verified ${assetName}: ${statSync(apkPath).size} bytes`);
}

async function main() {
  if (!/^[^/\s]+\/[^/\s]+$/.test(repository)) {
    throw new Error("Set CLOE_RELEASE_REPOSITORY to the GitHub owner/repository for Cloe releases.");
  }
  const token = getGithubToken();

  if (!existsSync(cloeApk) || statSync(cloeApk).size === 0) {
    throw new Error(`Cloe release APK was not found: ${cloeApk}`);
  }

  console.log(useColors
    ? `\n${terminalColors.yellow}Publishing Cloe/Cloe.apk...${terminalColors.reset}`
    : "\nPublishing Cloe/Cloe.apk...");
  await publishAsset(token, "Cloe", "Cloe", "Cloe.apk", cloeApk);

  console.log(useColors
    ? `\n${terminalColors.green}GitHub release assets updated:${terminalColors.reset}`
    : "\nGitHub release assets updated:");
  console.log(`- https://github.com/${repository}/releases/download/Cloe/Cloe.apk`);
}

main().catch((error) => {
  console.error(`Release publish failed: ${error.message}`);
  process.exitCode = 1;
});
