import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
} from "node:crypto";

export type PendingAdminSession = {
  accessToken: string;
  refreshToken: string;
};

export function generateOtp() {
  return randomInt(100000, 1000000).toString();
}

export function hashOtp(otp: string) {
  return createHash("sha256").update(otp).digest("hex");
}

function getEncryptionKey() {
  const key = process.env.PENDING_2FA_ENCRYPTION_KEY?.trim();
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
    throw new Error("PENDING_2FA_ENCRYPTION_KEY must be a 32-byte hex string.");
  }
  return Buffer.from(key, "hex");
}

export function encryptPendingSession(session: PendingAdminSession) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(session), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    ciphertext.toString("base64"),
    authTag.toString("base64"),
  ].join(".");
}

export function decryptPendingSession(ciphertext: string) {
  const parts = ciphertext.split(".");
  if (parts.length !== 3) throw new Error("Invalid pending session.");

  const iv = Buffer.from(parts[0], "base64");
  const encrypted = Buffer.from(parts[1], "base64");
  const authTag = Buffer.from(parts[2], "base64");
  const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf8");
  const parsed = JSON.parse(plaintext) as Partial<PendingAdminSession>;

  if (
    typeof parsed.accessToken !== "string" ||
    typeof parsed.refreshToken !== "string"
  ) {
    throw new Error("Invalid pending session.");
  }
  return parsed as PendingAdminSession;
}
