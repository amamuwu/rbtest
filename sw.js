// iPad などでホーム画面から開いたとき、ネットが無くても起動できるようにする。
// 入れたときに、画面に要るファイル（HTML・JS・CSS・WebAssembly・アイコン）を全部まとめてしまっておく。
// 全部そろわなければ入れ替えない（そろっている前の版をそのまま使う）。
// 画面の本体（HTML）はネットを先に見て、3 秒で返事がなければしまってある物を出す。それ以外はしまってある物を先に使う。
const BUILD = "7c8de56c0fe8";                 // 作るときに書き換わる（vite.config.js）
const FILES = ["./assets/core-BUhCcD2K.js","./assets/dist-js-BFlLM7fI.js","./assets/dist-js-Cl2Z1Yo3.js","./assets/event-Cs6lN1fb.js","./assets/index-2fxV2qMk.css","./assets/index-DEiErQU1.js","./assets/shrink-worker-BEELHptc.js","./assets/webp_enc-2l0OY9rs.js","./assets/webp_enc-BpZvKflB.wasm","./assets/webp_enc_simd-CFvKQ_80.wasm","./assets/webp_enc_simd-wLRrhhLU.js","./assets/webview-C1raKcl9.js","./assets/window-D189H8EB.js","./icons/favicon-32.png","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./icons/wifi-180.png","./icons/wifi-512.png","./index.html","./manifest.webmanifest"];                    // 作るときに書き換わる（できあがったファイルの一覧）
const CACHE = "refboard-" + BUILD;
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-180.png", "./icons/icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const list = [...new Set([...SHELL, ...FILES])];
    await c.addAll(list.map(u => new Request(u, { cache:"reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    // 一つ前の版だけ残す（開いたままの古い画面が、あとから読むファイルに困らないように）
    const mine = (await caches.keys()).filter(k => k.startsWith("refboard-"));
    const keep = new Set([CACHE, ...mine.filter(k => k !== CACHE).slice(-1)]);
    for (const k of mine) if (!keep.has(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function stored() {
  const c = await caches.open(CACHE);
  return (await c.match("./index.html")) || (await c.match("./")) || (await caches.match("./index.html")) || null;
}

// Wi-Fi 共有のボードのアプリ（/b/<ボード>/）: しまってある本体に、ファイルを一つ上から読ませる印を足して出す
const BOARD = /^\/b\/[A-Za-z0-9_-]{4,64}(\/|$)/;
async function storedFor(url) {
  const hit = await stored();
  if (!hit || !BOARD.test(url.pathname)) return hit;
  const html = await hit.text();
  const out = html.includes("<base ") ? html : html.replace("<head>", '<head>\n<base href="/">');
  return new Response(out, { headers:{ "Content-Type":"text/html; charset=utf-8" } });
}

async function page(req) {
  // 本体は版の合ったしまってある物を出す（ネットから来た HTML はしまわない。中の JS がまだ無いことがあるため）
  // PC のボードのアプリは、PC が無ければすぐしまってある物で開く（待つのは 1.5 秒まで）
  const url = new URL(req.url);
  const net = fetch(req);
  const late = new Promise(r => setTimeout(r, BOARD.test(url.pathname) ? 1500 : 3000, null));
  try {
    const first = await Promise.race([net, late]);
    if (first && first.ok) return first;
    const keep = await storedFor(url);
    if (keep) return keep;
    const res = first || await net;
    return res;
  } catch (err) {
    return (await storedFor(url)) || Response.error();
  }
}

// PC とのやりとり・ボードごとのアイコンや manifest・証明書は、しまわずにそのまま通す
const PASS = /^\/(api\/|rb-wifi\.mobileconfig$|b\/[^/]+\/(manifest\.webmanifest|icon\.png)$)/;

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;       // Dropbox などはそのまま通す
  if (PASS.test(url.pathname)) return;
  if (req.mode === "navigate") { e.respondWith(page(req)); return; }
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === "basic") (await caches.open(CACHE)).put(req, res.clone());
      return res;
    } catch (err) {
      return Response.error();
    }
  })());
});
