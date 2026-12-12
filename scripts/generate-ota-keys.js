import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const keyDirectory = path.join(root, "android");
const privateKeyPath = path.join(keyDirectory, "ota-signing-private.pem");
const publicKeyPath = path.join(keyDirectory, "ota-signing-public.pem");

if (existsSync(privateKeyPath) || existsSync(publicKeyPath)) {
  console.error("OTA signing keys already exist. Refusing to overwrite them.");
  process.exit(1);
}

mkdirSync(keyDirectory, { recursive: true });
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

let createdPrivateKey = false;
let createdPublicKey = false;
try {
  writeFileSync(privateKeyPath, privateKey, { mode: 0o600, flag: "wx" });
  createdPrivateKey = true;
  writeFileSync(publicKeyPath, publicKey, { mode: 0o644, flag: "wx" });
  createdPublicKey = true;
} catch (error) {
  if (createdPrivateKey) unlinkSync(privateKeyPath);
  if (createdPublicKey) unlinkSync(publicKeyPath);
  throw error;
}

console.log(`Created OTA signing keys in ${keyDirectory}. Back up the private key securely.`);