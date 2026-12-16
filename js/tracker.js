/* Class spreadsheet + student progress (used by checks.html).
   marks/TxWy.json  = the teacher's dropdown marks      quiz/TxWy.json = auto-marked quiz scores
   results/TxWy.json = Claude's marking (pre-fills the dropdowns; a dropdown you set always wins)
   checks/TxWy.json  = what students wrote */

export const esc = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
export const LV = { D:"Developing", A:"Achieved", F:"Flying", N:"Not enough evidence", ABS:"Absent" };
export const COL = { D:"#FFB85C", A:"#5BD48A", F:"#A98BFF", N:"#CFCFD6", ABS:"#E5E7EB" };
export const HOW = ["Writing check","Teacher observation","Writing book","Conference","Peer feedback","Published piece"];
export const QTOTAL = 16;
export const tid = (T,W) => "T"+T+"W"+W;
const RUB = (T,W) => ((window.__WF_RUBRIC||{})[T]||{})[W] || { r: [] };
const TITLE = (T,W) => (((window.__WF_CHECK||{})[T]||{})[W]||{}).t || "";
const L1 = l => { const c = String(l||"").trim().toUpperCase(); return c === "ABS" ? "ABS" : (["D","A","F","N"].includes(c[0]) ? c[0] : ""); };
export const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
export const localDay = x => { if (!x) return ""; const d = new Date(x); return isNaN(d) ? "" : d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
export const niceDate = s => s ? new Date(s+"T12:00:00").toLocaleDateString("en-NZ",{day:"numeric",month:"short",year:"numeric"}) : "—";

/* one write at a time, so quick dropdown changes can't overwrite each other */
let chain = Promise.resolve();
export function update(store, name, blank, fn){
  const p = chain.then(async () => { const o = (await store.read(name)) || blank(); fn(o); await store.write(name, o); return o; });
  chain = p.catch(() => {}); return p;
}

export async function loadAll(store){
  await chain;
  const out = { marks:{}, quiz:{}, results:{}, checks:{} };
  for (const k of Object.keys(out)) for (const n of await store.list(k + "/")) {
    const o = await store.read(n); if (o) out[k][n.split("/")[1].replace(".json","")] = o;
  }
  return out;
}
export function overallOf(skills){
  const v = skills.map(l => ({D:1,A:2,F:3})[l]).filter(Boolean).sort();
  if (!v.length) return skills.includes("N") ? "N" : "";
  return "DAF"[v[Math.floor((v.length-1)/2)] - 1];
}
/* everything known about one student in one week */
export function cell(data, T, W, sid){
  const id = tid(T,W), m = data.marks[id]?.students?.[sid] || {}, q = data.quiz[id]?.subs?.[sid];
  const c = data.results[id]?.students?.find(s => s.id === sid);
  const absent = m.overall === "ABS";
  const skills = [0,1,2].map(i => absent ? "" : (L1(m.skills?.[i]) || L1(c?.skills?.[i]?.level)));
  const overall = absent ? "ABS" : (L1(m.overall) || (m.skills?.some(Boolean) ? overallOf(skills) : L1(c?.overall) || overallOf(skills)));
  const quiz = q && Number.isFinite(q.score) ? q.score : null;
  return { skills, overall, quiz, note: m.note || "", claude: c, manualOverall: m.overall || "", any: !!(overall || quiz !== null || m.note) };
}
export function weekInfo(data, T, W){
  const id = tid(T,W), m = data.marks[id], q = data.quiz[id], ck = data.checks[id];
  const found = [ ...Object.values(q?.subs||{}).map(s => s.at), ...Object.values(ck?.subs||{}).map(s => s.evidence?.handedIn || s.at), data.results[id]?.imported ]
    .filter(Boolean).map(localDay).filter(Boolean).sort()[0];
  return { date: m?.date || found || "", how: m?.how || (found ? "Writing check" : ""), title: TITLE(T,W), names: RUB(T,W).r.map(r => r[0]) };
}
export function history(data, sid){
  const out = [];
  for (let T=1; T<=4; T++) for (let W=1; W<=10; W++) { const c = cell(data,T,W,sid); if (c.any) out.push({ T, W, id: tid(T,W), ...weekInfo(data,T,W), ...c }); }
  return out;
}
export function summary(data, sid){
  const h = history(data, sid), n = { D:0, A:0, F:0 };
  h.forEach(x => x.skills.length && cell(data,x.T,x.W,sid).skills.forEach(l => { if (l in n) n[l]++; }));
  const quizzes = h.filter(x => x.quiz !== null);
  const latest = [...h].reverse().find(x => ["D","A","F"].includes(x.overall));
  const terms = [1,2,3,4].map(T => { const v = h.filter(x => x.T === T).map(x => x.overall).filter(l => ["D","A","F"].includes(l)), c = k => v.filter(l => l === k).length;
    return !v.length ? "" : c("D")*2 > v.length ? "D" : c("F")*2 > v.length ? "F" : "A"; });   // same rule as the Excel formula
  return { h, n, quizCount: quizzes.length, quizAvg: quizzes.length ? Math.round(quizzes.reduce((a,x) => a + x.quiz, 0) / quizzes.length / QTOTAL * 100) : null,
    latest: latest ? latest.overall : "", terms };
}

/* ---------- charts (plain SVG with fixed colours, so they also print and go into Excel) ---------- */
const svg = (w,h,body) => `<svg xmlns="http://www.w3.org/2000/svg" class="chart" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Arial, sans-serif"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
export function lineSvg(points, ticks, min, max, w = 640, h = 230){
  const L = 82, R = 20, B = 30, T = 14, n = points.length;
  const X = i => L + (n < 2 ? (w-L-R)/2 : i*(w-L-R)/(n-1)), Y = v => h-B - (v-min)*(h-B-T)/(max-min);
  const step = Math.ceil(n / 14) || 1;
  return svg(w,h, ticks.map(([v,t,c]) => `<line x1="${L}" x2="${w-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-width="2" stroke-dasharray="5 5"/><text x="6" y="${Y(v)+4}" font-size="12" fill="#444">${t}</text>`).join("") +
    (n > 1 ? `<polyline fill="none" stroke="#14121F" stroke-width="3" points="${points.map((p,i) => X(i)+","+Y(p.v)).join(" ")}"/>` : "") +
    points.map((p,i) => `<circle cx="${X(i)}" cy="${Y(p.v)}" r="6" fill="${p.c||"#3b82f6"}" stroke="#14121F" stroke-width="2"><title>${esc(p.label+": "+(p.tip??p.v))}</title></circle>` +
      (i % step ? "" : `<text x="${X(i)}" y="${h-10}" font-size="11" text-anchor="middle" fill="#444">${esc(p.label)}</text>`)).join(""));
}
export function barsSvg(rows, w = 640, h = 230){ // rows: [{label,D,A,F}]
  const max = Math.max(1, ...rows.map(r => r.D+r.A+r.F)), slot = (w-50)/rows.length, bw = Math.min(70, slot-20);
  return svg(w,h, rows.map((r,i) => { let y = h-30; const x = 40 + i*slot + (slot-bw)/2;
    return ["D","A","F"].map(k => { if (!r[k]) return ""; const hh = (h-58)*r[k]/max; y -= hh;
      return `<rect x="${x}" y="${y}" width="${bw}" height="${hh}" fill="${COL[k]}" stroke="#14121F" stroke-width="1.5"/><text x="${x+bw/2}" y="${y+hh/2+4}" text-anchor="middle" font-size="12">${r[k]}</text>`; }).join("") +
      `<text x="${x+bw/2}" y="${h-10}" text-anchor="middle" font-size="12" fill="#444">${esc(r.label)}</text>`; }).join("") +
    ["D","A","F"].map((k,i) => `<rect x="${40+i*120}" y="4" width="12" height="12" fill="${COL[k]}" stroke="#14121F"/><text x="${58+i*120}" y="15" font-size="12">${LV[k]}</text>`).join(""));
}
export function chartsFor(data, sid){
  const s = summary(data, sid);
  const quiz = s.h.filter(x => x.quiz !== null).map(x => ({ label: x.id, v: Math.round(x.quiz/QTOTAL*100), tip: x.quiz+"/"+QTOTAL }));
  const lv = s.h.filter(x => ["D","A","F"].includes(x.overall)).map(x => ({ label: x.id, v: ({D:1,A:2,F:3})[x.overall], c: COL[x.overall], tip: LV[x.overall] }));
  const rows = [1,2,3,4].map(T => { const r = { label:"Term "+T, D:0, A:0, F:0 }; s.h.filter(x => x.T === T).forEach(x => cell(data,T,x.W,sid).skills.forEach(l => { if (l in r && l !== "label") r[l]++; })); return r; });
  const out = [];
  if (quiz.length) out.push({ title:"Quiz scores (%)", svg: lineSvg(quiz, [[0,"0%","#ddd"],[50,"50%","#ddd"],[100,"100%","#ddd"]], 0, 100) });
  if (lv.length) out.push({ title:"Writing level each week", svg: lineSvg(lv, [[1,"Developing",COL.D],[2,"Achieved",COL.A],[3,"Flying",COL.F]], 0.7, 3.3) });
  if (lv.length) out.push({ title:"Skills marked at each level, by term", svg: barsSvg(rows) });
  return out;
}

