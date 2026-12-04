
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const encodedKey = process.env.PERSONAL_DATA_ENCRYPTION_KEY;

  if (!encodedKey) {
    throw new Error(
      "PERSONAL_DATA_ENCRYPTION_KEY is not configured.",
    );
  }

  const key = Buffer.from(encodedKey, "base64");

  if (key.length !== 32) {
    throw new Error(
      "PERSONAL_DATA_ENCRYPTION_KEY must decode to exactly 32 bytes.",
    );
  }

  return key;
}

export function encryptPersonalData(value: string): Buffer {
  const key = getEncryptionKey();

  const iv = randomBytes(12);

  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Format:
  // IV (12 bytes) + Auth Tag (16 bytes) + Ciphertext

  return Buffer.concat([
    iv,
    authTag,
    encrypted,
  ]);
}

export function decryptPersonalData(
  encryptedData: Buffer,
): string {
  const key = getEncryptionKey();

  if (encryptedData.length < 29) {
    throw new Error("Invalid encrypted personal data.");
  }

  const iv = encryptedData.subarray(0, 12);

  const authTag = encryptedData.subarray(12, 28);

  const ciphertext = encryptedData.subarray(28);

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    iv,
  );

  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
