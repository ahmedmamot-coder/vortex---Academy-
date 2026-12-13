/* Coach ranking (management): approved level-ups per coach, level-up rate, average time per level, supervisor score per term. Uses window.VX. */
(() => {
const X = () => window.VX;
const R = { prog: "all", period: "all", rows: null, loading: false, key: "", scores: null, first: null, sort: "lu" };
const PROGS = [["all", "All programs"], ["kids", "Kids"], ["ladies", "Ladies"], ["men", "Male adults"]];
const PERIODS = [["all", "Since the app started"], ["term", "This term"], ["month", "This month"], ["3m", "Last 3 months"], ["year", "This year"]];
const CRIT = [["plans", "Lesson plans & reports on time"], ["punct", "Punctuality & attendance"], ["safety", "Safety & pool supervision"], ["teach", "Teaching quality & drills"], ["parents", "Parent communication"]];
const W = { lu: 30, rate: 30, speed: 20, sup: 20 };
const MIN_GROUP = 15, MIN_SPEED = 5;
const pad = n => String(n).padStart(2, "0");
const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
const lvShort = n => n === 0 ? "Pre-Team" : (typeof LEVELS !== "undefined" && LEVELS[n - 1] ? LEVELS[n - 1].short : "L" + n);
const fmtD = s => { const d = new Date(s); return `${d.getDate()} ${X().MON[d.getMonth()]} ${d.getFullYear()}`; };

function fromDate(){
  const n = new Date();
  if (R.period === "term") { const t = X().S.term || {}; return t.start ? new Date(t.start + "T00:00:00") : new Date(n.getFullYear(), 0, 1); }
  if (R.period === "month") return new Date(n.getFullYear(), n.getMonth(), 1);
  if (R.period === "3m") return new Date(n.getFullYear(), n.getMonth() - 2, 1);
  if (R.period === "year") return new Date(n.getFullYear(), 0, 1);
  return null;
}
async function load(force){
  const V = X(), key = R.period; if (!force && (R.loading || R.key === key)) return;
  R.loading = true; R.key = key;
  const f = fromDate();
  let a, b, c; try { [a, b, c] = await Promise.all([
    V.sb.rpc("acad_coach_ranking", { p_from: f ? f.toISOString() : null, p_to: null }),
    (() => { let q = V.sb.from("acad_coach_scores").select("*"); if (f) q = q.or(`term_end.gte.${monthKey(f)},term_end.is.null`); return q; })(),
    R.first ? Promise.resolve(null) : V.sb.from("acad_levelups").select("created_at").order("created_at", { ascending: true }).limit(1)
  ]); } catch (e) { a = { error: e }; b = { data: [] }; c = null; }
  R.loading = false;
  if (!a) a = { error: { message: "no answer" } };
  if (a.error) { R.rows = []; V.toast("Couldn't load ranking – " + a.error.message); }
  else R.rows = a.data || [];
  R.scores = b.error ? [] : (b.data || []);
  if (c && c.data && c.data[0]) R.first = c.data[0].created_at;
  V.render();
}

/* combine rows per coach for the selected program and compute the index */
function table(){
  const V = X(), by = {};
  const live = {}; (R.rows || []).forEach(r => { if (r.approved || r.declined || r.pending) live[r.program] = true; });
  (R.rows || []).filter(r => r.coach_id !== "p-unassigned" && (R.prog === "all" || r.program === R.prog)).forEach(r => {
    const o = by[r.coach_id] = by[r.coach_id] || { id: r.coach_id, a: 0, d: 0, p: 0, sw: 0, dayW: 0, dayN: 0, lv: {} };
    o.a += r.approved; o.d += r.declined; o.p += r.pending; if (R.prog !== "all" || live[r.program]) o.sw += r.swimmers;
    if (r.avg_days != null && r.approved) { o.dayW += +r.avg_days * r.approved; o.dayN += r.approved; }
    Object.entries(r.by_level || {}).forEach(([k, n]) => { o.lv[k] = (o.lv[k] || 0) + n; });
  });
  const sc = {}; (R.scores || []).forEach(s => { (sc[s.coach_id] = sc[s.coach_id] || []).push(+s.score); });
  const list = Object.values(by).filter(o => o.sw || o.a || o.p || o.d).map(o => {
    o.days = o.dayN ? o.dayW / o.dayN : null; o.weeks = o.days != null ? o.days / 7 : null;
    o.rate = o.a / Math.max(o.sw, MIN_GROUP);
    o.pass = o.a + o.d ? o.a / (o.a + o.d) : null;
    o.sup = sc[o.id] ? sc[o.id].reduce((x, y) => x + y, 0) / sc[o.id].length : null;
    o.name = V.coachName(o.id); return o;
  });
  const maxA = Math.max(0, ...list.map(o => o.a)), maxR = Math.max(0, ...list.map(o => o.rate));
  const fast = list.filter(o => o.a >= MIN_SPEED && o.days > 0).map(o => o.days), minD = fast.length ? Math.min(...fast) : null;
  list.forEach(o => {
    const parts = [];
    if (maxA) parts.push([W.lu, o.a / maxA]);
    if (maxR) parts.push([W.rate, o.rate / maxR]);
    if (minD && o.a >= MIN_SPEED && o.days > 0) parts.push([W.speed, minD / o.days]);
    if (o.sup != null) parts.push([W.sup, (o.sup - 1) / 4]);
    const w = parts.reduce((s, p) => s + p[0], 0);
    o.index = w && o.a ? Math.round(parts.reduce((s, p) => s + p[0] * p[1], 0) / w * 100) : 0;
  });
  const key = { index: o => -o.index, lu: o => -o.a, rate: o => -o.rate, speed: o => o.weeks == null ? 1e9 : o.weeks, sup: o => o.sup == null ? 9 : -o.sup };
  list.sort((x, y) => key[R.sort](x) - key[R.sort](y) || y.a - x.a || y.index - x.index || x.name.localeCompare(y.name));
  return list;
}

function render(el){
  const V = X(), esc = V.esc; if (!el) return; load();
  const opt = (arr, v) => arr.map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${t}</option>`).join("");
  let html = `<div class="bar filters"><select class="sel" id="rkProg">${opt(PROGS, R.prog)}</select><select class="sel" id="rkPer">${opt(PERIODS, R.period)}</select>
    <div class="tools"><button class="btn" id="rkScore">★ Supervisor scores</button><button class="btn dark" id="rkXls">Download Excel</button></div></div>`;
  if (!R.rows || R.loading) { el.innerHTML = html + `<div class="list"><div class="empty">Loading…</div></div>`; wire(el); return; }
  const L = table(), tot = L.reduce((s, o) => s + o.a, 0), pend = L.reduce((s, o) => s + o.p, 0), top = L.find(o => o.a);
  const wk = L.filter(o => o.weeks != null), avgW = wk.length ? wk.reduce((s, o) => s + o.weeks * o.a, 0) / wk.reduce((s, o) => s + o.a, 0) : null;
  html += `<div class="kpis"><div class="kpi"><b>${tot}</b><span>Approved level-ups</span></div><div class="kpi"><b>${top ? esc(top.name.replace(/^coach\s+/i, "")) : "–"}</b><span>Top coach</span></div>
    <div class="kpi"><b>${avgW != null ? avgW.toFixed(1) : "–"}</b><span>Avg weeks per level</span></div><div class="kpi"><b>${pend}</b><span>Waiting for approval</span></div></div>`;
  if (!L.length || !tot) html += `<div class="list"><div class="empty"><b>No approved level-ups ${R.prog === "all" ? "" : "for this program "}in this period</b>Level-ups count here once a supervisor or admin approves the coach's form.</div></div>`;
  if (L.length) {
    const th = (k, t) => `<th><button class="lnk" data-sort="${k}" style="border:0;background:none;font:inherit;color:${R.sort === k ? "var(--ink)" : "inherit"};cursor:pointer">${t}${R.sort === k ? " ▾" : ""}</button></th>`;
    html += `<div class="ov"><table><thead><tr><th>#</th><th style="text-align:left">Coach</th>${th("lu", "Approved level-ups")}${th("index", "Score /100")}<th>Swimmers</th>${th("rate", "Level-up rate")}${th("speed", "Avg weeks / level")}<th>Pass rate</th>${th("sup", "Supervisor /5")}<th style="text-align:left">Levels passed</th></tr></thead><tbody>
      ${L.map((o, i) => { const lv = Object.entries(o.lv).sort((a, b) => (+a[0] || 99) - (+b[0] || 99)).map(([k, n]) => `${esc(lvShort(+k))} ×${n}`).join(" · ");
        const medal = (R.sort === "index" || R.sort === "lu") && o.a ? ["🥇", "🥈", "🥉"][i] || i + 1 : i + 1;
        return `<tr><td>${medal}</td><td style="text-align:left"><b>${esc(o.name)}</b>${o.p ? `<br><small class="note">${o.p} waiting</small>` : ""}</td>
        <td><b>${o.a}</b></td><td><span class="c ${o.index >= 70 ? "f" : o.index >= 40 ? "p" : "z"}">${o.a ? o.index : "–"}</span></td><td>${o.sw}</td>
        <td>${Math.round(o.rate * 100)}%</td><td>${o.weeks != null ? o.weeks.toFixed(1) : "–"}${o.a && o.a < MIN_SPEED ? "<sup>*</sup>" : ""}</td><td>${o.pass != null ? Math.round(o.pass * 100) + "%" : "–"}</td>
        <td>${o.sup != null ? o.sup.toFixed(1) : "–"}</td><td style="text-align:left;font-size:12px">${lv || "–"}</td></tr>`; }).join("")}
      </tbody></table></div>
      <p class="note">Ranked by approved level-ups (ties go to the higher score). Tap a column title to rank by score, rate, speed or supervisor score instead. Counting approved level-ups${R.period === "all" && R.first ? ` since ${esc(fmtD(R.first))} (first form in the app)` : ""}. Score = level-ups ${W.lu}% + level-up rate ${W.lu}% + speed ${W.speed}% + supervisor score ${W.sup}%, each compared with the best coach; parts with no data are left out.
      Level-up rate = level-ups ÷ active swimmers (groups under ${MIN_GROUP} count as ${MIN_GROUP}; in All programs, only programs that already use level-up forms are counted). Weeks per level are measured from the swimmer's previous level change or start date. * fewer than ${MIN_SPEED} level-ups, not used for speed. Pass rate = approved ÷ (approved + declined).</p>`;
  }
  el.innerHTML = html; wire(el);
}
function wire(el){
  const V = X();
  const p = el.querySelector("#rkProg"); if (p) p.onchange = () => { R.prog = p.value; V.render(); };
  const q = el.querySelector("#rkPer"); if (q) q.onchange = () => { R.period = q.value; R.rows = null; load(true); V.render(); };
  el.querySelectorAll("[data-sort]").forEach(b => b.onclick = () => { R.sort = b.dataset.sort; V.render(); });
  const s = el.querySelector("#rkScore"); if (s) s.onclick = () => scoreSheet(null);
  const x = el.querySelector("#rkXls"); if (x) x.onclick = exportXls;
}

/* ---------- supervisor score per term ---------- */
function curTerm(){ const t = X().S.term || {}; return t.name ? { name: t.name, start: t.start || null, end: t.end || null } : { name: "Term " + new Date().getFullYear(), start: null, end: null, missing: true }; }
async function scoreSheet(termName){
  const V = X(), esc = V.esc, cur = curTerm();
  const all = await V.sb.from("acad_coach_scores").select("term,term_start,term_end");
  if (all.error) return V.toast(all.error.message);
  const terms = {}; terms[cur.name] = cur; (all.data || []).forEach(r => { if (!terms[r.term]) terms[r.term] = { name: r.term, start: r.term_start, end: r.term_end }; });
  const term = terms[termName || cur.name] || cur;
  const { data, error } = await V.sb.from("acad_coach_scores").select("*").eq("term", term.name);
  if (error) return V.toast(error.message);
  const have = {}; (data || []).forEach(r => { have[r.coach_id] = r; });
  const ids = V.allCoachIds().filter(id => id !== "p-unassigned").sort((a, b) => V.coachName(a).localeCompare(V.coachName(b)));
  const list = Object.values(terms).sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")) || b.name.localeCompare(a.name));
  const stars = (cid, k, v) => `<div class="seg" role="group" aria-label="${esc(k)}">${[1, 2, 3, 4, 5].map(n => `<button data-c="${esc(cid)}" data-k="${k}" data-v="${n}" aria-pressed="${v === n}">${n}</button>`).join("")}</div>`;
  V.openSheet(`${V.head("Supervisor scores", `Rating per term · ${term.name}`)}<div class="sh-body">
    ${list.length > 1 ? `<label class="f" style="margin:0">Term<select class="sel" id="scTerm" style="max-width:none">${list.map(t => `<option value="${esc(t.name)}" ${t.name === term.name ? "selected" : ""}>${esc(t.name)}${t.name === cur.name ? " (current)" : ""}</option>`).join("")}</select></label>` : ""}
    ${cur.missing && term.name === cur.name ? `<div class="box" style="--c:#f0b400"><p class="note" style="margin:0">No term is set yet, so these scores are saved as “${esc(cur.name)}”. Set the term name and dates in Admin settings → Term.</p></div>` : ""}
    <p class="note" style="margin:0">Rate each coach once per term. 1 = needs improvement · 3 = meets standard · 5 = excellent. Only coaches you rate are saved; you can come back and change scores any time during the term.</p>
    ${ids.map(cid => { const c = (have[cid] || {}).criteria || {}; return `<div class="box" data-coach="${esc(cid)}"><h3>${esc(V.coachName(cid))} ${have[cid] ? `<small>saved · ${(+have[cid].score).toFixed(1)}/5</small>` : ""}</h3>
      ${CRIT.map(([k, t]) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0"><span style="font-size:13px">${t}</span>${stars(cid, k, c[k])}</div>`).join("")}
      <input class="inp" data-note="${esc(cid)}" placeholder="Note (optional)" value="${esc((have[cid] || {}).note || "")}"></div>`; }).join("")}
  </div><div class="sh-foot"><span class="note" style="margin:0" id="scInfo"></span><span class="sp"></span><button class="btn primary" id="scSave">Save scores</button></div>`);
  const S = {}; ids.forEach(cid => { S[cid] = { ...((have[cid] || {}).criteria || {}) }; });
  const lay = document.getElementById("layer");
  lay.querySelectorAll("[data-v]").forEach(b => b.onclick = () => { const c = b.dataset.c, k = b.dataset.k, v = +b.dataset.v;
    S[c][k] = S[c][k] === v ? undefined : v;
    b.parentNode.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(+x.dataset.v === S[c][k]))); });
  const ts = document.getElementById("scTerm"); if (ts) ts.onchange = () => scoreSheet(ts.value);
  document.getElementById("scSave").onclick = async ev => {
    const btn = ev.currentTarget, rows = [], partial = [];
    ids.forEach(cid => { const c = S[cid], vals = CRIT.map(([k]) => c[k]).filter(v => v), note = lay.querySelector(`[data-note="${CSS.escape(cid)}"]`).value.trim() || null;
      if (!vals.length) return; if (vals.length < CRIT.length) partial.push(V.coachName(cid));
      const crit = {}; CRIT.forEach(([k]) => { if (c[k]) crit[k] = c[k]; });
      rows.push({ coach_id: cid, term: term.name, term_start: term.start || null, term_end: term.end || null, criteria: crit, score: +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2), note, scored_by: V.S.me.id, updated_at: new Date().toISOString() }); });
    if (!rows.length) return V.toast("Rate at least one coach first");
    btn.disabled = true; btn.textContent = "Saving…";
    const { error } = await V.sb.from("acad_coach_scores").upsert(rows, { onConflict: "coach_id,term" });
    if (error) { btn.disabled = false; btn.textContent = "Save scores"; return V.toast("Not saved – " + error.message); }
    V.closeSheet(); R.key = ""; load(true); V.toast(`Saved ${rows.length} coach score${rows.length > 1 ? "s" : ""}${partial.length ? " (some criteria left blank)" : ""} ✓`);
  };
}

/* ---------- Excel export ---------- */
function exportXls(){
  const V = X(); if (!window.XLSX || !R.rows) return V.toast("Not ready yet");
  const per = PERIODS.find(p => p[0] === R.period)[1], wb = XLSX.utils.book_new();
  const save = R.prog;
  PROGS.forEach(([k, t]) => { R.prog = k; const L = table(); if (k !== "all" && !L.some(o => o.a || o.p || o.d)) return;
    const aoa = [[`Vortex Swimming Academy – Coach ranking – ${t} – ${per}`], [`Exported ${fmtD(new Date())}`], [],
      ["Rank", "Coach", "Score /100", "Approved level-ups", "Active swimmers", "Level-up rate %", "Avg weeks per level", "Pass rate %", "Declined", "Waiting", "Supervisor /5", "Levels passed"]];
    L.forEach((o, i) => aoa.push([i + 1, o.name, o.a ? o.index : "", o.a, o.sw, Math.round(o.rate * 100), o.weeks != null ? +o.weeks.toFixed(1) : "", o.pass != null ? Math.round(o.pass * 100) : "", o.d, o.p, o.sup != null ? +o.sup.toFixed(1) : "",
      Object.entries(o.lv).map(([lv, n]) => `${lvShort(+lv)} x${n}`).join(", ")]));
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = [6, 22, 10, 12, 12, 12, 14, 10, 9, 9, 12, 40].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, t.slice(0, 30)); });
  R.prog = save;
  if (R.scores && R.scores.length) {
    const aoa = [["Term", "Coach", "Score /5", ...CRIT.map(c => c[1]), "Note"]];
    R.scores.slice().sort((a, b) => String(a.term_start || "").localeCompare(String(b.term_start || "")) || a.term.localeCompare(b.term)).forEach(s => aoa.push([s.term, V.coachName(s.coach_id), +s.score, ...CRIT.map(([k]) => (s.criteria || {})[k] || ""), s.note || ""]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Supervisor scores");
  }
  XLSX.writeFile(wb, `Vortex coach ranking ${new Date().toISOString().slice(0, 10)}.xlsx`);
}

window.VXK = { render };
})();
