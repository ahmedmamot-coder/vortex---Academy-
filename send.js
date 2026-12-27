/* Send reports to parents on WhatsApp: opens the parent's chat with the report written out, and shares the PDF. Admins only. Uses window.VX. */
(() => {
const X = () => window.VX;
const STAGE = ["Introduced", "Developing", "Consistent", "Mastered"];
const st = document.createElement("style");
st.textContent = `.btn.wa{background:#0B7A43;border-color:#0B7A43;color:#fff;text-decoration:none;justify-content:center}.btn.wa:hover{border-color:#075E33}
.btn.wa svg{width:18px;height:18px;flex:none}.snd{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line)}.snd:first-child{border-top:0}
.snd .nm{flex:1;min-width:0;border:0;background:none;text-align:left;padding:4px 0}.snd .nm b{display:block;font-weight:600;overflow-wrap:anywhere}.snd .nm span{display:block;font-size:12.5px;color:var(--muted)}
.snd .ok{color:#06704F;font-weight:600;font-size:13px;white-space:nowrap}.snd .btn{flex:none}.wrapseg{flex-wrap:wrap;margin-bottom:10px}`;
document.head.appendChild(st);
const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 01-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1121 11.5z"/></svg>`;

/* "7777 1234 / 5555 4321" is two numbers; 8 digits is a Qatar number without its country code */
function numbers(list){
  const out = [];
  (list || []).forEach(p => String(p).split(/[\/,;|\n]+/).forEach(s => {
    const d = s.replace(/\D/g, "").replace(/^00/, "");
    (d.length === 16 && !/^\s*(\+|00)/.test(s) ? [d.slice(0, 8), d.slice(8)] : [d]).forEach(n => {
      const full = n.length === 8 ? "974" + n : n;
      if (full.length >= 10 && full.length <= 15 && !out.includes(full)) out.push(full); });
  }));
  return out;
}
const show = n => n.startsWith("974") && n.length === 11 ? `${n.slice(3, 7)} ${n.slice(7)}` : "+" + n;
const link = (n, text) => `https://wa.me/${n}?text=${encodeURIComponent(text)}`;

function message(kid, r){
  const d = X().reportData(kid, r), L = LEVELS[r.level - 1], first = kid.name.trim().split(/\s+/)[0], adult = (kid.program || "kids") !== "kids";
  const rated = L.skills.map((s, i) => r.skills && r.skills[i] ? `• ${s}: ${STAGE[r.skills[i] - 1]}` : "").filter(Boolean);
  const passed = L.assess.map((s, i) => r.assess && r.assess[i] === 2 ? `• ${s}` : "").filter(Boolean);
  const part = (title, body) => body && String(body).trim() ? `*${title}*\n${String(body).trim()}` : "";
  return [
    `*Vortex Swimming Academy*\n${adult ? `Hello ${first}, here is your swimming report.` : `Hello, here is ${first}'s swimming report.`}`,
    [`Swimmer: ${kid.name}`, `Week: ${d.weekLabel}`, `${L.short}: ${L.name}`, `Coach: ${d.coach.replace(/^Coach\s+/i, "")}`,
      d.attCount ? `Attended: ${d.attCount}${d.attTotal ? ` of ${d.attTotal}` : ""} sessions` : ""].filter(Boolean).join("\n"),
    part("Skills", rated.join("\n")), part("Achieved", passed.join("\n")),
    part("This week's focus", d.focus), part("Next goal", d.goal), part("Try at home", adult ? "" : d.home), part("Coach's comment", d.comment)
  ].filter(Boolean).join("\n\n");
}

/* Saved inside the report itself. Reads the newest copy first so a coach's edit is never overwritten. */
async function mark(kid, week, on){
  const V = X(), id = `${week}__${kid.id}`;
  const { data: row, error } = await V.sb.from("acad_reports").select("*").eq("id", id).maybeSingle();
  if (error || !row) { V.toast("Couldn't save that it was sent – check your connection"); return false; }
  const data = { ...(row.data || {}) };
  if (on) { data.sentAt = Date.now(); data.sentBy = V.S.me.id; } else { delete data.sentAt; delete data.sentBy; }
  const { error: e2 } = await V.sb.from("acad_reports").update({ data }).eq("id", id);
  if (e2) { V.toast("Couldn't save that it was sent – check your connection"); return false; }
  if (V.S.week === week) V.S.reports[`${row.coach_id}/${id}`] = V.toRep({ ...row, data });
  return true;
}
const when = t => { const d = new Date(t); return `${d.getDate()} ${X().MON[d.getMonth()]}`; };

/* ---------- one swimmer ---------- */
async function one(kid, back){
  const V = X(), esc = V.esc, week = V.S.week, r = V.reportOf(kid);
  if (!V.S.me.admin) return;
  if (!r || !r.done) return V.toast("Mark the report done first");
  const L = LEVELS[r.level - 1];
  V.openSheet(`${V.head(`Send ${kid.name}'s report`, `${V.weekLabel(week)} · ${L.short}`, r.level)}<div class="sh-body">
    ${back ? `<button class="btn" id="snBack" style="align-self:flex-start">‹ Back to the list</button>` : ""}
    <div class="box" style="--c:#0B7A43"><h3>WhatsApp message</h3>
      <div id="snNums"><p class="note" style="margin:0">Loading the number…</p></div>
      <label class="f" style="margin-top:10px">Message (you can change it before sending)<textarea class="inp" id="snText" rows="12" dir="auto">${esc(message(kid, r))}</textarea></label>
      <p class="note" id="snState" style="margin:8px 0 0"></p></div>
    <div class="box"><h3>PDF report</h3><p class="note" style="margin:0 0 10px" id="snPdfNote"></p>
      <button class="btn" id="snPdf" disabled>Preparing the PDF…</button></div></div>`, true);
  const q = s => document.querySelector(s), here = q("#snText");
  if (back) q("#snBack").onclick = back;
  const state = () => { const el = q("#snState"); if (!el || q("#snText") !== here) return; const now = V.reportOf(kid) || r;
    el.innerHTML = now.sentAt ? `Marked as sent on ${esc(when(now.sentAt))}. <button class="btn ghost" id="snUndo" style="padding:4px 8px">Not sent</button>` : (r.reviewedAt ? "" : "This report hasn't been reviewed yet.");
    if (q("#snUndo")) q("#snUndo").onclick = async () => { await mark(kid, week, false); state(); }; };
  state();
  V.sb.from("acad_contacts").select("phones").eq("swimmer_id", kid.id).maybeSingle().then(({ data, error }) => {
    const el = q("#snNums"); if (!el || q("#snText") !== here) return; const ns = numbers(data && data.phones);
    el.innerHTML = error ? `<p class="note" style="margin:0">Couldn't load the number – check your connection.</p>` : ns.length ? ns.map((n, i) => `<a class="btn wa" data-n="${n}" href="https://wa.me/${n}" target="_blank" rel="noopener" style="width:100%;margin-bottom:6px">${ICON}Open WhatsApp · ${ns.length > 1 ? `Contact ${i + 1} · ` : ""}${esc(show(n))}</a>`).join("")
      : `<p class="note" style="margin:0">No mobile number is saved for this swimmer. Add it in Profile → Edit registration.</p>`;
    el.querySelectorAll("[data-n]").forEach(a => a.onclick = () => { a.href = link(a.dataset.n, here.value); mark(kid, week, true).then(state); });
  });
  /* The PDF is made before the tap: phones only allow sharing straight after a tap */
  const btn = q("#snPdf"), note = q("#snPdfNote");
  let file; try { file = await V.pdfFile(kid, r); } catch (e) { console.error(e); }
  if (!btn.isConnected) return;
  if (!file) { btn.textContent = "The PDF couldn't be made – reload the page"; return; }
  const can = !!(navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia("(pointer:coarse)").matches);
  note.textContent = can ? "Tap Share, choose WhatsApp, then choose the parent." : "Download it, then drop it into the parent's chat.";
  btn.textContent = can ? "Share PDF" : "Download PDF"; btn.disabled = false;
  btn.onclick = async () => {
    if (!can) return V.deliver(file.name, file);
    try { await navigator.share({ files: [file] }); if (await mark(kid, week, true)) state(); }
    catch (e) { if (e.name !== "AbortError") V.deliver(file.name, file); }
  };
}

/* ---------- the week's list ---------- */
const F = { scope: "", show: "todo", rev: false };
async function list(keep){
  const V = X(), esc = V.esc, S = V.S, week = S.week, L = LEVELS[S.level - 1];
  if (!V.S.me.admin) return;
  if (!keep) { F.scope = S.allLv ? "all" : "level"; F.show = "todo"; F.rev = false; }
  const who = S.coachSel === "all" ? "all coaches" : V.coachName(S.coachSel);
  V.openSheet(`${V.head("Send to parents", `${V.weekLabel(week)} · ${who}${S.day !== "all" ? ` · ${S.day} only` : ""}`, S.level)}<div class="sh-body"><div class="box">
    <div class="seg wrapseg" role="group" aria-label="Which levels"><button data-sc="level">${esc(L.short)} only</button><button data-sc="all">All levels</button></div>
    <div class="seg wrapseg" role="group" aria-label="Which reports"><button data-sh="todo"></button><button data-sh="sent"></button></div>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="snRev"> Only reviewed reports</label>
    <p class="note" style="margin:10px 0 0">WhatsApp opens with the report written out. Press send there, then come back for the next one. Tap a name to change the message or share the PDF.</p></div>
    <div class="box" id="snList"><p class="note" style="margin:0">Loading numbers…</p></div></div>`, true);
  const el = document.getElementById("snList"), sheet = el.closest(".sheet");
  const { data, error } = await V.allRows(() => V.sb.from("acad_contacts").select("swimmer_id,phones"), "swimmer_id");
  if (!el.isConnected) return;
  if (error) { el.innerHTML = `<p class="note" style="margin:0">Couldn't load the parents' numbers – check your connection.</p>`; return; }
  const ph = {}; data.forEach(c => { ph[c.swimmer_id] = numbers(c.phones); });
  let rows = [];
  const row = k => { const r = V.reportOf(k), n = (ph[k.id] || [])[0];
    return `<div class="snd" data-id="${esc(k.id)}"><button class="nm" data-one><b>${esc(k.name)}</b><span>${[esc(LEVELS[r.level - 1].short), S.coachSel === "all" && esc(V.coachName(k.cid)), r.reviewedAt ? "Reviewed" : "Not reviewed"].filter(Boolean).join(" · ")}</span></button>
      ${r.sentAt ? `<span class="ok">Sent ${esc(when(r.sentAt))}</span><button class="btn" data-undo aria-label="Mark ${esc(k.name)} as not sent">Undo</button>` : n ? `<a class="btn wa" data-go="${n}" href="https://wa.me/${n}" target="_blank" rel="noopener" aria-label="Send ${esc(k.name)}'s report on WhatsApp">${ICON}Send</a>` : `<span class="note" style="margin:0">No number</span>`}</div>`; };
  const draw = () => {
    const kids = (F.scope === "all" ? V.levelKids() : V.levelKids(S.level)).filter(k => { const r = V.reportOf(k); return r && r.done && (!F.rev || r.reviewedAt); }).sort((a, b) => a.name.localeCompare(b.name));
    const sent = kids.filter(k => V.reportOf(k).sentAt), todo = kids.filter(k => !V.reportOf(k).sentAt);
    rows = F.show === "sent" ? sent : todo; counts(kids);
    el.innerHTML = rows.length ? rows.map(row).join("") : `<div class="empty" style="padding:18px"><b>${!kids.length ? "No finished reports here" : F.show === "sent" ? "Nothing sent yet" : "All sent"}</b>${!kids.length ? "Reports appear once they are marked done." : ""}</div>`;
  };
  const counts = kids => { const s = kids.filter(k => V.reportOf(k).sentAt).length;
    sheet.querySelector('[data-sh="todo"]').textContent = `To send (${kids.length - s})`; sheet.querySelector('[data-sh="sent"]').textContent = `Sent (${s})`;
    sheet.querySelectorAll("[data-sc]").forEach(b => b.setAttribute("aria-pressed", b.dataset.sc === F.scope)); sheet.querySelectorAll("[data-sh]").forEach(b => b.setAttribute("aria-pressed", b.dataset.sh === F.show));
    sheet.querySelector("#snRev").checked = F.rev; sheet._kids = kids; };
  sheet.querySelector("#snRev").onchange = e => { F.rev = e.target.checked; draw(); };
  sheet.addEventListener("click", async e => {
    const b = e.target.closest("[data-sc],[data-sh],[data-one],[data-go],[data-undo]"); if (!b) return;
    if (b.dataset.sc) { F.scope = b.dataset.sc; return draw(); }
    if (b.dataset.sh) { F.show = b.dataset.sh; return draw(); }
    const box = b.closest(".snd"), k = rows.find(x => x.id === box.dataset.id); if (!k) return;
    if ("one" in b.dataset) return one(k, () => list(true));
    if (b.dataset.go) b.href = link(b.dataset.go, message(k, V.reportOf(k)));
    if (await mark(k, week, !!b.dataset.go) && box.isConnected) { box.outerHTML = row(k); counts(sheet._kids); } // the row stays in place so the list doesn't jump
  });
  draw();
}
window.VXWA = { one, list, numbers, message };
})();
