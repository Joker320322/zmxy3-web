// 造梦西游3 离线版 Service Worker
// 职责：
//  1) 预缓存全部游戏资源（Ruffle 内核 + SWF 模块 + 图标）→ 断网也能玩
//  2) 模拟 save.api.4399.com 云存档接口 → 存档实际写入本机 IndexedDB（不会被 4399 看到，也不会丢）
//  3) 拦截 4399 平台控件/统计资源的 CDN 请求 → 用本地 ctrl/ 目录回应

const VER = 'zmxy3-v1';
const CORE = ["index.html","manifest.webmanifest","ruffle/ruffle.js","ruffle/ruffle_web_bg.QDRSAAAZ.wasm","ruffle/ruffle_web-wasm_mvp_bg.UMWKJ7EM.wasm","zmxy3.swf","ctrl/ctrl_mo_v5.swf","ctrl/A4399dv_base.swf","ctrl/zwsf2-3.gif","ctrl/flash_ctrl_version.xml","SelectRolev1060.swf","Cartoon.swf","stageInfov1620.swf","stageCommonv1270.swf","Role1v690.swf","ROLE1_0.swf","ROLE1_EQUIP_0.swf","Monster148.swf","Monster217.swf","49.swf","petsUniversalv690.swf","icons/icon-180.png","icons/icon-192.png"];
const CTRL = {
  'ctrl_mo_v5.swf': 'ctrl/ctrl_mo_v5.swf',
  'ctrl_mo_v4.swf': 'ctrl/ctrl_mo_v5.swf',
  'A4399dv_base.swf': 'ctrl/A4399dv_base.swf',
  'zwsf2-3.gif': 'ctrl/zwsf2-3.gif',
};

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

let REST = null;
async function precacheAll(report) {
  const cache = await caches.open(VER);
  if (!REST) { try { REST = await (await fetch('precache.json')).json(); } catch (e) { REST = []; } }
  const all = CORE.concat(REST);
  let done = 0;
  for (const url of all) {
    try {
      if (!(await cache.match(url))) await cache.add(url);
    } catch (err) {}
    done++;
    if (report) report(done, all.length);
  }
  return done;
}

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'precache') {
    const port = e.ports && e.ports[0];
    precacheAll((d, t) => { if (port) port.postMessage({ type: 'progress', done: d, total: t }); })
      .then(d => { if (port) port.postMessage({ type: 'done', done: d }); });
  }
});

/* ---------- 迷你 IndexedDB KV（存档） ---------- */
const DB = 'zmxy3_offline', ST = 'kv';
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet(k) {
  const d = await db();
  return new Promise((res, rej) => {
    const q = d.transaction(ST).objectStore(ST).get(k);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
async function kvSet(k, v) {
  const d = await db();
  return new Promise((res, rej) => {
    const q = d.transaction(ST, 'readwrite').objectStore(ST).put(v, k);
    q.onsuccess = () => res();
    q.onerror = () => rej(q.error);
  });
}

/* ---------- 4399 存档 API 模拟 ---------- */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store'
};
function txt(s) { return new Response(String(s), { status: 200, headers: CORS }); }
function pad(n) { return n < 10 ? '0' + n : '' + n; }
function fmtNow() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
         pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}
async function handleSaveApi(u, req) {
  let p = {};
  u.searchParams.forEach((v, k) => { p[k] = v; });
  if (req.method === 'POST') {
    try {
      const body = await req.text();
      new URLSearchParams(body).forEach((v, k) => { p[k] = v; });
    } catch (e) {}
  }
  const ac = p.ac || '';
  const path = u.pathname;
  const uid = p.uid || '0', gid = p.gameid || '0';
  const key = 'slots:' + uid + ':' + gid;

  if (path.indexOf('/auth/openapi.php') >= 0) {
    return txt('ok|1000|' + uid + '|user' + uid + '|offline');
  }
  if (ac === 'get_token') return txt('tk' + Date.now());
  if (ac === 'get_session') return txt('ss' + Date.now());
  if (ac === 'check_session') return txt('1');
  if (ac === 'get_time') return txt(JSON.stringify({ time: String(Math.floor(Date.now() / 1000)) }));

  if (ac === 'get') {
    const slots = (await kvGet(key)) || {};
    const s = slots[String(parseInt(p.index || '0', 10))];
    if (!s) return txt('0');
    return txt(JSON.stringify({ status: '0', index: String(s.index), title: s.title, datetime: s.datetime, data: s.data }));
  }
  if (ac === 'save') {
    const slots = (await kvGet(key)) || {};
    const idx = String(parseInt(p.index || '0', 10));
    slots[idx] = { index: idx, title: p.title || '', data: p.data || '', datetime: fmtNow() };
    await kvSet(key, slots);
    return txt('1');
  }
  if (ac === 'get_list') {
    const slots = (await kvGet(key)) || {};
    const arr = Object.values(slots).map(s => ({ index: String(s.index), title: s.title, datetime: s.datetime, status: '0' }));
    return txt(arr.length ? JSON.stringify(arr) : '0');
  }
  if (ac === 'save_list' || ac === 'set') return txt('1');
  return txt('0');
}

/* ---------- 请求拦截 ---------- */
self.addEventListener('fetch', e => {
  const req = e.request;
  const u = new URL(req.url);

  // 1) 4399 存档/登录接口 → 本地模拟
  if (u.hostname === 'save.api.4399.com' || u.hostname === 'my.4399.com' || u.hostname === 'club.4399.com') {
    if (req.method === 'OPTIONS') { e.respondWith(new Response(null, { status: 204, headers: CORS })); return; }
    e.respondWith(handleSaveApi(u, req).catch(err => txt('0')));
    return;
  }
  // 2) 4399 平台控件/统计 CDN → 本地文件
  let local = null;
  if (u.hostname === 'cdn.comment.4399pk.com') {
    const name = u.pathname.split('/').pop();
    if (CTRL[name]) local = CTRL[name];
  } else if (u.hostname === 'stat.api.4399.com' && u.pathname.endsWith('.xml')) {
    local = 'ctrl/flash_ctrl_version.xml';
  }
  if (local) {
    e.respondWith(fetch(local).then(r => new Response(r.body, { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' } })).catch(() => new Response('', { status: 404 })));
    return;
  }
  // 3) 同源静态资源：缓存优先（离线可玩），未命中则走网络并顺手写入缓存
  if (req.method === 'GET' && u.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(VER);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && res.ok) { try { cache.put(req, res.clone()); } catch (err) {} }
        return res;
      } catch (err) {
        return new Response('offline', { status: 503 });
      }
    })());
  }
});
