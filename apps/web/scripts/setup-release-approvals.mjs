import { pbkdf2Sync, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const password = process.argv[2];
if (!password || Buffer.byteLength(password) < 16 || Buffer.byteLength(password) > 1024) {
  console.error("Pass a local review password of 16–1024 bytes.");
  process.exit(1);
}
const salt = randomBytes(16);
const digest = pbkdf2Sync(password, salt, 100_000, 32, "sha256");
const vars = [
  `RELEASE_APPROVAL_PASSWORD_HASH=pbkdf2-sha256-v1$${salt.toString("hex")}$${digest.toString("hex")}`,
  `RELEASE_APPROVAL_SESSION_KEY=${randomBytes(32).toString("hex")}`,
  "",
].join("\n");

if (process.argv[3] === "--secrets-only") {
  process.stdout.write(vars);
} else {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const result = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "migrations", "apply", "RELEASE_APPROVALS_DB", "--local", "--env", "development"],
    { cwd, stdio: "inherit" }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
  const path = new URL("../.dev.vars.development", import.meta.url);
  writeFileSync(path, vars, { mode: 0o600 });
  chmodSync(path, 0o600);
}
