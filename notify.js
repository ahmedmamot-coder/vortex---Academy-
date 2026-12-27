/* Notifications: report submissions, level-up requests and decisions. Created by the database; shown with a bell, and sent to the phone when the app is closed (sw.js + the acad-push function). Uses window.VX. */
(() => {
const X = () => window.VX;
const N = { items: [], seen: null, lastId: 0, first: true, busy: false };
const st = document.createElement("style");
st.textContent = `#bellBtn{position:relative;border:0;background:rgba(255,255,255,.08);color:#fff;width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex:none}
#bellBtn svg{width:21px;height:21px}#bellBtn b{position:absolute;top:-4px;right:-4px;min-width:19px;height:19px;padding:0 5px;border-radius:10px;background:#E5484D;color:#fff;font-size:11px;line-height:19px;font-weight:700;box-shadow:0 0 0 2px var(--navy)}
.nt{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;border:0;background:var(--surface);border-radius:14px;padding:12px;box-shadow:var(--shadow);margin-bottom:8px;position:relative}
.nt.un{box-shadow:inset 3px 0 0 var(--sky),var(--shadow)}.nt i{flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center;font-style:normal;font-size:17px}
.nt b{display:block;font-size:14px}.nt span{display:block;font-size:12.5px;color:var(--muted);margin-top:2px}.nt em{font-style:normal;font-size:11px;color:var(--muted);white-space:nowrap;margin-left:auto}
.nt.un::after{content:"";position:absolute;right:12px;bottom:12px;width:8px;height:8px;border-radius:50%;background:var(--sky)}`;
document.head.appendChild(st);
const ICON = { report_done: ["📋", "#E0F2FF"], plan_submitted: ["📝", "#E3E6FF"], plan_reviewed: ["✅", "#D8FFF2"], submitted: ["📨", "#E3E6FF"], reviewed: ["✅", "#D8FFF2"], levelup_request: ["⬆️", "#FFF1D6"], levelup_approved: ["🎉", "#D8FFF2"], levelup_declined: ["⏸️", "#FFE1DE"] };
const ago = s => { const m = Math.round((Date.now() - new Date(s)) / 6e4); if (m < 1) return "now"; if (m < 60) return m + " min"; const h = Math.round(m / 60); if (h < 24) return h + " h"; const d = Math.round(h / 24); return d < 7 ? d + " d" : new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
const unread = () => N.items.filter(n => !N.seen || n.created_at > N.seen).length;

function bell(){
  const me = document.getElementById("meBtn"); if (!me) return;
  let b = document.getElementById("bellBtn");
  if (!b) { b = document.createElement("button"); b.id = "bellBtn"; b.setAttribute("aria-label", "Notifications"); me.parentNode.insertBefore(b, me); b.onclick = panel; }
  const u = unread();
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>${u ? `<b>${u > 99 ? "99+" : u}</b>` : ""}`;
  b.title = u ? `${u} new notification${u === 1 ? "" : "s"}` : "Notifications";
}
async function load(){
  const V = X(); if (!V || !V.S.ready || N.busy) return; N.busy = true;
  try {
    const [a, s] = await Promise.all([V.sb.from("acad_notifications").select("*").order("created_at", { ascending: false }).limit(60),
      N.seen === null ? V.sb.from("acad_notif_seen").select("seen_at").eq("user_id", V.S.me.id).maybeSingle() : Promise.resolve(null)]);
    if (s) N.seen = (s.data && s.data.seen_at) || "1970-01-01";
    if (!a.error) {
      const items = a.data || [], top = items.length ? items[0].id : 0;
      if (!N.first && top > N.lastId) {
        const fresh = items.filter(n => n.id > N.lastId && n.actor !== V.S.me.id);
        fresh.slice(0, 3).forEach((n, i) => setTimeout(() => {
          V.toast(`🔔 ${n.title}`);
          try { if ("Notification" in window && Notification.permission === "granted" && document.hidden && !D.on) new Notification(n.title, { body: n.body || "", icon: ASSETS.logoURL }); } catch {}
        }, i * 2700));
      }
      N.items = items; N.lastId = Math.max(N.lastId, top); N.first = false;
    }
  } catch {}
  N.busy = false; bell();
}
async function markSeen(){
  const V = X(), now = new Date().toISOString(); N.seen = now; bell();
  await V.sb.from("acad_notif_seen").upsert({ user_id: V.S.me.id, seen_at: now });
}
function open(n){
  const V = X(), l = n.link || {}, pick = document.getElementById("progPick");
  V.closeSheet(); if (pick) pick.remove();
  if (l.type === "plan") { if (window.VXL) VXL.open(l.coach, l.week, l.level); return; }
  if (l.type === "subs") { if (l.week) V.goWeek(l.week); if (V.mgmt()) { V.S.view = "track"; V.render(); } window.scrollTo(0, 0); return; }
  if (l.type === "report") { V.openReport(l.swimmer, l.week); return; }
  if (l.type === "levelup") { const k = Object.values(V.S.kids).concat(V.termKids()).find(x => x.id === l.swimmer);
    if (k && window.VXT) setTimeout(() => VXT.form(`${k.cid}/${k.id}`, l.id), 60); else V.toast("This swimmer is no longer in the active list"); }
}
/* ---------- alerts on this device ---------- */
const D = { on: false, busy: false, asked: "" };
const OFF = "vx_push_off"; // turned off here by the person: don't switch it back on at the next start
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const FN = `${CFG.url}/functions/v1/acad-push`;
const keyBytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const deviceSub = async () => { const r = canPush() && await navigator.serviceWorker.getRegistration("/"); return r ? r.pushManager.getSubscription() : null; };
/* Runs at every start too: the browser may have renewed the address, or someone else may be signed in on this device now */
async function connect(){
  await navigator.serviceWorker.register("/sw.js"); const reg = await navigator.serviceWorker.ready;
  const res = await fetch(FN, { headers: { apikey: CFG.key } }); if (!res.ok) throw new Error("no key");
  const key = keyBytes((await res.json()).publicKey);
  let sub = await reg.pushManager.getSubscription();
  const old = sub && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (old && (old.length !== key.length || old.some((b, i) => b !== key[i]))) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const k = sub.toJSON().keys, { error } = await X().sb.rpc("acad_push_save", { p_endpoint: sub.endpoint, p_p256dh: k.p256dh, p_auth: k.auth });
  if (error) throw error;
  D.on = true;
}
async function disconnect(){
  const sub = await deviceSub().catch(() => null); D.on = false; if (!sub) return;
  const { error } = await X().sb.rpc("acad_push_remove", { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => { if (error) throw error; });
}
/* on sign-out: a signed-out phone must not keep receiving swimmers' names. Never holds the sign-out back for more than 4 seconds. */
const forget = () => Promise.race([disconnect().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
async function turnOn(){
  const V = X(); let perm = "denied"; try { perm = await Notification.requestPermission(); } catch {}
  if (perm !== "granted") return panel();
  localStorage.removeItem(OFF); D.busy = true; panel();
  try { await connect(); await test(); } catch (e) { console.error(e); V.toast("Couldn't turn on alerts – check your connection and try again"); }
  D.busy = false; panel();
}
async function turnOff(){
  localStorage.setItem(OFF, "1");
  try { await disconnect(); X().toast("Alerts are off on this device"); } catch { X().toast("Couldn't turn off alerts – check your connection and try again"); }
  panel();
}
async function test(){
  const V = X(), sub = await deviceSub(), { data } = await V.sb.auth.getSession();
  const res = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", apikey: CFG.key, Authorization: `Bearer ${data.session ? data.session.access_token : CFG.key}` }, body: JSON.stringify({ action: "test", endpoint: sub ? sub.endpoint : "" }) });
  const out = await res.json().catch(() => ({}));
  V.toast(out.result === "ok" ? "Test alert sent to this device" : "The test alert could not be sent – turn alerts off and on again");
}
function deviceBox(){
  const box = (h, p, b) => `<div class="box" style="--c:var(--sky)"><h3>${h}</h3><p class="note" style="margin:0${b ? " 0 8px" : ""}">${p}</p>${b || ""}</div>`;
  if (!canPush()) return isIOS() ? box("Get alerts on this iPhone or iPad", "Tap Share, then <b>Add to Home Screen</b>. Open the app from its new icon, tap the bell and turn on alerts.") : "";
  if (D.busy) return box("Alerts on this device", "Turning on…");
  if (Notification.permission === "denied") return box("Alerts are blocked on this device", "Allow notifications for this app in your phone or browser settings, then open the app again.");
  if (D.on) return box("Alerts are on for this device", "You get them even when the app is closed.", `<button class="btn" id="ntTest">Send a test</button> <button class="btn" id="ntOff">Turn off</button>`);
  return box("Alerts on this device", "Get an alert when something new arrives, even when the app is closed.", `<button class="btn primary" id="ntPerm">Turn on alerts</button>`);
}
/* an alert was tapped: open what it is about, or the list when it covers several */
async function openAlert(id){
  const V = X(); if (!V || !V.S.ready || !V.S.me.id) { D.asked = id; return; }
  D.asked = ""; await load();
  let n = N.items.find(x => String(x.id) === id);
  if (!n && /^\d+$/.test(id)) n = (await V.sb.from("acad_notifications").select("*").eq("id", id).maybeSingle()).data;
  if (n) { markSeen(); open(n); } else { const p = document.getElementById("progPick"); if (p) p.remove(); panel(); }
}
function panel(){
  const V = X(), esc = V.esc, seen = N.seen;
  V.openSheet(`${V.head("Notifications", V.mgmt() ? "Report submissions and level-ups from every coach" : "Updates on your reports and level-ups")}<div class="sh-body">
    ${deviceBox()}
    ${N.items.length ? N.items.map((n, i) => { const [ic, bg] = ICON[n.kind] || ["🔔", "#E6EAF5"];
      return `<button class="nt ${!seen || n.created_at > seen ? "un" : ""}" data-ni="${i}"><i style="background:${bg}">${ic}</i><div style="min-width:0;flex:1"><b>${esc(n.title)}</b><span>${esc(n.body || "")}</span></div><em>${esc(ago(n.created_at))}</em></button>`; }).join("")
      : `<div class="empty"><b>No notifications yet</b>${V.mgmt() ? "You'll see report submissions and level-up requests here." : "You'll see when management reviews your reports or decides on a level-up."}</div>`}
  </div>`, true);
  document.querySelectorAll("[data-ni]").forEach(b => b.onclick = () => open(N.items[+b.dataset.ni]));
  const on = (id, f) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  on("ntPerm", turnOn); on("ntOff", turnOff); on("ntTest", () => test().catch(() => V.toast("Couldn't send the test – check your connection")));
  markSeen();
}
let started = false;
function start(){ const V = X(); if (started || !V || !V.S.ready || !V.S.me.id) return; started = true;
  const hash = (location.hash.match(/^#alert=(\w+)$/) || [])[1]; if (hash) { history.replaceState(null, "", location.pathname); D.asked = hash; }
  if (D.asked) openAlert(D.asked); else load();
  if (canPush() && Notification.permission === "granted" && !localStorage.getItem(OFF)) connect().catch(e => console.error("alerts", e));
  setInterval(load, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); }); }
const t = setInterval(() => { start(); if (started) clearInterval(t); }, 1000);
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.type === "vx-alert") openAlert(String(e.data.n)); });
window.VXN = { load, panel, forget };
})();
