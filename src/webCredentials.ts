import { createStore, del, delMany, get, keys, update } from "idb-keyval";
import { isCommunityToken } from "../sdk/network";
import type { CredentialScope, SealedCredential } from "../sdk/v3/services";
export type { CredentialScope, SealedCredential } from "../sdk/v3/services";

const store = createStore("matchstamp-community", "credentials");
const encode = new TextEncoder();

function id({ profileId, site }: CredentialScope) {
  return [profileId, site];
}

function binding(scope: CredentialScope) {
  return encode.encode(
    JSON.stringify(["Matchstamp", "community", 1, ...id(scope)]),
  );
}

async function derive(passphrase: string, salt: SealedCredential["salt"]) {
  const raw = encode.encode(passphrase);
  try {
    const material = await crypto.subtle.importKey(
      "raw",
      raw,
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    raw.fill(0);
  }
}

export async function sealCredential(
  scope: CredentialScope,
  token: string,
  passphrase: string,
): Promise<SealedCredential> {
  if (!isCommunityToken(token)) throw Error("请检查凭证格式。");
  if (
    passphrase.trim().length < 8 ||
    passphrase.length > 256 ||
    passphrase === token
  )
    throw Error("请设置独立的 8 至 256 位口令。");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(passphrase, salt);
  const bytes = encode.encode(token);
  try {
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: binding(scope) },
      key,
      bytes,
    );
    return { version: 1, salt, iv, ciphertext };
  } finally {
    bytes.fill(0);
  }
}

export async function openCredential(
  scope: CredentialScope,
  sealed: SealedCredential,
  passphrase: string,
) {
  if (
    sealed?.version !== 1 ||
    !(sealed.salt instanceof Uint8Array) ||
    sealed.salt.length !== 16 ||
    !(sealed.iv instanceof Uint8Array) ||
    sealed.iv.length !== 12 ||
    !(sealed.ciphertext instanceof ArrayBuffer) ||
    sealed.ciphertext.byteLength < 17 ||
    sealed.ciphertext.byteLength > 2064 ||
    passphrase.length > 256
  )
    throw Error("保存的凭证格式有误。");
  const key = await derive(passphrase, sealed.salt);
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.iv, additionalData: binding(scope) },
    key,
    sealed.ciphertext,
  );
  try {
    const token = new TextDecoder().decode(clear);
    if (!isCommunityToken(token)) throw Error("凭证无效。");
    return token;
  } finally {
    new Uint8Array(clear).fill(0);
  }
}

export async function savedCredential(scope: CredentialScope) {
  return get<SealedCredential>(id(scope), store);
}

export async function saveCredential(
  scope: CredentialScope,
  sealed: SealedCredential,
  signal: AbortSignal,
) {
  await update<SealedCredential>(
    id(scope),
    (previous) => {
      signal.throwIfAborted();
      if (previous !== undefined) throw Error("此档案已保存凭证。");
      return sealed;
    },
    store,
  );
}

export function forgetCredential(scope: CredentialScope) {
  return del(id(scope), store);
}

export async function forgetProfileCredentials(profileId: string) {
  const owned = (await keys(store)).filter(
    (key) => Array.isArray(key) && key.length === 2 && key[0] === profileId,
  );
  if (owned.length) await delMany(owned, store);
}
