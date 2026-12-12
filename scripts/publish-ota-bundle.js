import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const configuration = { ...loadEnv("production", root, ""), ...process.env };
const bucketName = "cloe-ota";
const buildDirectory = path.join(root, "dist");
const privateKeyPath = path.join(root, "android/ota-signing-private.pem");
const publicKeyPath = path.join(root, "android/ota-signing-public.pem");

function requireValue(name, value) {
  if (!value) throw new Error(`Missing ${name}. Set it in the environment or .env.local.`);
  return value;
}

function verifyServiceRoleKey(serviceRoleKey, supabaseUrl) {
  let claims;
  try {
    claims = JSON.parse(Buffer.from(serviceRoleKey.split(".")[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not a valid JWT.");
  }
  if (claims.role !== "service_role") throw new Error("SUPABASE_SERVICE_ROLE_KEY must be a service_role key.");
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  if (claims.ref && claims.ref !== projectRef) throw new Error("SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project.");
}

async function requestStorage(url, serviceRoleKey, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      ...options.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Supabase Storage returned HTTP ${response.status}: ${body || response.statusText}`);
  }
  return response;
}

async function ensureBucket(supabaseUrl, serviceRoleKey) {
  const bucketUrl = `${supabaseUrl}/storage/v1/bucket/${bucketName}`;
  const current = await fetch(bucketUrl, {
    headers: { Authorization: `Bearer ${serviceRoleKey}`, apikey: serviceRoleKey },
  });
  if (current.ok) return;
  if (current.status !== 404) {
    throw new Error(`Could not check the ${bucketName} bucket (HTTP ${current.status}).`);
  }
  await requestStorage(`${supabaseUrl}/storage/v1/bucket`, serviceRoleKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucketName, name: bucketName, public: true }),
  });
}

function createBundle() {
  if (!existsSync(path.join(buildDirectory, "index.html"))) {
    throw new Error("Production build not found. Run npm run build before publishing OTA.");
  }
  if (!existsSync(privateKeyPath)) {
    throw new Error("OTA signing key is missing. Run npm run ota:keys before release.");
  }
  if (!existsSync(publicKeyPath)) throw new Error("OTA public signing key is missing. Run npm run ota:keys before release.");

  const temporaryDirectory = mkdtempSync(path.join(tmpdir(), "cloe-ota-"));
  try {
    const stageDirectory = path.join(temporaryDirectory, "www");
    const archivePath = path.join(temporaryDirectory, "bundle.zip");
    cpSync(buildDirectory, stageDirectory, { recursive: true });
    for (const directory of ["fonts", "Logo"]) {
      const source = path.join(root, directory);
      if (existsSync(source)) cpSync(source, path.join(stageDirectory, directory), { recursive: true });
    }
    execFileSync("zip", ["-qr", archivePath, "."], { cwd: stageDirectory });
    return { archivePath, temporaryDirectory };
  } catch (error) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  const supabaseUrl = requireValue("VITE_SUPABASE_URL", configuration.VITE_SUPABASE_URL).replace(/\/$/, "");
  const serviceRoleKey = requireValue("SUPABASE_SERVICE_ROLE_KEY", configuration.SUPABASE_SERVICE_ROLE_KEY);
  if (new URL(supabaseUrl).protocol !== "https:") throw new Error("VITE_SUPABASE_URL must use HTTPS.");
  verifyServiceRoleKey(serviceRoleKey, supabaseUrl);
  const key = createPrivateKey(readFileSync(privateKeyPath));
  if (key.asymmetricKeyType !== "rsa") throw new Error("OTA signing key must be an RSA private key.");
  const expectedPublicKey = createPublicKey(readFileSync(publicKeyPath)).export({ type: "spki", format: "pem" }).toString().trim();
  const derivedPublicKey = createPublicKey(key).export({ type: "spki", format: "pem" }).toString().trim();
  if (derivedPublicKey !== expectedPublicKey) throw new Error("OTA signing key pair does not match.");

  const { archivePath, temporaryDirectory } = createBundle();
  try {
    const bundle = readFileSync(archivePath);
    const version = Date.now().toString();
    const payload = Buffer.from(JSON.stringify({
      schemaVersion: 1,
      version,
      checksum: createHash("sha256").update(bundle).digest("hex"),
      createdAt: new Date().toISOString(),
    }));
    const envelope = {
      payload: payload.toString("base64"),
      signature: sign("sha256", payload, key).toString("base64"),
    };

    await ensureBucket(supabaseUrl, serviceRoleKey);
    const bundlePath = `bundles/${version}.zip`;
    await requestStorage(`${supabaseUrl}/storage/v1/object/${bucketName}/${bundlePath}`, serviceRoleKey, {
      method: "POST",
      headers: { "Content-Type": "application/zip", "x-upsert": "false" },
      body: bundle,
    });
    await requestStorage(`${supabaseUrl}/storage/v1/object/${bucketName}/latest.json`, serviceRoleKey, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-upsert": "true", "Cache-Control": "no-cache" },
      body: JSON.stringify(envelope),
    });

    console.log(`OTA bundle published successfully (${(bundle.length / 1024 / 1024).toFixed(2)} MB, version ${version}).`);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`OTA publish failed: ${error.message}`);
  process.exitCode = 1;
});