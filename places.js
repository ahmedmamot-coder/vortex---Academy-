/* Free places and make-up classes (management). Free places come from the live schedule; make-ups are kept in acad_makeups and also appear on the coach's decksheet. Uses window.VX. */
(() => {
const X = () => window.VX;
const WD = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const LONG = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const M = { tab: "places", day: "", dayWeek: "", level: 0, full: false, rows: null, state: "", at: 0, loading: false, abs: [] };
const st = document.createElement("style");
st.textContent = `.fp-slot{margin-bottom:14px}.fp-h{display:flex;align-items:baseline;gap:10px;padding:12px 16px;background:var(--navy);color:#fff}.fp-h b{font-size:16px}.fp-h span{font-size:12.5px;color:#B9C2E0;margin-left:auto}
.fp-r{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line)}.fp-r .who{flex:1;min-width:0}.fp-r .who b{display:block;font-weight:600}.fp-r .who span{display:block;font-size:12.5px;color:var(--muted)}
.fp-r .acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.fp-r .btn{padding:8px 12px;font-size:13px}
button.fp-r{width:100%;background:none;border-width:1px 0 0;text-align:left}button.fp-r:hover{background:var(--surface-2)}
@media (max-width:720px){.fp-r.wrap{flex-wrap:wrap}.fp-r.wrap .who{flex-basis:100%}.fp-r.wrap .acts{width:100%;justify-content:flex-start}.fp-r.wrap .btn{flex:1;justify-content:center}}`;
document.head.appendChild(st);

const today = () => X().iso(new Date());
const addDays = (ds, n) => { const d = X().fromIso(ds); d.setDate(d.getDate() + n); return X().iso(d); };
const weekOf = ds => X().iso(X().sundayOf(X().fromIso(ds)));
const nice = ds => { const d = X().fromIso(ds); return `${WD[d.getDay()]} ${d.getDate()} ${X().MON[d.getMonth()]}`; };
const lvShort = n => (LEVELS[n - 1] || {}).short || "";
const isPrivate = n => lvPT(n) || ["pt", "apt"].includes((LEVELS[n - 1] || {}).group);
const kidById = id => Object.values(X().S.allKids).find(k => k.id === id);

/* ---------- classes on a date ---------- */
/* One class = one coach at one time. Swimmers who start later still hold their place. Booked make-ups take a place on their date only. */
function classesOn(ds, weekKids){
  const V = X(); if (V.S.terms.length && !V.periodOn(ds)) return { list: [], noCoach: 0 };
  const wk = weekOf(ds), day = WD[V.fromIso(ds).getDay()], by = {}, kids = weekKids || Object.values(V.kidsForWeek(wk)); let noCoach = 0;
  const put = (time, coach, lane, id, level) => {
    const key = V.timeVal(time) + "|" + V.norm(coach);
    const c = by[key] = by[key] || { date: ds, week: wk, day, time, tv: V.timeVal(time), coach, lanes: new Set(), ids: new Set(), levels: [], guests: 0 };
    if (lane && lane !== "-") c.lanes.add(lane);
    if (!c.ids.has(id)) { c.ids.add(id); c.levels.push(level); }
    return c;
  };
  kids.forEach(k => { if (k.active === false) return;
    (k.sessions || []).forEach(x => { if (x.day !== day) return;
      const coach = String(x.coach || V.coachName(k.cid)).replace(/^\s*coach\s+/i, "").trim();
      if (!coach || coach === "-" || /^unassigned$/i.test(coach)) { noCoach++; return; }
      put(x.time, coach, x.lane, k.id, k.level); }); });
  (M.rows || []).filter(r => r.program === V.S.program && ["booked", "done"].includes(r.status) && booking(r).date === ds)
    .forEach(r => { const b = booking(r); put(b.time, b.coach, b.lane, r.swimmer_id, r.level).guests++; });
  const list = Object.values(by).filter(c => !c.levels.some(isPrivate)).sort((a, b) => a.tv - b.tv || a.coach.localeCompare(b.coach));
  return { list, noCoach };
}
const booking = r => (r.sessions || [])[0] || {};
/* places left for a swimmer of this level (0 = any level already in the class) */
const freeIn = (c, level) => { if (level && !c.levels.includes(level)) return 0;
  return Math.max(0, Math.min(...c.levels.map(lvMax)) - c.ids.size); };
const lvText = c => [...new Set(c.levels)].sort((a, b) => a - b).map(lvShort).join(", ");
const countText = c => { const mx = Math.min(...c.levels.map(lvMax)); return mx === Infinity ? `${c.ids.size} in class` : `${c.ids.size}/${mx} in class`; };

/* ---------- make-ups data ---------- */
async function load(force){
  const V = X(); if (M.loading || !V.S.ready || (!force && Date.now() - M.at < 60000)) return;
  M.loading = true; M.at = Date.now();
  let a, b = { data: [] };
  try {
    a = await V.allRows(() => V.sb.from("acad_makeups").select("*"));
    const from = V.S.terms.map(t => t.start).filter(s => s && s <= today()).sort().slice(-2)[0]; // this term and the one before
    if (!a.error && V.mgmt()) b = await V.allRows(() => { const q = V.sb.from("acad_reports").select("id,swimmer_id,week,data").contains("data", { abs: [1] }); return from ? q.gte("week", weekOf(from)) : q; });
  } catch (e) { a = { error: e }; }
  M.loading = false;
  const err = a.error || b.error;
  M.state = !err ? "ok" : ["42P01", "PGRST205"].includes(err.code) ? "off" : "error";
  if (!err) { M.rows = a.data;
    M.abs = b.data.flatMap(r => ((r.data && r.data.abs) || []).map((v, i) => v && !((r.data.att || [])[i]) ? { swimmer_id: r.swimmer_id, date: addDays(r.week, i) } : null).filter(Boolean)); }
  V.render();
}
/* a booked make-up shown on the decksheet as an extra swimmer in that class */
function guests(week, day){
  const V = X(); load();
  return (M.rows || []).filter(r => r.program === V.S.program && ["booked", "done", "missed"].includes(r.status) && booking(r).week === week && booking(r).day === day)
    .map(r => { const b = booking(r), k = kidById(r.swimmer_id) || {};
      return { kid: { id: r.swimmer_id, cid: "makeup", name: r.swimmer_name, level: r.level, dob: k.dob || "", age: k.age || "", paid: k.paid ?? null, sessions: [], makeup: r }, time: b.time, tv: V.timeVal(b.time), lane: b.lane || "", coach: b.coach }; });
}
async function mark(id, status){
  const V = X(), { error } = await V.sb.rpc("acad_makeup_mark", { p_id: id, p_status: status });
  if (error) return V.toast("Not saved – " + error.message);
  const r = (M.rows || []).find(x => x.id === id); if (r) r.status = status; V.render();
}
async function add(kid, date, status, reason){
  const V = X(), row = { id: `${kid.id}__${date}`, swimmer_id: kid.id, program: kid.program || "kids", swimmer_name: kid.name, level: kid.level, missed_on: date, reason: reason || null, status };
  const { error } = await V.sb.from("acad_makeups").insert(row);
  if (error) { V.toast(error.code === "23505" ? "This missed class is already in the list" : "Not saved – " + error.message); if (error.code === "23505") load(true); return false; }
  await load(true); return true;
}
async function change(r, data){
  const V = X(), { data: got, error } = await V.sb.from("acad_makeups").update({ ...data, updated_at: new Date().toISOString(), updated_by: V.S.me.id }).eq("id", r.id).eq("status", r.status).select();
  if (error || !got.length) { V.toast(error ? "Not saved – " + error.message : "Someone else just changed this – check the list"); await load(true); return false; }
  await load(true); return true;
}

/* ---------- screens ---------- */
function render(){
  const V = X(), el = document.getElementById("vPlaces"); if (!el || !V.S.ready) return;
  if (!V.mgmt()) { el.innerHTML = ""; return; } load();
  const lists = split(), n = lists.decide.length + lists.owed.length;
  const tabs = `<div class="bar"><div class="seg" role="group" aria-label="View"><button data-ft="places" aria-pressed="${M.tab === "places"}">Free places</button><button data-ft="makeups" aria-pressed="${M.tab === "makeups"}">Make-ups${n ? ` (${n})` : ""}</button></div></div>`;
  el.innerHTML = tabs + (M.tab === "places" ? placesHtml() : makeupsHtml(lists));
  el.querySelectorAll("[data-ft]").forEach(b => b.onclick = () => { M.tab = b.dataset.ft; V.render(); });
  M.tab === "places" ? wirePlaces(el) : wireMakeups(el, lists);
}
function placesHtml(){
  const V = X(), esc = V.esc, wk = V.S.week, kids = Object.values(V.kidsForWeek(wk)), now = today();
  if (M.level && !progLevels().includes(M.level)) M.level = 0;
  const days = WD.map((d, i) => { const ds = addDays(wk, i), r = classesOn(ds, kids); if (V.S.coachSel !== "all") r.list = r.list.filter(c => V.norm(c.coach).split(/[\/,&]+/).map(s => s.trim()).includes(V.norm(V.coachName(V.S.coachSel)))); return { d, ds, ...r, free: r.list.map(c => freeIn(c, M.level)).filter(f => f !== Infinity).reduce((a, f) => a + f, 0) }; });
  if (M.dayWeek !== wk + V.S.program) { M.dayWeek = wk + V.S.program; const open = days.filter(x => x.list.length); M.day = ((open.find(x => x.ds >= now) || open[0] || days[0]).d); }
  const cur = days.find(x => x.d === M.day), per = V.periodOfWeek(wk);
  const fits = cur.list.filter(c => !M.level || c.levels.includes(M.level)), shown = fits.filter(c => M.full || freeIn(c, M.level) > 0);
  const byT = {}; shown.forEach(c => (byT[c.tv] = byT[c.tv] || []).push(c));
  const pill = c => { const f = freeIn(c, M.level); return f === Infinity ? `<span class="pill done">Open group</span>` : f ? `<span class="pill done">${f} free</span>` : `<span class="pill todo">Full</span>`; };
  const d = V.fromIso(cur.ds);
  return `<div class="bar"><div><h1>Free places · ${LONG[d.getDay()]} ${d.getDate()} ${V.MON[d.getMonth()]}</h1>
      <div class="sub">${esc((per || {}).name || "Between terms")} · change the week at the top of the screen</div></div></div>
    <div class="bar"><div class="seg days-seg" role="group" aria-label="Day">${days.map(x => `<button data-fd="${x.d}" aria-pressed="${x.d === M.day}" ${x.list.length ? "" : "disabled"}>${x.d}${x.list.length ? ` · ${x.free}` : ""}</button>`).join("")}</div></div>
    <div class="bar filters"><select class="sel" id="fpLevel" aria-label="Level"><option value="0">All levels</option>${progLevels().filter(n => !isPrivate(n)).map(n => `<option value="${n}" ${n === M.level ? "selected" : ""}>${esc(lvShort(n))} · ${esc(LEVELS[n - 1].name)}</option>`).join("")}</select>
      <button class="btn" id="fpFull" aria-pressed="${M.full}">${M.full ? "Hide full classes" : "Show full classes"}</button></div>
    <div class="kpis"><div class="kpi"><b>${cur.free}</b><span>Free places ${esc(cur.d)}</span></div><div class="kpi"><b>${fits.filter(c => freeIn(c, M.level) > 0).length}</b><span>Classes with space</span></div>
      <div class="kpi"><b>${fits.filter(c => !freeIn(c, M.level)).length}</b><span>Full classes</span></div><div class="kpi"><b>${days.reduce((a, x) => a + x.free, 0)}</b><span>Free places this week</span></div></div>
    ${Object.keys(byT).sort((a, b) => a - b).map(t => { const g = byT[t], f = g.map(c => freeIn(c, M.level)).filter(x => x !== Infinity).reduce((a, x) => a + x, 0);
      return `<section class="list fp-slot"><div class="fp-h"><b>${esc(V.fmtTime(g[0].time))}</b><span>${f} free</span></div>
        ${g.map(c => `<div class="fp-r"><div class="who"><b>Coach ${esc(c.coach)}</b><span>${esc(lvText(c))} · ${countText(c)}${c.guests ? ` · ${c.guests} make-up` : ""}${c.lanes.size ? ` · Lane ${[...c.lanes].map(esc).join(", ")}` : ""}</span></div>${pill(c)}</div>`).join("")}</section>`; }).join("")
      || `<div class="list"><div class="empty"><b>${cur.list.length ? "No free places" : "No classes on this day"}</b>${cur.list.length ? "Try another day or level." : ""}</div></div>`}
    <p class="note">Counts classes that already have at least one swimmer, using the same class limits as the decksheet. With a level chosen, it shows classes that already have that level. Private training is left out.${cur.noCoach ? ` ${cur.noCoach} swimmer${cur.noCoach === 1 ? " has" : "s have"} no coach set on this day, so ${cur.noCoach === 1 ? "that place isn't" : "those places aren't"} counted.` : ""}</p>`;
}
function wirePlaces(el){
  const V = X();
  el.querySelectorAll("[data-fd]").forEach(b => b.onclick = () => { M.day = b.dataset.fd; V.render(); });
  el.querySelector("#fpLevel").onchange = e => { M.level = +e.target.value; V.render(); };
  el.querySelector("#fpFull").onclick = () => { M.full = !M.full; V.render(); };
}
function split(){
  const V = X(), rows = (M.rows || []).filter(r => r.program === V.S.program), have = new Set((M.rows || []).map(r => r.id));
  const decide = M.abs.filter(a => !have.has(`${a.swimmer_id}__${a.date}`)).map(a => ({ ...a, kid: kidById(a.swimmer_id) }))
    .filter(a => a.kid && a.kid.active !== false && (a.kid.program || "kids") === V.S.program).sort((a, b) => a.date.localeCompare(b.date));
  const of = (...s) => rows.filter(r => s.includes(r.status));
  return { decide, owed: of("owed").sort((a, b) => a.missed_on.localeCompare(b.missed_on)), booked: of("booked").sort((a, b) => String(booking(a).date).localeCompare(String(booking(b).date)) || V.timeVal(booking(a).time) - V.timeVal(booking(b).time)),
    past: of("done", "missed", "declined").sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 30) };
}
function makeupsHtml(L){
  const V = X(), esc = V.esc, now = today();
  const head = `<div class="bar"><div><h1>Make-up classes</h1><div class="sub">Missed classes, and when they will be made up</div></div>${M.state === "ok" ? `<div class="tools"><button class="btn primary" id="mkAdd">+ Add a missed class</button></div>` : ""}</div>`;
  if (M.state !== "ok") return head + `<div class="list"><div class="empty">${M.state === "off" ? "<b>Make-ups aren't switched on yet</b>The database needs one small update first." : M.state === "error" ? "<b>Couldn't load make-ups</b>Check your connection. It will try again in a minute." : "Loading…"}</div></div>`;
  const when = r => { const b = booking(r); return `${nice(b.date)}, ${V.fmtTime(b.time)} with Coach ${b.coach}`; };
  const box = (title, items, empty) => `<section class="list fp-slot"><div class="fp-h"><b>${title}</b><span>${items.length}</span></div>${items.join("") || `<div class="fp-r"><div class="who"><span>${empty}</span></div></div>`}</section>`;
  const row = (name, sub, acts) => `<div class="fp-r wrap"><div class="who"><b>${esc(name)}</b><span>${sub}</span></div><div class="acts">${acts}</div></div>`;
  const missed = r => `${esc(lvShort(r.level))} · missed ${esc(nice(r.missed_on))}${r.reason ? ` · ${esc(r.reason)}` : ""}`;
  const b = (act, id, t, c) => `<button class="btn ${c || ""}" data-mk="${act}" data-id="${esc(id)}">${t}</button>`;
  return head +
    (L.decide.length ? box("Absent – give a make-up?", L.decide.map(a => row(a.kid.name, `${esc(lvShort(a.kid.level))} · absent ${esc(nice(a.date))}`, b("give", `${a.swimmer_id}__${a.date}`, "Give make-up", "primary") + b("refuse", `${a.swimmer_id}__${a.date}`, "No make-up")))) : "") +
    box("Owed", L.owed.map(r => row(r.swimmer_name, missed(r), b("book", r.id, "Book a place", "primary") + b("drop", r.id, "Remove"))), "Nobody is waiting for a make-up.") +
    box("Booked", L.booked.map(r => row(r.swimmer_name, `<b style="display:inline;color:var(--ink)">${esc(when(r))}</b><br>${missed(r)}`,
      booking(r).date <= now ? b("done", r.id, "Came", "primary") + b("missed", r.id, "Didn't come") + (booking(r).date === now ? b("cancel", r.id, "Cancel booking") : "") : b("book", r.id, "Change") + b("cancel", r.id, "Cancel booking"))), "No make-ups booked.") +
    (L.past.length ? box("Finished", L.past.map(r => row(r.swimmer_name, `${missed(r)}${r.status === "declined" ? "" : `<br>${esc(when(r))}`}`,
      `<span class="pill ${r.status === "done" ? "done" : "todo"}">${({ done: "Made up", missed: "Didn't come", declined: "No make-up" })[r.status]}</span>` + (r.status === "done" ? "" : b("again", r.id, "Give again"))))) : "") +
    `<p class="note">Absences marked on the decksheet appear here by themselves. If attendance wasn't marked, use “Add a missed class”. A booked make-up takes a free place for that day and shows on the coach's decksheet.</p>`;
}
function wireMakeups(el, L){
  const q = el.querySelector("#mkAdd"); if (q) q.onclick = addSheet;
  const acts = {
    give: a => add(a.kid, a.date, "owed"), refuse: a => add(a.kid, a.date, "declined"),
    book: r => bookSheet(r), drop: r => change(r, { status: "declined", sessions: [] }), cancel: r => change(r, { status: "owed", sessions: [] }),
    done: r => mark(r.id, "done"), missed: r => mark(r.id, "missed"), again: r => change(r, { status: "owed", sessions: [] })
  };
  el.querySelectorAll("[data-mk]").forEach(b => b.onclick = async () => { const id = b.dataset.id, act = b.dataset.mk;
    const it = ["give", "refuse"].includes(act) ? L.decide.find(a => `${a.swimmer_id}__${a.date}` === id) : M.rows.find(r => r.id === id); if (!it) return;
    b.disabled = true; await acts[act](it); b.disabled = false; });
}
function addSheet(){
  const V = X(), esc = V.esc; let pick = null;
  V.openSheet(`${V.head("Add a missed class", PROGS[V.S.program].name)}<div class="sh-body"><div class="box"><h3>Swimmer</h3><input class="inp" id="mkQ" type="search" placeholder="Search a swimmer" autocomplete="off"><div id="mkHits"></div></div>
    <div class="box"><h3>Class they missed</h3><label class="f">Date<input class="inp" type="date" id="mkDate" value="${today()}"></label><label class="f" style="margin-top:10px">Reason (optional)<input class="inp" id="mkWhy" maxlength="120" placeholder="e.g. Sick"></label></div></div>
    <div class="sh-foot"><span class="note" id="mkMsg" role="alert" style="margin:0;color:#b4231f"></span><span class="sp"></span><button class="btn primary" id="mkSave">Add to owed</button></div>`, true);
  const g = id => document.getElementById(id);
  const draw = () => { const w = V.norm(g("mkQ").value).split(" ").filter(Boolean);
    const hits = pick ? [pick] : w.length ? V.termKids().filter(k => k.active !== false && w.every(x => V.norm(k.name).includes(x))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8) : [];
    g("mkHits").innerHTML = hits.map(k => `<button class="fp-r" data-pk="${esc(k.id)}" aria-pressed="${k === pick}"><span class="who"><b>${esc(k.name)}</b><span>${esc(lvShort(k.level))} · ${esc(V.groupOf(k))}</span></span>${k === pick ? `<span class="pill done">Chosen</span>` : ""}</button>`).join("") || (w.length ? `<p class="note">No swimmer by that name.</p>` : "");
    g("mkHits").querySelectorAll("[data-pk]").forEach(b => b.onclick = () => { pick = hits.find(k => k.id === b.dataset.pk); g("mkQ").value = pick.name; draw(); }); };
  g("mkQ").oninput = () => { pick = null; draw(); };
  g("mkSave").onclick = async ev => { const b = ev.currentTarget, ds = g("mkDate").value;
    if (!pick) return g("mkMsg").textContent = "Choose a swimmer from the list"; if (!ds) return g("mkMsg").textContent = "Choose the date they missed";
    b.disabled = true; if (await add(pick, ds, "owed", g("mkWhy").value.trim())) { V.closeSheet(); V.toast(`Make-up added for ${pick.name}`); } else b.disabled = false; };
}
/* free places that suit this swimmer over the next days */
function options(r, days){
  const V = X(), now = today(), wkCache = {}, out = [], kid = kidById(r.swimmer_id), level = kid ? kid.level : r.level, d = new Date(), mins = d.getHours() * 60 + d.getMinutes();
  for (let i = 0; i < days; i++) { const ds = addDays(now, i), wk = weekOf(ds), kids = wkCache[wk] = wkCache[wk] || Object.values(V.kidsForWeek(wk)), { list } = classesOn(ds, kids);
    const busy = new Set(list.filter(c => c.ids.has(r.swimmer_id)).map(c => c.tv));
    list.forEach(c => { if (freeIn(c, level) > 0 && !busy.has(c.tv) && !(i === 0 && c.tv <= mins)) out.push(c); }); }
  return { list: out, level };
}
function bookSheet(r){
  const V = X(), esc = V.esc; let days = 14, wd = "all";
  const kid = kidById(r.swimmer_id), level = kid ? kid.level : r.level;
  V.openSheet(`${V.head(`Book a make-up · ${r.swimmer_name}`, `${lvShort(level)} · missed ${nice(r.missed_on)}`)}<div class="sh-body"><div class="seg days-seg" role="group" aria-label="Day" id="bkDays"></div><div id="bkList"></div></div>
    <div class="sh-foot"><span class="note" style="margin:0">Classes with a free place for ${esc(lvShort(level))}</span><span class="sp"></span><button class="btn" id="bkMore">Show 2 more weeks</button></div>`);
  const g = id => document.getElementById(id);
  const draw = () => { const { list } = options(r, days), has = new Set(list.map(c => c.day)), sh = list.filter(c => wd === "all" || c.day === wd), by = {};
    sh.forEach(c => (by[c.date] = by[c.date] || []).push(c));
    g("bkDays").innerHTML = ["all", ...WD].map(d => `<button data-bd="${d}" aria-pressed="${wd === d}" ${d === "all" || has.has(d) ? "" : "disabled"}>${d === "all" ? "All days" : d}</button>`).join("");
    g("bkList").innerHTML = Object.keys(by).sort().map(ds => `<section class="list fp-slot"><div class="fp-h"><b>${esc(nice(ds))}</b><span>${esc((V.periodOn(ds) || {}).name || "")}</span></div>
      ${by[ds].map(c => `<button class="fp-r" data-bk="${sh.indexOf(c)}"><span class="who"><b>${esc(V.fmtTime(c.time))} · Coach ${esc(c.coach)}</b><span>${esc(lvText(c))} · ${countText(c)}</span></span><span class="pill done">Book</span></button>`).join("")}</section>`).join("")
      || `<div class="list"><div class="empty"><b>No free place found</b>Try another day or show more weeks.</div></div>`;
    g("bkDays").querySelectorAll("[data-bd]").forEach(b => b.onclick = () => { wd = b.dataset.bd; draw(); });
    g("bkList").querySelectorAll("[data-bk]").forEach(b => b.onclick = async () => { const c = sh[+b.dataset.bk]; b.disabled = true;
      await load(true); // someone else may have just taken the place
      if (M.state !== "ok") { V.toast("Couldn't check the place – try again"); return draw(); }
      if (!options(r, days).list.some(o => o.date === c.date && o.tv === c.tv && V.norm(o.coach) === V.norm(c.coach))) { V.toast("That place was just taken"); return draw(); }
      const s = { date: c.date, week: c.week, day: c.day, time: c.time, coach: c.coach, lane: [...c.lanes][0] || "" };
      if (await change(r, { status: "booked", level, sessions: [s] })) { V.closeSheet(); V.toast(`Booked: ${nice(c.date)} ${V.fmtTime(c.time)}`); } else V.closeSheet(); }); };
  g("bkMore").onclick = () => { days += 14; draw(); }; draw();
}
window.VXF = { render, guests, mark };
})();
