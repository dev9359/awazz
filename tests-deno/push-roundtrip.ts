// Proves that the push library used by the server produces messages a phone can read.
// It plays the part of the phone: makes a subscription key pair, runs a tiny local "push service",
// lets the library send to it, then decrypts the body the way a browser does (RFC 8291) and
// checks the VAPID signature (RFC 8292). It cannot test delivery through Google's or Apple's real
// push services, which are not reachable from the build machine.
//
// Run: deno run --allow-net --allow-env --allow-read tests-deno/push-roundtrip.ts [vapid-keys.json]
// With a file argument it uses keys made by tools/vapid-keys.html (the page the family opens to make their keys).
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8));
}

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); if (!ok) failed++; };

// 1. the server's VAPID keys, in the same JSON form the Supabase secret VAPID_KEYS holds
const file = Deno.args[0];
const exported = file
  ? JSON.parse(await Deno.readTextFile(file))
  : await webpush.exportVapidKeys(await webpush.generateVapidKeys({ extractable: true }));
const vapidKeys = await webpush.importVapidKeys(exported, { extractable: false });
const applicationServerKey = await webpush.exportApplicationServerKey(vapidKeys);
console.log(`(using ${file ? 'keys from ' + file : 'freshly generated keys'}; public key ${applicationServerKey.slice(0, 12)}…)`);

// 2. the phone's subscription key pair and auth secret
const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));

// 3. a local stand-in for Google/Apple/Mozilla's push service
let captured: { headers: Headers; body: Uint8Array } | null = null;
const svc = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  captured = { headers: req.headers, body: new Uint8Array(await req.arrayBuffer()) };
  return new Response(null, { status: 201 });
});
const endpoint = `http://localhost:${svc.addr.port}/push/abc`;

const appServer = await webpush.ApplicationServer.new({ contactInformation: 'mailto:family@example.com', vapidKeys });
const payload = { title: 'HELP: Ravi needs you', body: 'Open Awaaz and tap “I’m coming”. नमस्ते', kind: 'help', alertId: 'a1' };
const subscriber = appServer.subscribe({ endpoint, keys: { p256dh: b64u(uaPublic), auth: b64u(authSecret) } });
await subscriber.pushTextMessage(JSON.stringify(payload), { urgency: webpush.Urgency.High, ttl: 3600 });
await svc.shutdown();

if (!captured) { check('library sent a request', false); Deno.exit(1); }
const { headers, body } = captured as { headers: Headers; body: Uint8Array };
check('content encoding is aes128gcm (the only one Apple accepts)', headers.get('content-encoding') === 'aes128gcm', String(headers.get('content-encoding')));
check('urgency is high', headers.get('urgency') === 'high', String(headers.get('urgency')));
check('ttl is set', headers.get('ttl') === '3600', String(headers.get('ttl')));

// 4. decrypt like a browser (RFC 8291 section 3.4)
const salt = body.slice(0, 16);
const idlen = body[20];
const asPublic = body.slice(21, 21 + idlen);
const cipher = body.slice(21 + idlen);
const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
const prk = await hkdf(authSecret, shared, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
const cek = await hkdf(salt, prk, enc.encode('Content-Encoding: aes128gcm\0'), 16);
const nonce = await hkdf(salt, prk, enc.encode('Content-Encoding: nonce\0'), 12);
const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, cipher));
let end = plain.length - 1;
while (end >= 0 && plain[end] === 0) end--;
check('padding delimiter present', plain[end] === 2);
const text = new TextDecoder().decode(plain.slice(0, end));
check('the phone can decrypt the message and read the alert (including Hindi)', text === JSON.stringify(payload), text);

// 5. VAPID signature (RFC 8292)
const auth = headers.get('authorization') ?? '';
const m = /^vapid t=([^,]+), k=(.+)$/.exec(auth);
check('authorization header is in VAPID form', !!m, auth.slice(0, 24));
if (m) {
  const [h, p, s] = m[1].split('.');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(p)));
  check('VAPID public key in the header matches the key shown to phones', m[2] === applicationServerKey);
  check('token is for the push service origin', claims.aud === new URL(endpoint).origin, claims.aud);
  check('token has the contact address and a future expiry', claims.sub === 'mailto:family@example.com' && claims.exp > Date.now() / 1000);
  const pub = await crypto.subtle.importKey('raw', unb64u(applicationServerKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  check('token signature verifies with the public key', await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64u(s), enc.encode(`${h}.${p}`)));
}

// 6. a phone that has uninstalled the app: the push service answers 410 and the server must see that status
const gone = Deno.serve({ port: 0, onListen() {} }, () => new Response('gone', { status: 410 }));
const goneSub = appServer.subscribe({ endpoint: `http://localhost:${gone.addr.port}/push/dead`, keys: { p256dh: b64u(uaPublic), auth: b64u(authSecret) } });
let status = 0;
try {
  await goneSub.pushTextMessage('x', { urgency: webpush.Urgency.Normal, ttl: 60 });
} catch (e) {
  if (e instanceof webpush.PushMessageError) status = e.response.status;
}
await gone.shutdown();
check('a 410 from the push service surfaces as PushMessageError with status 410', status === 410, String(status));

Deno.exit(failed ? 1 : 0);
