import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
} from "node:crypto";
import { z } from "zod";
import { apiKey, apiKind } from "../src/ai/settings";
import {
  fileType,
  settingsFile,
  sharedSettings,
  type SettingsFile,
} from "../src/ai/transfer";
import { ModelError } from "./model";

const privateData = z
  .strictObject({
    settings: sharedSettings,
    keys: z.partialRecord(apiKind, apiKey),
  })
  .refine(({ settings, keys }) => {
    const metadata = JSON.stringify(settings);
    return apiKind.options.every((kind) => {
      const key = keys[kind];
      return !key || (settings[kind] && !metadata.includes(key));
    });
  });
export type FileContents = z.infer<typeof privateData>;
const format = { format: fileType, version: 1 } as const;
const context = Buffer.from(JSON.stringify(format));

function fileKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}

export async function sealSettings(contents: FileContents, password: string) {
  if (!privateData.safeParse(contents).success)
    throw new ModelError("接口信息包含密钥，请检查模型设置。", 400);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await fileKey(password, salt);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(context);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(contents), "utf8"),
      cipher.final(),
    ]);
    return settingsFile.parse({
      ...format,
      encrypted: true,
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    });
  } finally {
    key.fill(0);
  }
}

export async function openSettings(
  file: SettingsFile,
  password?: string,
): Promise<FileContents> {
  if (!file.encrypted) return { settings: file.settings, keys: {} };
  if (!password) throw new ModelError("请输入导出时设置的口令。", 400);
  const salt = Buffer.from(file.salt, "base64");
  const iv = Buffer.from(file.iv, "base64");
  const tag = Buffer.from(file.tag, "base64");
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16)
    throw new ModelError("配置文件格式无效。", 400);
  const key = await fileKey(password, salt);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: 16,
    });
    decipher.setAAD(context);
    decipher.setAuthTag(tag);
    const bytes = Buffer.concat([
      decipher.update(file.ciphertext, "base64"),
      decipher.final(),
    ]);
    try {
      return privateData.parse(JSON.parse(bytes.toString("utf8")));
    } finally {
      bytes.fill(0);
    }
  } catch {
    throw new ModelError("口令不正确或配置文件已损坏，未导入。", 400);
  } finally {
    key.fill(0);
  }
}
