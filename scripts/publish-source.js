import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repository = process.env.CLOE_SOURCE_REPOSITORY || "PaltechCloe/CloeFullstack";
const remoteUrl = `https://github.com/${repository}.git`;
const useHostGit = existsSync("/run/host") && existsSync("/usr/bin/flatpak-spawn");
const useColors = process.env.NO_COLOR === undefined;
const colors = {
  green: "\u001b[32m",
  gray: "\u001b[37m",
  yellow: "\u001b[33m",
  reset: "\u001b[0m",
};
const sensitivePath = /(^|\/)(?:\.env(?!\.example$)(?:$|\.)|ota-signing-private\.pem|(?:cloe-)?release-signing\.properties|(?:cloe-)?release-key\.jks)$/i;

function print(message, color = "gray", indent = 2) {
  const text = `${" ".repeat(indent)}${message}`;
  console.log(useColors ? `${colors[color]}${text}${colors.reset}` : text);
}

function git(args) {
  const executable = useHostGit ? "/usr/bin/flatpak-spawn" : "git";
  const commandArgs = useHostGit ? ["--host", "git", ...args] : args;
  const result = spawnSync(executable, commandArgs, {
    cwd: root,
    encoding: "utf8",
    stdio: "pipe",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || `git ${args.join(" ")} failed`).trim());
  }
  return (result.stdout || "").trim();
}

function verifySafePaths(paths) {
  const unsafePaths = paths.split("\n").filter((filePath) => sensitivePath.test(filePath));
  if (unsafePaths.length) {
    throw new Error(`Sensitive files are staged for publishing: ${unsafePaths.join(", ")}`);
  }
}

try {
  if (!/^[^/\s]+\/[^/\s]+$/.test(repository)) {
    throw new Error("CLOE_SOURCE_REPOSITORY must be a GitHub owner/repository.");
  }

  const rootFromGit = git(["rev-parse", "--show-toplevel"]);
  if (path.resolve(rootFromGit) !== root) {
    throw new Error("The Cloe workspace is not the Git repository root.");
  }

  print("Connecting to GitHub...", "gray");
  let remoteUrlFromGit;
  try {
    remoteUrlFromGit = git(["remote", "get-url", "origin"]);
  } catch {
    git(["remote", "add", "origin", remoteUrl]);
    remoteUrlFromGit = remoteUrl;
  }
  if (remoteUrlFromGit.replace(/\.git$/, "") !== remoteUrl.replace(/\.git$/, "")) {
    throw new Error(`Git origin is ${remoteUrlFromGit}, expected ${remoteUrl}.`);
  }

  git(["ls-remote", "origin", "refs/heads/main"]);
  print(`✅ Connected to ${repository} (main).`, "green");
  git(["add", "-A"]);
  const stagedPaths = git(["diff", "--cached", "--name-only"]);
  if (!stagedPaths) {
    print("↪️ No file changes found.");
  } else {
    print("Source file changes found.");
  }
  verifySafePaths(stagedPaths);
  print("✅ Sensitive-file check passed.", "green");

  if (!stagedPaths) {
    print("✅ Nothing to commit or push.", "green");
  } else {
    git(["commit", "-m", "Publish Cloe source changes"]);
    git(["push", "--set-upstream", "origin", "main"]);
    print("✅ Source changes committed and pushed.", "green");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}