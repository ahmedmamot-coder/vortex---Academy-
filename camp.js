/* Holiday camps (e.g. Winter Camp): daily classes booked per week, kept apart from the term register so term schedules are never changed. Uses window.VX. */
(() => {
const X = () => window.VX;
const WD = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MO = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
const str = v => String(v ?? "").trim();
const clean = v => { const t = str(v); return /^\(blank\)$/i.test(t) ? "" : t; };
const tcase = s => str(s).replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s\-'\/])(\p{L})/gu, (a, b, c) => b + c.toUpperCase());
const pad = n => String(n).padStart(2, "0");
const nrm = s => str(s).toLowerCase().replace(/^coach\s+/, "").replace(/\s+/g, " ");
const isoOf = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const dateAt = (week, i) => { const d = new Date(week + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + i); return isoOf(d); };
const tm = v => {
  let h, m, ap; if (v instanceof Date && !isNaN(v)) { h = v.getUTCHours(); m = v.getUTCMinutes(); }
  else if (typeof v === "number" && v >= 0 && v < 1) { const t = Math.round(v * 1440); h = Math.floor(t / 60); m = t % 60; }
  else { const x = str(v).match(/^(\d{1,2})[.:](\d{2})\s*(am|pm)?$/i); if (!x) return ""; h = +x[1]; m = +x[2]; ap = (x[3] || "").toLowerCase(); if (ap) return `${h}:${pad(m)} ${ap}`; }
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`;
};
const dobOf = v => { if (v instanceof Date && !isNaN(v)) return isoOf(new Date(v.getTime() + 12 * 36e5));
  let m = str(v).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = str(v).match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : ""; };
const levelOf = v => { const t = str(v).toLowerCase(), c = t.replace(/[\s._*()\/-]+/g, ""); let m = c.match(/^(?:bb|babybubbles)([123])$/); if (m) return 5 + +m[1];
  if (/^(grp|group)?pt/.test(c) || /private/.test(c)) return 9;
  const i = [/blowfish/, /seahorse/, /clappy|crab/, /paddle|puffin|penguin/, /nitro|needlefish/].findIndex(r => r.test(t)); if (i >= 0) return i + 1;
  m = c.match(/^(?:level|l)?([1-5])$/); return m ? +m[1] : 0; };

/* Days written in the notes: "DEC20,22", "DEC 20-24", "DEC27 2.15PM,28 5.35PM", "SUN TUE THURS", "STTH", "MON/WED". Empty = every camp day. */
function daysFrom(note){
  const t = str(note).toUpperCase(), dates = [], days = new Set();
  const re = new RegExp(`\\b(${MO.join("|")})[A-Z]*\\s*((?:\\d{1,2}[.:]\\d{2}\\s*[AP]M|\\d{1,2}|[\\s,&-])+)`, "g"); let m;
  while ((m = re.exec(t))) { const mo = MO.indexOf(m[1]) + 1, r2 = /(\d{1,2})(?![.:\d])(?:\s*-\s*(\d{1,2})(?![.:\d]))?(?:\s+(\d{1,2}[.:]\d{2}\s*[AP]M))?/g; let k;
    while ((k = r2.exec(m[2]))) for (let d = +k[1]; d <= +(k[2] || k[1]); d++) dates.push({ md: `${pad(mo)}-${pad(d)}`, time: k[3] ? tm(k[3]) : "" }); }
  if (/\bSTTH\b/.test(t)) ["Sun","Tue","Thu"].forEach(d => days.add(d));
  (t.match(/\b(SUN|MON|TUE|WED|THU|FRI|SAT)(DAY|DY|S|R|RS|SDAY|NESDAY|RSDAY|URDAY)?\b/g) || []).forEach(w => days.add(w[0] + w.slice(1, 3).toLowerCase()));
  return { dates, days: [...days] };
}
const isCamp = aoa => aoa.slice(0, 15).some(r => r.some(c => /^wk\s*\d+\s*time$/i.test(str(c))) && r.some(c => /^full\s*name$/i.test(str(c))) && r.some(c => /^dob$/i.test(str(c))));

/* Reads the "Details" sheet of the intensive workbook into one item per swimmer */
function read(aoa, camp){
  const hi = aoa.findIndex(r => r.some(c => /^full\s*name$/i.test(str(c)))); if (hi < 0) return { items: [], warn: [] };
  const H = aoa[hi].map(c => str(c).toLowerCase().replace(/\s+/g, " ")), col = re => H.findIndex(h => re.test(h));
  const C = { status: col(/^status$/), isNew: col(/new.*exist|exist.*new/), name: col(/^full name$/), dob: col(/^dob$/), phone: col(/^contact/), notes: col(/^notes?$/), level: col(/^level$/) };
  const W = camp.weeks.map((w, i) => ({ week: w, time: col(new RegExp(`^wk ${i + 1} time$`)), coach: col(new RegExp(`^wk ${i + 1} coach$`)), lane: col(new RegExp(`^wk ${i + 1} lane$`)) }));
  const items = [], by = {}, warn = [];
  aoa.slice(hi + 1).forEach((r, i) => {
    const name = tcase(r[C.name]), status = str(r[C.status]); if (!name || !status) return;
    const note = str(r[C.notes]), D = daysFrom(note), sessions = [];
    W.forEach(w => { const time = w.time >= 0 ? tm(r[w.time]) : "", coach = w.coach >= 0 ? tcase(clean(r[w.coach])) : ""; if (!time) return;
      if (!coach) { warn.push(`${name}: no coach for week of ${w.week}`); return; }
      const lane = w.lane >= 0 ? clean(r[w.lane]) : "", add = (day, t) => sessions.push({ week: w.week, day, time: t || time, coach, lane });
      const own = D.dates.map(x => ({ ...x, i: camp.days.map(d => WD.indexOf(d)).find(i => dateAt(w.week, i).slice(5) === x.md) })).filter(x => x.i != null);
      if (own.length) own.forEach(x => { if (!sessions.some(s => s.week === w.week && s.day === WD[x.i])) add(WD[x.i], x.time); });
      else { if (D.dates.length && !D.days.length) warn.push(`${name}: the note "${note}" has no date in the week of ${w.week} – booked every day that week`);
        (D.days.length ? camp.days.filter(d => D.days.includes(d)) : camp.days).forEach(d => add(d)); } });
    sessions.sort((a, b) => a.week.localeCompare(b.week) || WD.indexOf(a.day) - WD.indexOf(b.day));
    const it = { row: hi + i + 2, name, dob: dobOf(r[C.dob]), status: tcase(status), isNew: /^new/i.test(str(r[C.isNew])), phones: str(r[C.phone]).split("/").map(s => s.trim()).filter(Boolean), note, level: levelOf(r[C.level]), levelRaw: str(r[C.level]), sessions, paid: /not\s*paid/i.test(note) ? false : null };
    const key = nrm(name) + "|" + it.dob, o = by[key];
    if (!o) { by[key] = it; items.push(it); return; }
    const big = new Set(it.sessions.map(s => s.week)).size > new Set(o.sessions.map(s => s.week)).size, a = big ? it : o, b = big ? o : it;
    warn.push(`${name} is in the sheet twice (rows ${o.row} and ${it.row})${a.level !== b.level ? ` with different levels – using ${a.levelRaw}` : ""}`);
    const wk = new Set(a.sessions.map(s => s.week)); b.sessions.forEach(s => { if (!wk.has(s.week)) a.sessions.push(s); });
    a.isNew = a.isNew && b.isNew; by[key] = a; items[items.indexOf(o)] = a;
  });
  return { items, warn };
}
/* Matches sheet rows with swimmers and works out what to save. rows = acad_swimmers, coachId = name → id */
function match(items, rows, have, camp, coachId, warn){
  const out = { swimmers: [], contacts: [], bookings: [], added: [], changed: [], same: 0, noTime: [], skip: [], warn: warn.slice() };
  const swap = d => d ? `${d.slice(0, 4)}-${d.slice(8, 10)}-${d.slice(5, 7)}` : "";
  items.forEach(it => {
    const n = nrm(it.name), same = rows.filter(r => nrm(r.name) === n);
    let ex = same.find(r => r.dob === it.dob) || same.find(r => !r.dob || !it.dob);
    if (!ex && same.length === 1 && same[0].dob === swap(it.dob)) { ex = same[0]; out.warn.push(`${it.name}: date of birth is ${it.dob} in the sheet and ${ex.dob} in the app (day and month swapped) – matched as the same swimmer`); }
    if (!it.sessions.length) { out.noTime.push(it.name); if (!ex || !have[ex.id]) return; }
    const cnt = {}; it.sessions.forEach(s => { cnt[s.coach] = (cnt[s.coach] || 0) + 1; });
    const bad = Object.keys(cnt).filter(c => !coachId(c)); if (bad.length) { out.skip.push(`${it.name}: coach "${bad.join(", ")}" not found in the app`); return; }
    if (!ex && !it.level) { out.skip.push(`${it.name}: level "${it.levelRaw}" not recognised`); return; }
    let id = ex && ex.id;
    if (!ex) { id = "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); const main = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], p = it.name.split(" ");
      out.swimmers.push({ id, coach_id: coachId(main), program: camp.program, name: it.name, first_name: p[0], family_name: p.slice(1).join(" ") || null, dob: it.dob || null, level: it.level, sessions: [], active: false, reg_status: camp.name + " Only", is_new: it.isNew });
      if (it.phones.length) out.contacts.push({ swimmer_id: id, phones: it.phones }); }
    const b = { id: `${camp.id}|${id}`, camp_id: camp.id, swimmer_id: id, sessions: it.sessions, status: it.status || null, note: it.note || null, paid: it.paid };
    const o = have[id], sig = x => JSON.stringify([(x.sessions || []).map(s => [s.week, s.day, s.time, s.coach, s.lane || ""]), x.status || "", x.note || "", x.paid ?? null]);
    if (!o) { out.bookings.push(b); out.added.push(it.name + (ex ? "" : " (new swimmer)")); } else if (sig(o) !== sig(b)) { out.bookings.push(b); out.changed.push(it.name); } else out.same++;
  });
  return out;
}

const coachIdOf = name => { const V = X(), n = V.norm(name); return V.allCoachIds().find(id => V.norm(V.coachName(id)) === n) || null; };
const saveRows = async rows => { const V = X(), now = new Date().toISOString(); return V.sb.from("acad_camp_bookings").upsert(rows.map(r => ({ ...r, updated_at: now, updated_by: V.S.me.id }))); };

async function importSheet(pv, aoa, file){
  const V = X(), esc = V.esc, camp = V.currentCamp();
  if (!camp) { pv.innerHTML = `<p class="note" style="color:#b4231f;font-weight:600">This is a camp workbook, but no camp is set up for ${esc(PROGS[V.S.program].name)}. Nothing was changed.</p>`; return; }
  pv.innerHTML = `<p class="note">Comparing with the app…</p>`;
  const [s, b] = await Promise.all([V.allRows(() => V.sb.from("acad_swimmers").select("id,name,dob,level").eq("program", camp.program)), V.allRows(() => V.sb.from("acad_camp_bookings").select("*").eq("camp_id", camp.id))]);
  if (s.error || b.error) { pv.innerHTML = `<p class="note">Couldn't compare with the app – try again.</p>`; return; }
  const have = {}; b.data.forEach(x => { have[x.swimmer_id] = x; });
  const r = read(aoa, camp), p = match(r.items, s.data, have, camp, coachIdOf, r.warn);
  const list = (t, a, open) => a.length ? `<details ${open ? "open" : ""}><summary class="note" style="cursor:pointer">${t} (${a.length})</summary>${a.map(x => `<p class="note" style="margin:2px 0">• ${esc(x)}</p>`).join("")}</details>` : "";
  pv.innerHTML = `<div class="box" style="--c:var(--mint);margin-top:12px"><h3>${esc(camp.name)} workbook</h3><p class="note" style="margin:0">This goes into the camp only – the term register, term schedules and Active status stay as they are.</p></div>
    <div class="kpis" style="grid-template-columns:repeat(4,1fr);margin:12px 0 8px"><div class="kpi"><b>${p.added.length}</b><span>New bookings</span></div><div class="kpi"><b>${p.changed.length}</b><span>Updated</span></div><div class="kpi"><b>${p.same}</b><span>No change</span></div><div class="kpi"><b>${p.skip.length}</b><span>Skipped rows</span></div></div>
    ${list("Skipped", p.skip, true)}${list("Check these", p.warn, true)}${list("New bookings", p.added)}${list("Updated", p.changed)}${list("No class time yet", p.noTime)}
    <button class="btn primary" id="cpApply" style="margin-top:10px" ${p.bookings.length ? "" : "disabled"}>${p.bookings.length ? "Apply to camp" : "Nothing to change"}</button><div id="cpMsg"></div>`;
  pv.querySelector("#cpApply").onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Saving…";
    for (const [t, rows] of [["acad_swimmers", p.swimmers], ["acad_contacts", p.contacts]]) { if (!rows.length) continue; const { error } = await V.sb.from(t).upsert(rows);
      if (error) { btn.disabled = false; btn.textContent = "Apply to camp"; pv.querySelector("#cpMsg").innerHTML = `<p class="note" style="color:#b4231f;font-weight:600">Not saved – ${esc(error.message)}</p>`; return; } }
    const { error } = await saveRows(p.bookings);
    if (error) { btn.disabled = false; btn.textContent = "Apply to camp"; pv.querySelector("#cpMsg").innerHTML = `<p class="note" style="color:#b4231f;font-weight:600">Not saved – ${esc(error.message)}</p>`; return; }
    await V.loadBase(); V.render(); btn.textContent = "Saved ✓"; V.toast(`${camp.name}: ${p.added.length} added, ${p.changed.length} updated`);
  };
}

/* Camp box on the swimmer profile, and the booking editor (management) */
function box(id){
  const V = X(), esc = V.esc, camp = V.currentCamp(), b = camp && V.S.camps[camp.id] && V.S.camps[camp.id][id]; if (!camp || (!b && !V.mgmt())) return "";
  const ses = b ? b.sessions || [] : [];
  return `<div class="box" style="--c:var(--sky)"><h3>${esc(camp.name)} ${b && b.status ? `<small>${esc(b.status)}</small>` : ""}</h3>
    ${camp.weeks.map((w, i) => { const s = ses.filter(x => x.week === w); return `<div class="as"><span class="note" style="flex:0 0 120px;margin:0">Week ${i + 1} · ${esc(V.weekLabel(w))}</span><span>${s.length ? s.map(x => `${esc(x.day)} ${esc(V.fmtTime(x.time))} ${esc(x.coach)}${x.lane ? " · " + esc(x.lane) : ""}`).join("<br>") : "Not booked"}</span></div>`; }).join("")}
    ${V.mgmt() && b && b.note ? `<p class="note">${esc(b.note)}</p>` : ""}${V.mgmt() ? `<button class="btn" id="pfCamp" style="margin-top:10px">${b ? "Edit camp booking" : "Book into the camp"}</button>` : ""}</div>`;
}
function edit(id, name, done){
  const V = X(), esc = V.esc, camp = V.currentCamp(); if (!camp || !V.mgmt()) return;
  const b = (V.S.camps[camp.id] || {})[id] || { sessions: [] }, coaches = V.allCoachIds().map(c => V.coachName(c).replace(/^coach\s+/i, "").trim()).filter(n => !/^unassigned$/i.test(n)).sort();
  V.openSheet(`${V.head(camp.name, name)}<div class="sh-body">${camp.weeks.map((w, i) => `<div class="box"><h3>Week ${i + 1} <small>${esc(V.weekLabel(w))}</small></h3>${camp.days.map(d => { const s = (b.sessions || []).find(x => x.week === w && x.day === d) || {}, k = `${w}|${d}`;
      return `<div class="as" style="flex-wrap:wrap"><b style="width:40px">${d}</b><input class="inp" data-ct="${k}" placeholder="Time e.g. 4:15 pm" value="${esc(s.time || "")}" style="width:140px"><select class="inp" data-cc="${k}" style="width:150px"><option value="">Coach</option>${coaches.map(c => `<option ${V.norm(c) === V.norm(s.coach || "") ? "selected" : ""}>${esc(c)}</option>`).join("")}</select><input class="inp" data-cl="${k}" placeholder="Lane" value="${esc(s.lane || "")}" style="width:80px"></div>`; }).join("")}</div>`).join("")}
    <div class="box"><h3>Status and notes</h3><div class="grid4"><label class="f">Status<input class="inp" id="cpSt" value="${esc(b.status || "Confirmed")}"></label><label class="f">Payment<select class="inp" id="cpPd"><option value="">Not set</option><option value="1" ${b.paid === true ? "selected" : ""}>Paid</option><option value="0" ${b.paid === false ? "selected" : ""}>Not paid</option></select></label></div>
      <label class="f" style="margin-top:10px">Notes<textarea class="inp" id="cpNt" rows="2">${esc(b.note || "")}</textarea></label></div></div>
    <div class="sh-foot"><span class="note" id="cpErr" style="margin:0">Leave a day empty if they don't swim that day.</span><span class="sp"></span><button class="btn primary" id="cpSave">Save camp booking</button></div>`);
  const sh = document.querySelector("#layer .sheet"), q = s => sh.querySelector(s);
  q("#cpSave").onclick = async e => {
    const ses = [], err = q("#cpErr");
    for (const w of camp.weeks) for (const d of camp.days) { const k = `${w}|${d}`, t = q(`[data-ct="${k}"]`).value.trim(), c = q(`[data-cc="${k}"]`).value, l = q(`[data-cl="${k}"]`).value.trim();
      if (!t && !c) continue; if (!t || !c) { err.textContent = `${d}: add both a time and a coach`; return; } const time = tm(t); if (!time || !/am|pm/i.test(t)) { err.textContent = `${d}: write times like 4:15 pm`; return; }
      ses.push({ week: w, day: d, time, coach: c, lane: l }); }
    const btn = e.currentTarget; btn.disabled = true; const pd = q("#cpPd").value;
    const { error } = await saveRows([{ id: `${camp.id}|${id}`, camp_id: camp.id, swimmer_id: id, sessions: ses, status: q("#cpSt").value.trim() || null, note: q("#cpNt").value.trim() || null, paid: pd === "" ? null : pd === "1" }]);
    if (error) { btn.disabled = false; err.textContent = "Not saved – " + error.message; return; }
    await V.loadBase(); V.render(); V.closeSheet(); V.toast("Camp booking saved"); if (done) done(); };
}
const api = { isCamp, read, match, daysFrom, importSheet, box, edit };
if (typeof module !== "undefined") module.exports = api; else window.VXW = api;
})();
