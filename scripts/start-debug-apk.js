import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const home = homedir();
const androidHome = process.env.ANDROID_HOME || path.join(home, ".local/android-sdk");
const adb = path.join(androidHome, "platform-tools", "adb");
const cachedGradle = path.join(home, ".cache/cloe-android/tools/gradle-8.9/bin/gradle");
const javaHome = process.env.JAVA_HOME || path.join(home, ".cache/cloe-android/tools/jdk-17.0.21+9");
const viteUrl = "http://127.0.0.1:5173/";
const apkPath = path.join(root, "android/app/build/outputs/apk/debug/app-debug.apk");
const appName = "Cloe";
let viteProcess;
let viteLog = "";
let viteExitHandled = false;
const useColors = process.env.NO_COLOR === undefined;
const colors = {
  cyan: "\u001b[36m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  red: "\u001b[31m",
  reset: "\u001b[0m",
};

function clearTerminal() {
  if (process.stdout.isTTY) process.stdout.write("\x1Bc");
  else console.log();
}

function printHeader() {
  clearTerminal();
  console.log(useColors ? `${colors.cyan}${appName} Android Live-Debug Startup${colors.reset}` : `${appName} Android Live-Debug Startup`);
  console.log();
}

function printReadySummary(deviceId) {
  console.log();
  console.log(useColors ? `${colors.cyan}${appName} Live Debug Ready${colors.reset}` : `${appName} Live Debug Ready`);
  connectionStatus("Device", deviceId || "Connected.", "green");
  console.log(useColors ? `${colors.green}✅ Live reload active${colors.reset}` : "✅ Live reload active");
  console.log(useColors ? `${colors.green}✅ React development server is running${colors.reset}` : "✅ React development server is running");
  console.log("Make a React source change and save to reload the app.");
  console.log();
}

function status(label, message, color = "cyan") {
  const prefix = useColors ? `${colors[color]}${label}:${colors.reset}` : `${label}:`;
  console.log(`${prefix} ${message}`);
}

function connectionStatus(label, message, color) {
  const text = `${label} ${message}`;
  console.log(useColors && color ? `${colors[color]}${text}${colors.reset}` : text);
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });
    child.once("error", (error) => reject(new Error(`Failed to start ${command}: ${error.message}`)));
    child.once("exit", (code, signal) => {
      if (code === 0) resolve();
      else {
        const detail = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
        reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code}${signal ? ` (${signal})` : ""}.${detail ? `\n${detail}` : ""}`));
      }
    });
  });
}

function runQuiet(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore", ...options });
    child.once("error", (error) => reject(new Error(`Failed to start ${command}: ${error.message}`)));
    child.once("exit", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} failed with exit code ${code}${signal ? ` (${signal})` : ""}.`));
    });
  });
}

function runCaptured(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.once("error", (error) => reject(error));
    child.once("exit", (code, signal) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        const detail = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
        reject(new Error(detail || `${command} exited with code ${code}${signal ? ` (${signal})` : ""}`));
      }
    });
  });
}

async function isViteReady() {
  try {
    const response = await fetch(viteUrl, { signal: AbortSignal.timeout(1000) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForVite() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (await isViteReady()) return;
    if (viteProcess?.exitCode !== null && viteProcess?.exitCode !== undefined) {
      throw new Error("Vite stopped before becoming ready.");
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Timed out waiting for Vite on port 5173.");
}

async function getDeviceId() {
  try {
    const result = await runCaptured(adb, ["devices", "-l"]);
    const line = result.stdout
      .split(/\r?\n/)
      .map((value) => value.trim())
      .find((value) => /^\S+\s+device(?:\s|$)/.test(value));
    if (!line) return null;
    const serial = line.split(/\s+/)[0];
    const modelMatch = line.match(/model:(\S+)/);
    return modelMatch ? `${serial} (${modelMatch[1].replaceAll("_", " ")})` : serial;
  } catch {
    return null;
  }
}

printHeader();

try {
  if (!existsSync(adb)) throw new Error(`adb not found: ${adb}`);

  status("Checking", "Android tools and device...", "yellow");
  await runCaptured(adb, ["get-state", "device"]);
  const deviceId = await getDeviceId();
  console.log(useColors ? `${colors.green}✅ Android device ready${colors.reset}${deviceId ? `: ${deviceId}` : ""}` : `✅ Android device ready${deviceId ? `: ${deviceId}` : ""}`);

  console.log();
  status("Connecting", "Device to local frontend...");
  await runCaptured(adb, ["reverse", "tcp:5173", "tcp:5173"]);
  console.log(useColors ? `${colors.green}✅ Device can reach frontend${colors.reset}` : "✅ Device can reach frontend");

  status("Starting", "Frontend server...");
  if (!(await isViteReady())) {
    viteProcess = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1"], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    viteProcess.stdout.on("data", (chunk) => { viteLog += chunk.toString(); });
    viteProcess.stderr.on("data", (chunk) => { viteLog += chunk.toString(); });
    viteProcess.once("exit", (code) => {
      if (!viteExitHandled && code !== 0) {
        console.error(viteLog.trim() || "Vite stopped unexpectedly.");
      }
    });
    await waitForVite();
  }
  console.log(useColors ? `${colors.green}✅ Frontend ready${colors.reset}` : "✅ Frontend ready");

  const gradle = existsSync(cachedGradle) ? cachedGradle : path.join(root, "android", "gradlew");
  const gradleEnv = {
    ...process.env,
    ANDROID_HOME: androidHome,
  };
  if (existsSync(javaHome)) gradleEnv.JAVA_HOME = javaHome;

  console.log();
  status("Building", "Android debug APK...", "yellow");
  await runCaptured(gradle, ["-p", "android", "--no-daemon", "--console=plain", "assembleDebug"], {
    cwd: root,
    env: gradleEnv,
  });
  console.log(useColors ? `${colors.green}✅ Debug APK built${colors.reset}` : "✅ Debug APK built");
  const apkSize = (await stat(apkPath)).size / (1024 * 1024);
  status("Apk size", `${apkSize.toFixed(1)} MB`);

  status("Installing", `Debug APK on ${appName}...`, "yellow");
  await runCaptured(adb, ["install", "--streaming", "-r", apkPath]);
  console.log(useColors ? `${colors.green}✅ APK installed successfully${colors.reset}` : "✅ APK installed successfully");

  status("Launching", `${appName} live-debug app...`);
  await runQuiet(adb, ["shell", "monkey", "-p", "com.paltech.cloe", "1"]);
  console.log(useColors ? `${colors.green}✅ App launched${colors.reset}` : "✅ App launched");

  printReadySummary(deviceId);
} catch (error) {
  viteExitHandled = true;
  if (viteProcess && viteProcess.exitCode === null) viteProcess.kill("SIGTERM");
  console.error(useColors ? `${colors.red}Error:${colors.reset} ${error.message}` : `Error: ${error.message}`);
  process.exitCode = 1;
}

function stopLiveServer() {
  viteExitHandled = true;
  if (viteProcess && viteProcess.exitCode === null) viteProcess.kill("SIGTERM");
}

process.once("SIGINT", () => {
  stopLiveServer();
  process.exit(0);
});
process.once("SIGTERM", () => {
  stopLiveServer();
  process.exit(0);
});