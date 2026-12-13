import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const home = homedir();
const androidHome = process.env.ANDROID_HOME || path.join(home, ".local/android-sdk");
const adb = path.join(androidHome, "platform-tools", "adb");
const cachedGradle = path.join(home, ".cache/cloe-android/tools/gradle-8.9/bin/gradle");
const javaHome = process.env.JAVA_HOME || path.join(home, ".cache/cloe-android/tools/jdk-17.0.21+9");
const apkPath = path.join(root, "android/app/build/outputs/apk/release/app-release.apk");
const progressScript = path.join(root, "scripts/release-progress.gradle");
const gradle = existsSync(cachedGradle) ? cachedGradle : path.join(root, "android", "gradlew");
const configuration = { ...loadEnv("production", root, ""), ...process.env };
const gradleEnv = {
  ...configuration,
  ANDROID_HOME: androidHome,
};
const useColors = Boolean(process.stdout.isTTY && process.env.NO_COLOR === undefined);
const colors = {
  cyan: "\u001b[36m",
  green: "\u001b[32m",
  white: "\u001b[37m",
  gray: "\u001b[37m",
  yellow: "\u001b[33m",
  reset: "\u001b[0m",
};

if (existsSync(javaHome)) gradleEnv.JAVA_HOME = javaHome;

function print(message, color = "white", indent = 0) {
  const text = `${" ".repeat(indent)}${message}`;
  console.log(useColors ? `${colors[color]}${text}${colors.reset}` : text);
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const { quiet = false, ...spawnOptions } = options;
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      ...spawnOptions,
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (!quiet) process.stdout.write(text);
    });
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      if (!quiet) process.stderr.write(text);
    });
    child.once("error", (error) => reject(new Error(`Failed to start ${command}: ${error.message}`)));
    child.once("exit", (code, signal) => {
      if (code === 0) resolve(stdout.trim());
      else {
        if (quiet && stdout.trim()) process.stdout.write(stdout.trim() + "\n");
        if (quiet && stderr.trim()) process.stderr.write(stderr.trim() + "\n");
        reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code}${signal ? ` (${signal})` : ""}.`));
      }
    });
  });
}

function runGradleWithProgress(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      output += text;
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      if (output.trim()) console.error(output.trim());
      reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

function formatDuration(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

function formatFileSize(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes.toLocaleString()} bytes)`;
}

try {
  if (!existsSync(adb)) throw new Error(`adb not found: ${adb}`);
  if (!existsSync(path.join(root, "android/ota-signing-private.pem"))
    || !existsSync(path.join(root, "android/ota-signing-public.pem"))) {
    throw new Error("OTA signing keys are missing. Run npm run ota:keys before release.");
  }
  if (!configuration.VITE_SUPABASE_URL || !configuration.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("OTA requires VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local or the environment.");
  }
  if (!/^[^/\s]+\/[^/\s]+$/.test(configuration.CLOE_RELEASE_REPOSITORY || "")) {
    throw new Error("Set CLOE_RELEASE_REPOSITORY to the GitHub owner/repository for Cloe releases.");
  }

  console.log();
  print("Creating an Optimized Production Build...", "cyan");
  await run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
    cwd: root,
    env: gradleEnv,
    quiet: true,
  });

  console.log();
  print("Checking and publishing CloeFullstack source changes...", "green");
  print("CloeFullstack changes", "cyan");
  await run(process.execPath, [path.join(root, "scripts/publish-source.js")], {
    cwd: root,
    env: gradleEnv,
  });

  console.log();
  print("Syncing the Android project...", "green");
  await run(gradle, [
    "-p",
    "android",
    "--no-daemon",
    "-PwebAssetsPrebuilt",
    "syncWebAssets",
  ], { cwd: root, env: gradleEnv, quiet: true });
  print("Android project synced successfully.", "gray");

  console.log();
  print("Publishing the OTA web bundle...", "green");
  await run(process.execPath, [path.join(root, "scripts/publish-ota-bundle.js")], {
    cwd: root,
    env: gradleEnv,
  });

  console.log();
  print("Building the signed Android release APK...", "green");
  const buildStartedAt = Date.now();
  await runGradleWithProgress(gradle, [
    "-p",
    "android",
    "--no-daemon",
    "-PwebAssetsPrebuilt",
    "--init-script",
    progressScript,
    "assembleRelease",
  ], {
    cwd: root,
    env: gradleEnv,
  });
  if (!existsSync(apkPath)) throw new Error(`Release APK was not generated at ${apkPath}.`);
  const apkSize = (await stat(apkPath)).size;
  console.log(useColors
    ? `${colors.green}BUILD SUCCESSFUL in ${formatDuration(Date.now() - buildStartedAt)}${colors.reset}`
    : `BUILD SUCCESSFUL in ${formatDuration(Date.now() - buildStartedAt)}`);
  print(`Release APK built successfully: ${apkPath}`, "gray");
  print(`Release APK size: ${formatFileSize(apkSize)}`, "gray");

  console.log();
  const deviceId = await run(adb, ["get-serialno"], { quiet: true });
  print(`Installing release APK on Android device ${deviceId} using ADB streaming...`, "white");
  const installOutput = await run(adb, ["install", "--streaming", "-r", apkPath], { quiet: true });
  for (const line of installOutput.split(/\r?\n/).filter(Boolean)) {
    print(line, line === "Success" ? "cyan" : "gray");
  }
  print("Release APK installed successfully.", "cyan");

  console.log();
  print("Updating the existing GitHub Cloe release APK...", "green");
  await run(process.execPath, [
    path.join(root, "scripts/publish-app-releases.js"),
    apkPath,
  ], { cwd: root, env: gradleEnv });
  print("Release Updated", "green");

  console.log();
  print("Release process completed successfully.", "green");
  for (const cachePath of ["node_modules/.cache", "node_modules/.vite"]) {
    const absoluteCachePath = path.join(root, cachePath);
    if (!existsSync(absoluteCachePath)) continue;
    rmSync(absoluteCachePath, { recursive: true, force: true });
    console.log(useColors
      ? `${colors.green}Cleared frontend cache${colors.reset} at ${cachePath}`
      : `Cleared frontend cache at ${cachePath}`);
  }
} catch (error) {
  if (!error?.silent) console.error(error.message);
  process.exitCode = 1;
}