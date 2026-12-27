/* Term calendar: every scheduled class across the term, with attendance for past days. Uses window.VX. */
(() => {
const X = () => window.VX;
const WD = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const C = { month: "", coach: "all", key: "", reps: null, loading: false };
const st = document.createElement("style");
st.textContent = `.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.cal .dh{font-size:11px;font-weight:600;color:var(--muted);text-align:center;padding:4px 0}
.cal .dc{min-height:86px;border-radius:12px;background:var(--surface);box-shadow:var(--shadow);padding:8px;text-align:left;border:2px solid transparent;display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--muted)}
.cal .dc b{font-size:14px;color:var(--ink)}.cal .dc.off{background:transparent;box-shadow:none;opacity:.35;cursor:default}.cal .dc.today{border-color:var(--sky)}
.cal .dc .n{font-weight:600;color:var(--ink)}.cal .dc .bar2{height:5px;border-radius:3px;background:var(--chip);overflow:hidden;margin-top:auto}.cal .dc .bar2 i{display:block;height:100%;background:linear-gradient(90deg,var(--sky),var(--mint))}
.cal .dc.miss .bar2 i{background:#f0b400}.calkey{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin:10px 0}.calkey i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
@media (max-width:720px){.cal .dc{min-height:64px;padding:5px;font-size:10px}.cal .dc .t{display:none}}`;
document.head.appendChild(st);

const ymd = d => X().iso(d);
function term(){ const V = X(), ps = V.S.terms.concat(V.S.campList.filter(c => c.program === V.S.program)).sort((a, b) => a.start.localeCompare(b.start)); if (!ps.length) return { start: "", end: "", name: "Term", open: true };
  const l = ps[ps.length - 1]; return { start: ps[0].start, end: ps.map(p => p.end || p.start).sort().pop(), open: !l.end, name: ps.map(p => p.name).join(" · "), list: ps }; }
let memo = {}; const weekKids = wk => memo[wk] || (memo[wk] = Object.values(X().kidsForWeek(wk)));
function monthKids(){ const V = X(), [y, m] = C.month.split("-").map(Number), by = {}, last = new Date(y, m, 0); for (let d = V.sundayOf(new Date(y, m - 1, 1)); d <= last; d.setDate(d.getDate() + 7)) { const wk = ymd(d); if (V.periodOfWeek(wk) || !V.S.terms.length) kidsInScope(wk).forEach((k, i) => { by[k.id + "|" + k.cid + (k.camp || k.kept ? V.schedKey(wk) : "")] = k; }); } return Object.values(by); }
function kidsInScope(wk){ const V = X(), mg = V.mgmt(); return weekKids(wk).filter(k => k.active !== false && (mg || V.teaches(k, V.S.me.coachId))); }
function classesOn(ds){
  const V = X(), d = V.fromIso(ds), day = WD[d.getDay()], wk = ymd(V.sundayOf(d)), di = d.getDay(), cls = {};
  kidsInScope(wk).forEach(k => { if (!k.camp && k.startDate && k.startDate > ds) return;
    (k.sessions || []).forEach(x => { if (x.day !== day) return; if (!V.mgmt() && !V.sessionIsMine(k, x, V.S.me.coachId)) return;
      const coach = (x.coach || V.coachName(k.cid).replace(/^coach\s+/i, "")).trim();
      if (C.coach !== "all" && !V.norm(coach).split(/[\/,&]+/).map(s => s.trim()).includes(C.coach)) return;
      const key = V.timeVal(x.time) + "|" + V.norm(coach);
      const c = cls[key] = cls[key] || { time: x.time, tv: V.timeVal(x.time), coach, lanes: new Set(), kids: [] };
      if (x.lane) c.lanes.add(x.lane);
      const r = C.reps && C.reps[k.id + "|" + wk]; c.kids.push({ k, att: !!(r && r.att[di]), marked: !!(r && (r.att[di] || r.abs[di])) });
    }); });
  return Object.values(cls).sort((a, b) => a.tv - b.tv || a.coach.localeCompare(b.coach));
}
async function loadReps(from, to){
  const V = X(), key = from + "|" + to; if (C.key === key && (C.reps || C.loading)) return;
  C.key = key; C.loading = true; C.reps = null;
  const { data } = await V.allRows(() => V.sb.from("acad_reports").select("id,swimmer_id,week,data").gte("week", ymd(V.sundayOf(V.fromIso(from)))).lte("week", to));
  if (C.key !== key) return; C.loading = false; C.reps = {};
  (data || []).forEach(r => { C.reps[r.swimmer_id + "|" + r.week] = { att: (r.data && r.data.att) || [], abs: (r.data && r.data.abs) || [] }; }); V.render();
}
function render(){
  const V = X(), el = document.getElementById("vCal"); if (!el) return;
  const esc = V.esc, tr = term(), today = ymd(new Date()); memo = {};
  if (!C.month) { const base = tr.start && today < tr.start ? tr.start : tr.end && !tr.open && today > tr.end ? tr.end : today; C.month = base.slice(0, 7); }
  const [y, m] = C.month.split("-").map(Number), first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  loadReps(ymd(first), ymd(last));
  const inTerm = ds => !tr.start || !!V.periodOn(ds), mk = monthKids();
  const coaches = [...new Set(mk.flatMap(k => (k.sessions || []).flatMap(x => V.norm(x.coach || V.coachName(k.cid).replace(/^coach\s+/i, "")).split(/[\/,&]+/).map(s => s.trim()))).filter(Boolean))].sort();
  const months = []; if (tr.start && tr.end) { for (let d = new Date(+tr.start.slice(0, 4), +tr.start.slice(5, 7) - 1, 1); ymd(d) <= tr.end; d.setMonth(d.getMonth() + 1)) months.push(ymd(d).slice(0, 7)); }
  const mi = months.indexOf(C.month);
  let cells = WD.map(d => `<div class="dh">${d}</div>`).join("") + "<div></div>".repeat(first.getDay()).replace(/<div><\/div>/g, `<div class="dc off"></div>`);
  let tCls = 0, tDone = 0, tMiss = 0;
  for (let d = 1; d <= last.getDate(); d++) {
    const ds = ymd(new Date(y, m - 1, d));
    if (!inTerm(ds)) { cells += `<div class="dc off"><b>${d}</b></div>`; continue; }
    const cl = classesOn(ds), sw = cl.reduce((a, c) => a + c.kids.length, 0), past = ds <= today;
    const done = past ? cl.filter(c => c.kids.some(x => x.att)).length : 0, miss = past ? cl.length - done : 0;
    tCls += cl.length; tDone += done; tMiss += miss;
    cells += `<button class="dc ${ds === today ? "today" : ""} ${past && miss ? "miss" : ""}" data-cd="${ds}" ${cl.length ? "" : "disabled"}>
      <b>${d}</b>${(V.periodOn(ds) || {}).camp ? `<span class="t" style="color:var(--sky);font-weight:600">${esc(V.periodOn(ds).name)}</span>` : ""}${cl.length ? `<span class="n">${cl.length} class${cl.length === 1 ? "" : "es"}</span><span class="t">${sw} swimmers</span>
      ${past ? `<span class="t">${done} with attendance</span><span class="bar2"><i style="width:${cl.length ? done / cl.length * 100 : 0}%"></i></span>` : `<span class="t">Upcoming</span>`}` : `<span class="t">No classes</span>`}</button>`;
  }
  el.innerHTML = `<div class="bar"><div><h1>Term calendar</h1><div class="sub">${tr.list ? tr.list.map(p => `${esc(p.name)}: ${esc(p.start)}${p.end ? " to " + esc(p.end) : " onwards"}`).join(" · ") : esc(tr.name)} · past days show attendance, future days show what's scheduled</div></div>
      ${V.mgmt() ? "" : `<div class="tools"><button class="btn" id="clBack">‹ Back to swimmers</button></div>`}</div>
    <div class="bar filters">
      <div class="seg" role="group" aria-label="Month"><button id="clPrev" ${mi !== 0 ? "" : "disabled"}>‹</button><button aria-pressed="true" style="min-width:150px">${V.MON[m - 1]} ${y}</button><button id="clNext" ${mi < months.length - 1 || tr.open ? "" : "disabled"}>›</button></div>
      ${coaches.length > 1 ? `<select class="sel" id="clCoach"><option value="all">All coaches</option>${coaches.map(c => `<option value="${esc(c)}" ${C.coach === c ? "selected" : ""}>${esc(c.replace(/\b\w/g, s => s.toUpperCase()))}</option>`).join("")}</select>` : ""}
      ${months.length ? `<div class="seg" role="group" aria-label="Jump to month">${months.map(mm => `<button data-cm="${mm}" aria-pressed="${mm === C.month}">${V.MON[+mm.slice(5) - 1]}</button>`).join("")}</div>` : ""}
    </div>
    <div class="kpis"><div class="kpi"><b>${tCls}</b><span>Classes this month</span></div><div class="kpi"><b>${tDone}</b><span>With attendance</span></div>
      <div class="kpi"><b>${tMiss}</b><span>Past, no attendance yet</span></div><div class="kpi"><b>${new Set(mk.map(k => k.id)).size}</b><span>Swimmers</span></div></div>
    <div class="calkey"><span><i style="background:linear-gradient(90deg,#067EEA,#1DFEBF)"></i>Attendance taken</span><span><i style="background:#f0b400"></i>Some classes missing attendance</span><span><i style="border:2px solid #067EEA"></i>Today</span></div>
    <div class="cal">${cells}</div>`;
  const q = s => el.querySelector(s);
  if (q("#clBack")) q("#clBack").onclick = () => { V.S.view = "swimmers"; V.render(); };
  if (q("#clPrev")) q("#clPrev").onclick = () => { const d = new Date(y, m - 2, 1); C.month = ymd(d).slice(0, 7); V.render(); };
  if (q("#clNext")) q("#clNext").onclick = () => { const d = new Date(y, m, 1); C.month = ymd(d).slice(0, 7); V.render(); };
  if (q("#clCoach")) q("#clCoach").onchange = e => { C.coach = e.target.value; V.render(); };
  el.querySelectorAll("[data-cm]").forEach(b => b.onclick = () => { C.month = b.dataset.cm; V.render(); });
  el.querySelectorAll("[data-cd]").forEach(b => b.onclick = () => openDay(b.dataset.cd));
}
function openDay(ds){
  const V = X(), esc = V.esc, d = V.fromIso(ds), today = ymd(new Date()), past = ds <= today, cl = classesOn(ds);
  const label = `${["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()]} ${d.getDate()} ${V.MON[d.getMonth()]} ${d.getFullYear()}`;
  V.openSheet(`${V.head(label, `${cl.length} classes · ${cl.reduce((a, c) => a + c.kids.length, 0)} swimmers${past ? "" : " · upcoming"}`)}<div class="sh-body">
    ${cl.map(c => { const max = Math.min(...c.kids.map(x => lvMax(x.k.level))), n = c.kids.length, a = c.kids.filter(x => x.att).length;
      return `<div class="box" style="--c:${past ? (a ? "var(--mint)" : "#f0b400") : "var(--sky)"}"><h3>${esc(V.fmtTime(c.time))} · Coach ${esc(c.coach)}<small>${c.lanes.size ? "Lane " + [...c.lanes].map(esc).join(", ") + " · " : ""}${max === Infinity ? n + " swimmers" : n + "/" + max}${past ? ` · ${a} present` : ""}</small></h3>
        ${c.kids.sort((p, q) => p.k.name.localeCompare(q.k.name)).map(x => `<div class="as"><span>${esc(x.k.name)} <span class="note" style="margin:0">· ${esc((LEVELS[x.k.level - 1] || {}).short || "")}</span></span>
          ${past ? `<span class="pill ${x.att ? "done" : x.marked ? "todo" : "wip"}">${x.att ? "Present" : x.marked ? "Absent" : "Not marked"}</span>` : ""}</div>`).join("")}</div>`; }).join("") || `<div class="empty">No classes on this day.</div>`}
  </div><div class="sh-foot"><span class="sp"></span><button class="btn primary" id="clOpenWeek">Open this week's reports</button></div>`);
  document.getElementById("clOpenWeek").onclick = () => { V.closeSheet(); V.goDay(ds); };
}
/* ---------- week picker (tap the week in the header) ---------- */
const PK = { month: "" };
function pick(){
  const V = X(), esc = V.esc, tr = term(), sel = V.S.week, today = ymd(new Date()), thisWk = ymd(V.sundayOf(new Date()));
  if (!PK.month) PK.month = sel.slice(0, 7);
  const [y, m] = PK.month.split("-").map(Number), first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  const pd = s => { const d = V.fromIso(s); return `${d.getDate()} ${V.MON[d.getMonth()]} ${d.getFullYear()}`; };
  const wkNo = s => { const p = V.periodOfWeek(s); return p ? (p.camp ? "Camp " : "Week ") + (Math.round((V.fromIso(s) - V.sundayOf(V.fromIso(p.start))) / 6048e5) + 1) : ""; };
  let rows = "";
  for (let w = V.sundayOf(first); w <= last; w.setDate(w.getDate() + 7)) {
    const ws = ymd(w), n = wkNo(ws), on = ws === sel;
    let cells = "";
    for (let i = 0; i < 7; i++) { const d = new Date(w); d.setDate(d.getDate() + i); const ds = ymd(d);
      cells += `<span style="text-align:center;padding:7px 0;border-radius:8px;${d.getMonth() !== m - 1 ? "opacity:.35;" : ""}${ds === today ? "box-shadow:inset 0 0 0 2px var(--sky);" : ""}">${d.getDate()}</span>`; }
    rows += `<button data-pw="${ws}" style="display:grid;grid-template-columns:64px repeat(7,1fr);align-items:center;width:100%;border:0;border-radius:12px;padding:2px 4px;margin:2px 0;font-size:14px;cursor:pointer;
      background:${on ? "var(--royal)" : n ? "var(--surface)" : "transparent"};color:${on ? "#fff" : "var(--ink)"};${n || on ? "" : "opacity:.6"}">
      <span style="font-size:11px;font-weight:600;color:${on ? "#fff" : n ? "var(--sky)" : "var(--muted)"};text-align:left;padding-left:6px">${n}</span>${cells}</button>`;
  }
  const months = []; if (tr.start && tr.end) { for (let d = new Date(+tr.start.slice(0, 4), +tr.start.slice(5, 7) - 1, 1); ymd(d) <= tr.end; d.setMonth(d.getMonth() + 1)) months.push(ymd(d).slice(0, 7)); }
  V.openSheet(`${V.head("Choose a week", tr.list ? tr.list.map(p => `${p.name}: ${pd(p.start)}${p.end ? " – " + pd(p.end) : " onwards"}`).join(" · ") : tr.name)}<div class="sh-body">
    <div class="box">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
        <button class="btn" id="pkPrev" aria-label="Previous month">‹</button><b style="flex:1;text-align:center;font-size:16px">${V.MON[m - 1]} ${y}</b><button class="btn" id="pkNext" aria-label="Next month">›</button></div>
      ${months.length ? `<div class="seg" role="group" aria-label="Term months" style="margin-bottom:10px;flex-wrap:wrap">${months.map(mm => `<button data-pm="${mm}" aria-pressed="${mm === PK.month}">${V.MON[+mm.slice(5) - 1]}</button>`).join("")}</div>` : ""}
      <div style="display:grid;grid-template-columns:64px repeat(7,1fr);font-size:11px;font-weight:600;color:var(--muted);padding:0 4px 4px"><span></span>${WD.map(d => `<span style="text-align:center">${d}</span>`).join("")}</div>
      ${rows}
      <p class="note">Tap a week to open its reports. Blue labels are term and camp weeks; today is outlined.</p>
    </div></div>
    <div class="sh-foot"><button class="btn" id="pkToday">This week</button><span class="sp"></span><button class="btn primary" id="pkCal">Open full term calendar</button></div>`, true);
  const sh = document.querySelector("#layer .sheet");
  const go = mm => { PK.month = mm; pick(); };
  sh.querySelector("#pkPrev").onclick = () => go(ymd(new Date(y, m - 2, 1)).slice(0, 7));
  sh.querySelector("#pkNext").onclick = () => go(ymd(new Date(y, m, 1)).slice(0, 7));
  sh.querySelectorAll("[data-pm]").forEach(b => b.onclick = () => go(b.dataset.pm));
  sh.querySelectorAll("[data-pw]").forEach(b => b.onclick = () => { PK.month = ""; V.closeSheet(); V.goWeek(b.dataset.pw); });
  sh.querySelector("#pkToday").onclick = () => { PK.month = ""; V.closeSheet(); V.goWeek(thisWk); };
  sh.querySelector("#pkCal").onclick = () => { PK.month = ""; C.month = sel.slice(0, 7); V.closeSheet(); V.S.view = "calendar"; V.render(); window.scrollTo(0, 0); };
}
const wl = document.getElementById("wLabel");
if (wl) { wl.setAttribute("role", "button"); wl.tabIndex = 0; wl.title = "Open the calendar";
  wl.addEventListener("click", pick); wl.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }); }
st.textContent += `#wLabel{cursor:pointer;border-radius:10px;padding:4px 8px}#wLabel:hover{background:rgba(255,255,255,.1)}#wLabel em::after{content:" ▾";opacity:.7}`;
window.VXC = { render, pick };
})();
