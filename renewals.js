/* Renewals (management): who hasn't renewed or paid for the new term. Marks are kept per term in acad_renewals. Uses window.VX. */
(() => {
const X = () => window.VX;
const N = { term: "", f: "due", q: "", all: false, rows: null, marks: {}, key: "", ref: null, at: 0, loading: false, err: "", hold: new Set() };
const LEFT = /expir|finish|complet|cancel|remov|transf|move|refund|stop|camp|trial|^ns$/i, FREE = /^(staff|complimentary)$/i;
const PAGE = 100;
const GROUPS = [["due", "Not renewed"], ["unpaid", "Renewed, not paid"], ["ok", "Renewed and paid"], ["no", "Not coming"], ["old", "Expired earlier"]];

/* ---------- terms ---------- */
const termNo = s => { const m = String(s || "").match(/term\s*(\d+)/i); return m ? +m[1] : 0; };
const termYear = s => { const m = String(s || "").match(/\b(20\d\d)\b/); return m ? +m[1] : 0; };
/* Same key when the term is renamed from "Term 2" to "Term 2 2027" */
const termKey = t => { const n = termNo(t.name), y = String(t.start || "").slice(0, 4) || termYear(t.name) || ""; return n ? `${y}-T${n}` : String(t.name || "").trim().toLowerCase(); };
function sameTerm(name, t){
  const n = termNo(name); if (!n) return !!name && String(name).trim().toLowerCase() === String(t.name || "").trim().toLowerCase();
  const y = termYear(name), ty = +String(t.start || "").slice(0, 4) || termYear(t.name);
  return n === termNo(t.name) && (!y || !ty || y === ty || y === ty - 1); // some sheets use the year the season started
}
const terms = (base, next) => [base, next].filter(t => t && t.name && t.start);
/* The coming term from 30 days before the current one ends, otherwise the current term */
function defaultTerm(base, next, today){
  const l = terms(base, next); if (l.length < 2) return l[0] || null;
  if (next.start <= today || !base.end) return next.start <= today ? next : base;
  const d = new Date(base.end + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 30);
  return today >= d.toISOString().slice(0, 10) ? next : base;
}

/* ---------- who counts as what ---------- */
/* prev = the term before t (or null). Returns null when the swimmer doesn't belong in the list. */
function classify(r, mark, t, prev){
  const m = mark || {}, st = String(r.reg_status || "").trim(), active = r.active !== false, since = prev && prev.end ? prev.end : t.start;
  const marked = !!(m.status || m.paid != null);
  const left = !active && !LEFT.test(st) && !!prev && String(r.updated_at || "").slice(0, 10) > since; // taken off the register since last term ended
  const old = !active && r.program !== "kids" && /^expired$/i.test(st);
  if (!active && !left && !old && !marked) return null;
  const isNew = active && !!prev && String(r.created_at || "").slice(0, 10) > since;
  const inTerm = active && sameTerm(r.term, t), free = FREE.test(st);
  const fromReg = inTerm || isNew, paid = m.paid != null ? m.paid : fromReg ? r.paid ?? null : null;
  const renewed = m.status === "renewed" || (m.status !== "not_coming" && (paid === true || isNew || (inTerm && !/^tbc$/i.test(st))));
  const group = m.status === "not_coming" ? "no" : renewed ? (paid === true || free ? "ok" : "unpaid") : old && !marked ? "old" : "due";
  const bal = r.extra ? parseFloat(String(r.extra.bal ?? "").replace(/[^\d.-]/g, "")) : NaN;
  return { group, renewed, paid, free, isNew, left, auto: renewed && m.status !== "renewed", autoPaid: m.paid == null && paid != null, owes: bal > 0 ? bal : 0, note: m.note || "", status: st };
}

/* ---------- data ---------- */
const picked = () => { const S = X().S, l = terms(S.baseTerm, S.nextTerm); return l.find(t => termKey(t) === N.term) || defaultTerm(S.baseTerm, S.nextTerm, X().iso(new Date())); };
const before = t => { const b = X().S.baseTerm; return b && t !== b && b.start < t.start ? b : null; };
async function load(){
  const V = X(), t = picked(); if (!t) return; const key = V.S.program + "|" + termKey(t);
  if (N.loading || (N.key === key && N.ref === V.S.allKids && Date.now() - N.at < 60000)) return;
  if (N.key !== key) { N.rows = null; N.hold.clear(); }
  N.loading = true; N.key = key; N.ref = V.S.allKids;
  let a, b; try { [a, b] = await Promise.all([
    V.allRows(() => V.sb.from("acad_swimmers").select("id,coach_id,name,dob,age,level,sessions,active,term,paid,program,reg_status,created_at,updated_at,extra").eq("program", V.S.program)),
    V.allRows(() => V.sb.from("acad_renewals").select("*").eq("term_key", termKey(t)), "swimmer_id")]); } catch (e) { a = { error: e }; b = {}; }
  N.loading = false; N.at = Date.now();
  const e = a.error || b.error; N.err = e ? e.message || "check your connection" : "";
  if (!e) { N.rows = a.data; N.marks = {}; b.data.forEach(m => { N.marks[m.swimmer_id] = m; }); }
  if (V.S.view === "renewals") V.render();
}
async function save(id, patch){
  const V = X(), t = picked(), old = N.marks[id], o = old || {};
  const row = { term_key: termKey(t), swimmer_id: id, term_name: t.name, status: o.status ?? null, paid: o.paid ?? null, note: o.note ?? null, ...patch, updated_at: new Date().toISOString(), updated_by: V.S.me.id };
  N.marks[id] = row; N.hold.add(id); V.render();
  const { error } = await V.sb.from("acad_renewals").upsert(row, { onConflict: "term_key,swimmer_id" });
  if (!error) return true;
  if (old) N.marks[id] = old; else delete N.marks[id];
  V.toast("Not saved – " + error.message); V.render(); return false;
}
function list(){
  const V = X(), t = picked(), prev = before(t), cs = V.S.coachSel;
  return (N.rows || []).map(r => ({ r, s: classify(r, N.marks[r.id], t, prev) })).filter(x => x.s && (cs === "all" || V.teaches({ cid: x.r.coach_id, sessions: x.r.sessions || [] }, cs)))
    .sort((a, b) => a.r.name.localeCompare(b.r.name));
}
const phonesOf = r => (X().S.phones || {})[r.id] || [];
const daysOf = r => X().groupOf({ sessions: r.sessions || [] });
const shown = L => { const V = X(), q = V.norm(N.q), dg = N.q.replace(/\D/g, ""); return L.filter(x => (x.s.group === N.f || N.hold.has(x.r.id)) && (!q || V.norm(x.r.name).includes(q) || (dg.length > 3 && phonesOf(x.r).some(p => p.includes(dg))))); };

/* ---------- screen ---------- */
function render(){
  const V = X(), esc = V.esc, el = document.getElementById("vRenew"); if (!el || !V.mgmt()) return;
  const t = picked();
  if (!t) { el.innerHTML = `<div class="list"><div class="empty"><b>No term is set yet</b>Add the term name and dates in Admin settings → Term.</div></div>`; return; }
  load();
  const ts = terms(V.S.baseTerm, V.S.nextTerm), head = `<div class="bar"><div><h1>Renewals</h1><div class="sub">Who hasn't renewed or paid for ${esc(t.name)} · starts ${esc(V.fromIso(t.start).getDate() + " " + V.MON[V.fromIso(t.start).getMonth()] + " " + t.start.slice(0, 4))}</div></div>
    <div class="tools">${ts.length > 1 ? `<select class="sel" id="rnTerm" aria-label="Term">${ts.map(x => `<option value="${esc(termKey(x))}" ${x === t ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : ""}<button class="btn dark" id="rnXls">Download Excel</button></div></div>`;
  if (!N.rows) { el.innerHTML = head + `<div class="list"><div class="empty">${N.err ? `<b>Couldn't load renewals</b>${esc(N.err)}` : "Loading…"}</div></div>`; wire(el); return; }
  const L = list(), n = {}; L.forEach(x => { n[x.s.group] = (n[x.s.group] || 0) + 1; });
  const G = GROUPS.filter(([k]) => k !== "old" || n.old); if (!G.some(([k]) => k === N.f)) N.f = "due";
  const F = shown(L), P = N.all ? F : F.slice(0, PAGE);
  const foc = document.activeElement && document.activeElement.id === "rnQ" ? document.activeElement.selectionStart : null;
  el.innerHTML = head + `<div class="kpis">${GROUPS.slice(0, 4).map(([k, l]) => `<div class="kpi"><b>${n[k] || 0}</b><span>${l}</span></div>`).join("")}</div>
    <div class="bar filters"><div class="seg days-seg" role="group" aria-label="Show">${G.map(([k, l]) => `<button data-rf="${k}" aria-pressed="${N.f === k}">${l} (${n[k] || 0})</button>`).join("")}</div>
      <input class="inp srch" id="rnQ" type="search" placeholder="Search name or mobile" aria-label="Search name or mobile" value="${esc(N.q)}"></div>
    ${P.length ? `<div class="ov"><table><thead><tr><th>Swimmer</th><th>Coach</th><th>Mobile</th><th>Renewal</th><th>Payment</th><th>Note</th></tr></thead><tbody>${P.map(row).join("")}</tbody></table></div>` : `<div class="list"><div class="empty"><b>${N.q ? "No match" : "Nobody here"}</b>${N.q ? "Try another name or number, or look in the other groups." : "No swimmers in this group."}</div></div>`}
    ${F.length > P.length ? `<button class="btn" id="rnAll" style="margin-top:10px">Show all ${F.length}</button>` : ""}
    <p class="note">A swimmer counts as renewed when you mark them here, when they are registered new, or when the kids' register for ${esc(t.name)} is uploaded with the term in its file name (like “TERM 2 2027.xlsx”). Payments from an earlier term don't count. Staff and complimentary swimmers don't need a payment.</p>`;
  wire(el);
  if (foc != null) { const q = el.querySelector("#rnQ"); q.focus(); try { q.setSelectionRange(foc, foc); } catch {} }
}
function row({ r, s }){
  const V = X(), esc = V.esc, id = esc(r.id), ph = phonesOf(r), L = LEVELS[r.level - 1] || {}, m = N.marks[r.id] || {};
  const seg = (k, opts, v, lbl) => `<div class="seg" role="group" aria-label="${lbl}: ${esc(r.name)}">${opts.map(([o, l]) => `<button data-id="${id}" data-k="${k}" data-v="${o}" aria-pressed="${v === o}">${l}</button>`).join("")}</div>`;
  const tags = [s.isNew && "New", s.left && "Marked as left", /^(freeze|tbc|hold|staff|complimentary|pregnant)$/i.test(s.status) && s.status, s.owes && `Balance due ${s.owes} in the register`].filter(Boolean);
  return `<tr><td><span style="display:block"><button class="lnk" data-open="${esc(r.coach_id + "/" + r.id)}" style="border:0;background:none;padding:0;font:inherit;font-weight:600;color:inherit;text-align:left;cursor:pointer">${esc(r.name)}</button>
      <small class="note" style="display:block;margin:0">${esc([L.short, daysOf(r)].filter(Boolean).join(" · "))}</small>${tags.map(x => `<span class="pill todo" style="display:inline-block;margin:3px 4px 0 0;font-size:11px;padding:2px 8px">${esc(x)}</span>`).join("")}</span></td>
    <td>${esc(V.coachName(r.coach_id).replace(/^coach\s+/i, ""))}</td><td>${ph.map(p => `<a href="tel:${esc(p)}">${esc(p)}</a>`).join("<br>")}</td>
    <td>${seg("status", [["renewed", "Renewed"], ["not_coming", "Not coming"]], m.status === "not_coming" ? "not_coming" : s.renewed ? "renewed" : "", "Renewal")}</td>
    <td>${s.free && s.paid == null ? `<span class="note" style="margin:0">Not needed</span>` : seg("paid", [["1", "Paid"], ["0", "Not paid"]], s.paid === true ? "1" : s.paid === false ? "0" : "", "Payment")}</td>
    <td><button class="btn" data-note="${id}" style="padding:6px 10px;font-size:13px;max-width:180px;white-space:normal;text-align:left">${s.note ? esc(s.note) : "Add note"}</button></td></tr>`;
}
function tap(b){
  const V = X(), id = b.dataset.id, k = b.dataset.k, v = b.dataset.v, m = N.marks[id] || {}, on = b.getAttribute("aria-pressed") === "true";
  if (k === "status") {
    if (on && m.status !== v) return V.toast("This comes from the register or the payment");
    return save(id, { status: on ? null : v });
  }
  const p = v === "1";
  if (on && m.paid !== p) return V.toast("This comes from the register");
  save(id, on ? { paid: null } : p ? { paid: true, status: "renewed" } : { paid: false });
}
function noteSheet(id){
  const V = X(), r = N.rows.find(x => x.id === id); if (!r) return;
  V.openSheet(`${V.head("Renewal note", r.name)}<div class="sh-body"><label class="f">Note<textarea class="inp" id="rnNote" rows="3" placeholder="e.g. Will pay on 5 January">${V.esc((N.marks[id] || {}).note || "")}</textarea></label></div>
    <div class="sh-foot"><span class="sp"></span><button class="btn primary" id="rnSave">Save note</button></div>`, true);
  document.getElementById("rnSave").onclick = async e => { const b = e.currentTarget; b.disabled = true; if (await save(id, { note: document.getElementById("rnNote").value.trim() || null })) { V.closeSheet(); V.toast("Note saved"); } else b.disabled = false; };
}
function exportXls(){
  const V = X(); if (!window.XLSX || !N.rows) return V.toast("Not ready yet");
  const t = picked(), g = GROUPS.find(x => x[0] === N.f)[1], F = shown(list()).filter(x => x.s.group === N.f);
  const aoa = [["Swimmer", "Level", "Coach", "Days", "Mobile 1", "Mobile 2", "Register status", "Renewal", "Payment", "Note"]].concat(F.map(({ r, s }) => { const p = phonesOf(r);
    return [r.name, (LEVELS[r.level - 1] || {}).short || "", V.coachName(r.coach_id), daysOf(r), p[0] || "", p[1] || "", s.status, s.group === "no" ? "Not coming" : s.renewed ? "Renewed" : "Not renewed", s.paid === true ? "Paid" : s.paid === false ? "Not paid" : s.free ? "Not needed" : "Not recorded", s.note]; }));
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = [28, 8, 18, 34, 13, 13, 14, 13, 13, 34].map(w => ({ wch: w })); ws["!autofilter"] = { ref: ws["!ref"] };
  XLSX.utils.book_append_sheet(wb, ws, g.slice(0, 30));
  V.deliver(`Vortex ${PROGS[V.S.program].name} – ${t.name} – ${g} – ${V.iso(new Date())}.xlsx`, new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })]));
}
function wire(el){
  const V = X(), q = s => el.querySelector(s), reset = () => { N.hold.clear(); N.all = false; };
  if (q("#rnTerm")) q("#rnTerm").onchange = e => { N.term = e.target.value; reset(); V.render(); };
  if (q("#rnXls")) q("#rnXls").onclick = exportXls;
  if (q("#rnAll")) q("#rnAll").onclick = () => { N.all = true; V.render(); };
  if (q("#rnQ")) q("#rnQ").oninput = e => { N.q = e.target.value; reset(); V.render(); };
  el.querySelectorAll("[data-rf]").forEach(b => b.onclick = () => { N.f = b.dataset.rf; reset(); V.render(); });
  el.querySelectorAll("[data-k]").forEach(b => b.onclick = () => tap(b));
  el.querySelectorAll("[data-note]").forEach(b => b.onclick = () => noteSheet(b.dataset.note));
  el.querySelectorAll("[data-open]").forEach(b => b.onclick = () => window.VXP && VXP.open(b.dataset.open));
}
const api = { render, classify, sameTerm, termKey, defaultTerm };
if (typeof module !== "undefined") module.exports = api; else window.VXRN = api;
})();
