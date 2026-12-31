// Teste do servidor de avisos, sem rede: node servidor/push/testar.mjs
import assert from "node:assert/strict";
import w, { cifrar, assinatura, chaves, b64u, unb64u } from "./push.js";

const enc = new TextEncoder(), dec = new TextDecoder();
const cat = (...a) => new Uint8Array(Buffer.concat(a.map(x => Buffer.from(x))));
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info },
  await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));

// um "celular" de mentira
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
const sub = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: b64u(uaPub), auth: b64u(auth) } };

async function abrir(corpo) {
  const salt = corpo.slice(0, 16), n = corpo[20], as = corpo.slice(21, 21 + n), ct = corpo.slice(21 + n);
  const asKey = await crypto.subtle.importKey("raw", as, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode("WebPush: info\0"), uaPub, as), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
  const p = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12) }, key, ct));
  assert.equal(p.at(-1), 2);
  return dec.decode(p.slice(0, -1));
}
assert.equal(await abrir(await cifrar(sub, "olá ✓")), "olá ✓");

const kv = new Map(), env = { FB_KEY: "k", FB_EMAIL: "loja@exemplo.test", PUSH: {
  get: async (k, t) => kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null,
  put: async (k, v) => void kv.set(k, v), delete: async k => void kv.delete(k),
  list: async ({ prefix }) => ({ keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) } };

const v = await chaves(env);
const [t] = (await assinatura(v, sub.endpoint)).replace("vapid t=", "").split(", ");
const [h, c, s] = t.split(".");
const pub = await crypto.subtle.importKey("raw", unb64u(v.pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, unb64u(s), enc.encode(h + "." + c)));
assert.equal(JSON.parse(dec.decode(unb64u(c))).aud, "https://web.push.apple.com");

const saidas = []; let codigo = 201;
globalThis.fetch = async (u, o) => String(u).includes("identitytoolkit")
  ? new Response(JSON.stringify({ users: [{ email: JSON.parse(o.body).idToken === "bom" ? env.FB_EMAIL : "outro@x.test" }] }))
  : (saidas.push({ u, o }), new Response(null, { status: codigo }));
const pede = (rota, corpo, tk = "bom") => w.fetch(new Request("https://s.test" + rota, { method: "POST", headers: { authorization: "Bearer " + tk }, body: JSON.stringify(corpo) }), env);

assert.equal((await pede("/sub", { sub }, "ruim")).status, 401);
assert.equal((await pede("/notify", { title: "x" }, "ruim")).status, 401);
assert.equal((await pede("/sub", { sub: { ...sub, endpoint: "https://mal.example/x" } })).status, 400);
assert.equal((await pede("/sub", { sub })).status, 200);
assert.equal((await (await pede("/notify", { title: "Motorista 1 entregou", body: "Rua Teste, 1", tag: "d1" })).json()).enviados, 1);
assert.deepEqual(JSON.parse(await abrir(saidas[0].o.body)), { title: "Motorista 1 entregou", body: "Rua Teste, 1", tag: "d1" });
await pede("/sub", { sub, lang: "en" }); await pede("/notify", { title: "pt", en: { title: "Driver 1 delivered" }, tag: "d2" });
assert.equal(JSON.parse(await abrir(saidas[1].o.body)).title, "Driver 1 delivered");
codigo = 410; await pede("/notify", { title: "x" });
assert.equal([...kv.keys()].filter(k => k.startsWith("s:")).length, 0);
console.log("servidor de avisos: ok");