/* ---------- the spreadsheet ---------- */
const sheetState = { tab: null, week: 0, group: "D" };
const pill = l => l ? `<span class="pl v-${l}">${esc(LV[l])}</span>` : "—";
const options = (val, list, blank = "") => [["",blank], ...list].map(([v,t]) => `<option value="${esc(v)}" ${v===val?"selected":""}>${esc(t)}</option>`).join("");
const SKILL_OPTS = [["D","Developing"],["A","Achieved"],["F","Flying"],["N","Not enough"]];
const scoreClass = q => q === null ? "" : q/QTOTAL < .5 ? "v-D" : q/QTOTAL < .8 ? "v-A" : "v-F";

export async function sheetView(ctx){
  const { app, store, students, openStudent, printHTML, exportExcel } = ctx;
  const data = await loadAll(store);
  if (sheetState.tab === null) {
    const last = [4,3,2,1].find(T => [...Array(10)].some((_,i) => students.some(s => cell(data,T,i+1,s.id).any)));
    sheetState.tab = last || 0;
  }
  const T = sheetState.tab, weeks = sheetState.week ? [sheetState.week] : [1,2,3,4,5,6,7,8,9,10];
  const sums = Object.fromEntries(students.map(s => [s.id, summary(data, s.id)]));

  const master = () => `<table class="sheet"><thead><tr><th class="name">Student</th><th>Latest level</th><th>Quizzes done</th><th>Quiz average</th>${[1,2,3,4].map(t => `<th>Term ${t}</th>`).join("")}<th>Skills Developing</th><th>Skills Achieved</th><th>Skills Flying</th></tr></thead>
    <tbody>${students.map(s => { const m = sums[s.id]; return `<tr><th class="name"><a href="#" data-stu="${esc(s.id)}">${esc(s.n)}</a></th><td>${pill(m.latest)}</td><td>${m.quizCount}</td><td>${m.quizAvg === null ? "—" : m.quizAvg+"%"}</td>${m.terms.map(l => `<td>${pill(l)}</td>`).join("")}<td>${m.n.D}</td><td>${m.n.A}</td><td>${m.n.F}</td></tr>`; }).join("")}</tbody></table>`;

  const term = () => {
    const info = weeks.map(W => weekInfo(data,T,W)), extra = sheetState.week ? 1 : 0;
    return `<table class="sheet"><thead>
      <tr><th class="name" rowspan="4">Student</th>${weeks.map((W,i) => `<th class="wkh" colspan="${5+extra}">Week ${W}<small>${esc(info[i].title)}</small></th>`).join("")}</tr>
      <tr>${weeks.map((W,i) => `<th class="wkh" colspan="${5+extra}"><input type="date" data-w="${W}" data-k="date" value="${info[i].date}" aria-label="Date for week ${W}"></th>`).join("")}</tr>
      <tr>${weeks.map((W,i) => `<th class="wkh" colspan="${5+extra}"><select data-w="${W}" data-k="how" aria-label="Evidence used">${options(info[i].how, HOW.map(h => [h,h]), "Type of evidence…")}</select></th>`).join("")}</tr>
      <tr>${weeks.map((W,i) => `<th class="sk first">Quiz<small>out of ${QTOTAL}</small></th>${[0,1,2].map(k => `<th class="sk" title="${esc(info[i].names[k])}">Skill ${k+1}<small class="${extra?"":"clamp"}">${esc(info[i].names[k]||"")}</small></th>`).join("")}<th class="sk">Overall</th>${extra?`<th class="sk">Note</th>`:""}`).join("")}</tr></thead>
      <tbody>${students.map(s => `<tr><th class="name"><a href="#" data-stu="${esc(s.id)}">${esc(s.n)}</a></th>${weeks.map(W => { const c = cell(data,T,W,s.id), at = `data-s="${esc(s.id)}" data-w="${W}"`;
        return `<td class="first"><input type="number" min="0" max="${QTOTAL}" class="pl ${scoreClass(c.quiz)}" ${at} data-k="quiz" value="${c.quiz ?? ""}" aria-label="Quiz score"></td>` +
          [0,1,2].map(k => `<td><select class="pl v-${c.skills[k]}" ${at} data-k="s${k}" aria-label="Skill ${k+1}" ${c.overall==="ABS"?"disabled":""}>${options(c.skills[k], SKILL_OPTS)}</select></td>`).join("") +
          `<td><select class="pl v-${c.overall}" ${at} data-k="overall" aria-label="Overall">${options(c.overall, [...SKILL_OPTS, ["ABS","Absent"]])}</select></td>` +
          (extra ? `<td><input type="text" class="note-in" ${at} data-k="note" value="${esc(c.note)}" placeholder="Your note"></td>` : ""); }).join("")}</tr>`).join("")}</tbody></table>`;
  };

  const inGroup = students.filter(s => (sums[s.id].latest || "none") === sheetState.group);
  app.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><div><h1>Class spreadsheet</h1>
      <p class="sub">${T ? "Pick from the dropdowns. Everything saves as you go. Click a name to see that student." : "The whole year at a glance. Click a name to see that student."}</p></div>
      <div class="row"><button class="btn go" id="xl">⬇ Download Excel</button><button class="btn ghost" id="pr">🖨 Print</button></div></div>
      <p class="sub" id="xlmsg"></p>
      <div class="row">${["D","A","F"].map(l => `<span class="pl v-${l}">${l} · ${LV[l]}</span>`).join("")}<span class="pl v-N">Not enough evidence</span>
      ${T ? `<select id="wkf" aria-label="Show weeks" style="margin-left:auto">${options(String(sheetState.week||""), [...Array(10)].map((_,i) => [String(i+1), "Week "+(i+1)+" only"]), "All 10 weeks")}</select>` : ""}</div></div>
    <div class="sheetwrap"><aside><b>Student grouping</b><select id="grp">${[["D","Developing"],["A","Achieved"],["F","Flying"],["none","Not marked yet"]].map(([v,t]) => `<option value="${v}" ${v===sheetState.group?"selected":""}>${t}</option>`).join("")}</select>
      <div>${inGroup.map(s => `<a href="#" data-stu="${esc(s.id)}">${esc(s.n)}</a>`).join("") || `<span class="sub">No one</span>`}</div><p class="sub">Based on each student's latest overall mark.</p></aside>
      <div class="scroll" id="scroll">${T ? term() : master()}</div></div>
    <div class="sheettabs">${["MASTER gradebook","Term 1","Term 2","Term 3","Term 4"].map((t,i) => `<button data-tab="${i}" class="${i===T?"on":""}">${t}</button>`).join("")}</div>`;

  const again = async () => { const el = document.querySelector("#scroll"), x = el?.scrollLeft, y = window.scrollY; await sheetView(ctx); const n = document.querySelector("#scroll"); if (n) n.scrollLeft = x; window.scrollTo(0,y); };
  app.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { sheetState.tab = +b.dataset.tab; sheetState.week = 0; sheetView(ctx); });
  app.querySelector("#grp").onchange = e => { sheetState.group = e.target.value; again(); };
  const wk = app.querySelector("#wkf"); if (wk) wk.onchange = e => { sheetState.week = +e.target.value; sheetView(ctx); };
  app.querySelectorAll("[data-stu]").forEach(a => a.onclick = e => { e.preventDefault(); openStudent(a.dataset.stu); });

  app.querySelectorAll("[data-k]").forEach(el => el.onchange = async () => {
    const W = +el.dataset.w, k = el.dataset.k, sid = el.dataset.s, id = tid(T,W), v = el.value;
    const info = weekInfo(data,T,W);
    try {
      if (k === "quiz") {
        await update(store, "quiz/"+id+".json", () => ({ type:"writing-quiz", T, W, subs:{} }), o => {
          if (v === "") delete o.subs[sid];
          else o.subs[sid] = { score: Math.max(0, Math.min(QTOTAL, Math.round(+v))), total: QTOTAL, at: info.date ? info.date+"T12:00:00" : new Date().toISOString(), source: "typed" };
        });
      } else {
        await update(store, "marks/"+id+".json", () => ({ type:"writing-marks", T, W, students:{} }), o => {
          if (k === "date" || k === "how") { o[k] = v; return; }
          const m = o.students[sid] || (o.students[sid] = { skills:["","",""], overall:"", note:"" });
          if (k === "note") m.note = v.trim();
          else if (k === "overall") m.overall = v;
          else { m.skills[+k.slice(1)] = v; if (m.overall !== "ABS") m.overall = ""; }   // a new skill mark recalculates overall
          if (!o.date) o.date = info.date || today();
          if (!o.how) o.how = info.how;
        });
      }
    } catch(e) { alert("That didn't save: " + e.message); }
    again();
  });

  app.querySelector("#xl").onclick = async () => {
    const msg = app.querySelector("#xlmsg"), b = app.querySelector("#xl"); b.disabled = true; msg.textContent = "Building your Excel file…";
    try { await exportExcel(await loadAll(store)); msg.textContent = "Downloaded. Changes made inside Excel don't come back into the app."; }
    catch(e) { console.error(e); msg.textContent = "Couldn't build the file: " + e.message; }
    b.disabled = false;
  };
  app.querySelector("#pr").onclick = () => {
    const src = app.querySelector("table.sheet").cloneNode(true);
    src.querySelectorAll("select").forEach(s => { const v = s.value; if (s.dataset.k === "how") return s.replaceWith(v);
      const x = document.createElement("span"); if (v) { x.className = "lv " + v; x.textContent = v === "ABS" ? "Abs" : v; } s.replaceWith(x); });
    src.querySelectorAll("input").forEach(i => i.replaceWith(i.type === "date" ? (i.value ? niceDate(i.value) : "") : i.value));
    src.querySelectorAll("small.clamp").forEach(x => x.remove());
    let tables = [src.outerHTML];
    if (T && weeks.length > 5) tables = [0,1].map(half => {          // five weeks to a page so nothing is cut off
      const t = src.cloneNode(true);
      [...t.rows].forEach((row,r) => {
        const cells = [...row.cells], lead = (r === 0 || row.parentNode.tagName === "TBODY") ? 1 : 0, per = (r === 3 || row.parentNode.tagName === "TBODY") ? 5 : 1;
        cells.slice(lead).forEach((c,i) => { if (Math.floor(i / per / 5) !== half) c.remove(); });
      });
      return t.outerHTML;
    });
    const head = `<h2>${T ? "Term "+T : "Master gradebook"}${sheetState.week ? " · Week "+sheetState.week : ""}</h2>${T ? "<p>D Developing · A Achieved · F Flying · N not enough evidence · Abs absent</p>" : ""}`;
    printHTML(`<style>@page{size:A4 landscape;margin:8mm}</style><div class="pa printsheet">${tables.map((t,i) => `<div class="${i ? "pb" : ""}">${head}${t}</div>`).join("")}</div>`);
  };
}

/* ---------- one student ---------- */
export async function studentView(ctx, sid){
  const { app, store, students, printHTML, evidenceHTML, back } = ctx;
  const data = await loadAll(store), st = students.find(s => s.id === sid) || { id: sid, n: sid };
  const s = summary(data, sid), charts = chartsFor(data, sid);
  const rows = s.h.flatMap(x => { const c = cell(data,x.T,x.W,sid);
    return x.names.map((name,i) => c.skills[i] ? { x, name, l: c.skills[i] } : null).filter(Boolean); });
  const got = rows.filter(r => r.l === "A" || r.l === "F").length, next = rows.filter(r => r.l === "D").slice(-4);
  app.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><div><h1>${esc(st.n)}: writing progress</h1><p class="sub">Printed ${niceDate(today())}</p></div>
      <div class="row noprint"><button class="btn ghost" id="back">← Spreadsheet</button><select id="who" aria-label="Choose a student">${students.map(x => `<option value="${esc(x.id)}" ${x.id===sid?"selected":""}>${esc(x.n)}</option>`).join("")}</select><button class="btn" id="pr">🖨 Print / save PDF</button></div></div>
    <p style="margin-top:.6rem"><b>Latest level:</b> ${pill(s.latest)} &nbsp; <b>Quiz average:</b> ${s.quizAvg === null ? "—" : s.quizAvg+"% over "+s.quizCount} &nbsp; <b>Skills achieved or flying:</b> ${got} of ${rows.length}</p>
    ${next.length ? `<p><b>Still developing:</b> ${next.map(r => esc(r.name)+" ("+r.x.id+")").join(" · ")}</p>` : ""}</div>
    ${charts.length ? `<div class="charts">${charts.map(c => `<div class="card"><h3>${esc(c.title)}</h3>${c.svg}</div>`).join("")}</div>` : `<div class="card"><p class="sub">Nothing recorded for ${esc(st.n)} yet.</p></div>`}
    ${s.h.length ? `<div class="card"><h2>What they achieved, and when</h2><table><tr><th>Date</th><th>Week</th><th>Quiz</th><th>Skills</th><th>Overall</th></tr>
      ${s.h.map(x => { const c = cell(data,x.T,x.W,sid), k = c.claude; return `<tr><td>${niceDate(x.date)}${x.how ? `<div class="sub">${esc(x.how)}</div>` : ""}</td><td>${x.id}<div class="sub">${esc(x.title)}</div></td><td>${x.quiz === null ? "—" : x.quiz+"/"+QTOTAL}</td>
        <td>${x.names.map((n,i) => c.skills[i] ? `<div style="margin-bottom:.25rem">${pill(c.skills[i])} ${esc(n)}${k?.skills?.[i]?.comment ? `<div class="sub">${esc(k.skills[i].comment)}</div>` : ""}</div>` : "").join("")}
        ${x.note ? `<div><b>Note:</b> ${esc(x.note)}</div>` : ""}${k?.wellDone?.length ? `<div>⭐ ${k.wellDone.map(esc).join(" ")}</div>` : ""}${k?.nextSteps?.length ? `<div>➜ ${k.nextSteps.map(esc).join(" ")}</div>` : ""}</td><td>${pill(x.overall)}</td></tr>`; }).join("")}</table></div>` : ""}
    ${s.h.filter(x => data.checks[x.id]?.subs?.[sid]).map(x => `<div class="card"><details class="ev"><summary style="cursor:pointer;font-weight:700">📄 ${x.id}: what ${esc(st.n)} wrote</summary>${evidenceHTML(data.checks[x.id], data.checks[x.id].subs[sid], false)}</details></div>`).join("")}`;
  app.querySelector("#back").onclick = back;
  app.querySelector("#who").onchange = e => ctx.openStudent(e.target.value);
  app.querySelector("#pr").onclick = () => { const c = app.cloneNode(true); c.querySelectorAll(".noprint").forEach(x => x.remove()); c.querySelectorAll("details").forEach(d => d.open = true); c.querySelectorAll("[id]").forEach(e => e.removeAttribute("id")); printHTML(`<div class="pa">${c.innerHTML}</div>`); };
}
