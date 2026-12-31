// Speed Delivery: aviso no celular da loja quando um motorista entrega (Web Push).
// Cloudflare Worker "speed-push". Não há segredo neste arquivo: a chave do aviso (VAPID)
// é criada pelo próprio servidor no primeiro uso e fica só no armazenamento dele (KV "PUSH").
// Só quem entrou no app (PIN) consegue inscrever um celular ou mandar um aviso.

const ORIGIN = "https://renatofga-maker.github.io";
const HOSTS = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

const enc = new TextEncoder();
export const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length } return o };

async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8));
}

// RFC 8291 (aes128gcm): só o celular inscrito consegue ler o aviso
export async function cifrar(sub, texto) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const eu = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eu.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eu.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(texto), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), as, ct);
}

export async function chaves(env) {
  let v = await env.PUSH.get("vapid", "json");
  if (v) return v;
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  v = { pub: b64u(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
  await env.PUSH.put("vapid", JSON.stringify(v));
  return v;
}

export async function assinatura(v, endpoint) {
  const j = o => b64u(enc.encode(JSON.stringify(o)));
  const corpo = j({ typ: "JWT", alg: "ES256" }) + "." + j({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: ORIGIN });
  const k = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(corpo));
  return `vapid t=${corpo}.${b64u(s)}, k=${v.pub}`;
}

async function entrou(req, env) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (!t) return false;
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + env.FB_KEY,
    { method: "POST", headers: { "content-type": "application/json", referer: ORIGIN + "/" }, body: JSON.stringify({ idToken: t }) });
  if (!r.ok) return false;
  const j = await r.json();
  return !!(j.users && j.users[0] && j.users[0].email === env.FB_EMAIL);
}

const id = async e => "s:" + b64u(await crypto.subtle.digest("SHA-256", enc.encode(e)));
const valido = e => { try { const u = new URL(e); return u.protocol === "https:" && HOSTS.some(h => h.test(u.hostname)) } catch (_) { return false } };

export default {
  async fetch(req, env) {
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS" };
    const diz = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "content-type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const rota = new URL(req.url).pathname;
    try {
      if (rota === "/key") return diz({ key: (await chaves(env)).pub });
      if (req.method !== "POST") return diz({ ok: false }, 404);
      if (!await entrou(req, env)) return diz({ ok: false, erro: "login" }, 401);
      const b = await req.json();
      if (rota === "/sub") {
        const s = b.sub;
        if (!s || !valido(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth) return diz({ ok: false }, 400);
        await env.PUSH.put(await id(s.endpoint), JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, lang: b.lang === "en" ? "en" : "pt" }));
        return diz({ ok: true });
      }
      if (rota === "/unsub") { await env.PUSH.delete(await id(String(b.endpoint || ""))); return diz({ ok: true }) }
      if (rota === "/notify") {
        const texto = m => JSON.stringify({ title: String(m.title || "").slice(0, 80), body: String(m.body || "").slice(0, 200), tag: String(b.tag || "").slice(0, 80) });
        const v = await chaves(env), lista = (await env.PUSH.list({ prefix: "s:" })).keys.slice(0, 20);
        let enviados = 0;
        for (const k of lista) {
          const s = await env.PUSH.get(k.name, "json");
          if (!s || !valido(s.endpoint)) continue;
          const r = await fetch(s.endpoint, { method: "POST", headers: { authorization: await assinatura(v, s.endpoint), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "7200", urgency: "high" }, body: await cifrar(s, texto(s.lang === "en" && b.en ? b.en : b)) });
          if (r.ok) enviados++;
          else if (r.status === 404 || r.status === 410) await env.PUSH.delete(k.name); // celular que desinstalou o app
        }
        return diz({ ok: true, enviados });
      }
      return diz({ ok: false }, 404);
    } catch (e) {
      return diz({ ok: false, erro: "falha" }, 500);
    }
  }
};
