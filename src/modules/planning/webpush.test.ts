import { expect, test } from "vitest";
import { authorization, fromBase64Url, newKeys, seal, toBase64Url } from "../../../supabase/functions/call-reminders/webpush";

test("a notification is sealed exactly as in the standard's own example (RFC 8291)", async () => {
  const mine = fromBase64Url("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const curve = { kty: "EC", crv: "P-256", x: toBase64Url(mine.slice(1, 33)), y: toBase64Url(mine.slice(33)) };
  const pair = {
    publicKey: await crypto.subtle.importKey("jwk", curve, { name: "ECDH", namedCurve: "P-256" }, true, []),
    privateKey: await crypto.subtle.importKey("jwk", { ...curve, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]),
  };
  const sealed = await seal("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { pair, salt: fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw") });
  expect(toBase64Url(sealed)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("the sender signs for the service that carries it", async () => {
  const keys = await newKeys();
  const header = await authorization("https://fcm.googleapis.com/fcm/send/abc", keys.public_key, keys.private_key, "mailto:a@example.test", 0);
  const [head, body, signature] = header.match(/t=([^,]+)/)![1].split(".");
  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(body)))).toEqual({ aud: "https://fcm.googleapis.com", exp: 43200, sub: "mailto:a@example.test" });
  const key = await crypto.subtle.importKey("raw", fromBase64Url(keys.public_key), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromBase64Url(signature), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
});
