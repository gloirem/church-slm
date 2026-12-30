// A notification sealed for one phone (RFC 8291) and signed by this server (RFC 8292).
// Google and Apple carry it without being able to read it.
const utf8 = (text: string) => new TextEncoder().encode(text);
export const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
export const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (sign) => sign.charCodeAt(0));
const join = (...parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const raw = (bytes: Uint8Array) => bytes as unknown as ArrayBuffer;

async function derive(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey("raw", raw(secret), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: raw(salt), info: raw(info) }, key, length * 8));
}

/** `fixed` only serves the check against the standard's own example. */
export async function seal(message: string, p256dh: string, auth: string, fixed?: { pair: CryptoKeyPair; salt: Uint8Array }): Promise<Uint8Array> {
  const phone = fromBase64Url(p256dh);
  const pair = fixed?.pair ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const theirs = await crypto.subtle.importKey("raw", raw(phone), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, pair.privateKey, 256));
  const secret = await derive(fromBase64Url(auth), shared, join(utf8("WebPush: info\0"), phone, mine), 32);
  const key = await crypto.subtle.importKey("raw", raw(await derive(salt, secret, utf8("Content-Encoding: aes128gcm\0"), 16)), "AES-GCM", false, ["encrypt"]);
  const nonce = await derive(salt, secret, utf8("Content-Encoding: nonce\0"), 12);
  const text = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: raw(nonce) }, key, raw(join(utf8(message), new Uint8Array([2])))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, text);
}

/** The server's own pair of keys, made once. */
export async function newKeys(): Promise<{ public_key: string; private_key: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return { public_key: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), private_key: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)) };
}

/** Proof of who sends, for the service that carries the notification. */
export async function authorization(endpoint: string, publicKey: string, privateKey: string, subject: string, now = Date.now()): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (value: unknown) => toBase64Url(utf8(JSON.stringify(value)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, raw(utf8(head))));
  return `vapid t=${head}.${toBase64Url(signature)}, k=${publicKey}`;
}
