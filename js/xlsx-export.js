/* Builds the Excel workbook: MASTER gradebook, a tab per term (with dropdowns), a tab per student (with graphs),
   an achievement log and a skills key. */
import { LV, COL, HOW, QTOTAL, tid, cell, weekInfo, summary, chartsFor, today, niceDate } from "./tracker.js";

function loadExcelJS(){
  if (window.ExcelJS) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/exceljs.min.js"; s.onload = res; s.onerror = () => rej(new Error("js/exceljs.min.js is missing")); document.head.appendChild(s); });
}
function png(svgText){
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = img.width*2; c.height = img.height*2;
      const g = c.getContext("2d"); g.scale(2,2); g.drawImage(img,0,0); res({ data: c.toDataURL("image/png"), w: img.width, h: img.height }); };
    img.onerror = () => rej(new Error("couldn't draw a graph")); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText); });
}
const argb = hex => "FF" + hex.slice(1).toUpperCase();
const fill = hex => ({ type:"pattern", pattern:"solid", fgColor:{ argb: argb(hex) }, bgColor:{ argb: argb(hex) } });
const thin = { style:"thin", color:{ argb:"FFD6CFC0" } }, border = { top:thin, left:thin, bottom:thin, right:thin };
const HEAD = "#F6D5DC";
const colName = n => { let s = ""; while (n) { s = String.fromCharCode(65 + (n-1)%26) + s; n = Math.floor((n-1)/26); } return s; };
const asDate = s => s ? new Date(s + "T00:00:00Z") : null;
function paint(ws, r, c, value, hex, extra = {}){
  const x = ws.getCell(r,c); if (value !== undefined) x.value = value; x.border = border;
  x.alignment = { vertical:"middle", horizontal:"center", wrapText:true, ...extra }; if (hex) x.fill = fill(hex); return x;
}
function colourRules(ws, ref){
  const first = ref.split(":")[0];
  ws.addConditionalFormatting({ ref, rules: ["D","A","F","N","Absent"].map((v,i) => ({ type:"expression", priority:i+1, formulae:[`${first}="${v}"`], style:{ fill: fill(v === "Absent" ? COL.ABS : COL[v]) } })) });
}
function sheetName(wanted, used){
  let base = wanted.replace(/[\[\]:*?\/\\']/g,"").trim().slice(0,28) || "Student", n = base, i = 2;
  while (used.has(n.toLowerCase())) n = base + " " + i++;
  used.add(n.toLowerCase()); return n;
}

export async function buildWorkbook(data, students){
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook(); wb.creator = "Friday Writing Check"; wb.created = new Date();
  const used = new Set(["master gradebook","term 1","term 2","term 3","term 4","achievement log","skills key","history"]);
  const master = wb.addWorksheet("MASTER Gradebook", { views:[{ state:"frozen", xSplit:1, ySplit:1 }], pageSetup:{ orientation:"landscape", fitToPage:true, fitToHeight:0 } });
  const FIRST = 6, last = FIRST + Math.max(1, students.length) - 1, END = colName(1 + 50);

  for (let T=1; T<=4; T++) {
    const ws = wb.addWorksheet("Term "+T, { views:[{ state:"frozen", xSplit:1, ySplit:5 }], pageSetup:{ orientation:"landscape", paperSize:9, fitToPage:true, fitToWidth:2, fitToHeight:0 } });
    ws.getColumn(1).width = 22;
    ws.mergeCells("A1:A5"); paint(ws,1,1,"Student Name",HEAD).font = { bold:true, size:14 };
    for (let W=1; W<=10; W++) {
      const c0 = 2 + (W-1)*5, info = weekInfo(data,T,W);
      [[1, `Week ${W}: ${info.title}`], [2, asDate(info.date)], [3, info.how || null]].forEach(([r,v]) => {
        ws.mergeCells(r,c0,r,c0+4); const x = paint(ws,r,c0,v,HEAD); if (r===1) x.font = { bold:true }; if (r===2) x.numFmt = "d mmm yyyy"; });
      ws.getCell(3,c0).dataValidation = { type:"list", allowBlank:true, formulae:[`"${HOW.join(",")}"`] };
      ["Quiz", ...[0,1,2].map(i => info.names[i] || "Skill "+(i+1)), "Overall"].forEach((t,i) => {
        paint(ws,4,c0+i, i>0 && i<4 ? "Skill" : t, HEAD).font = { bold:true };
        paint(ws,5,c0+i, i === 0 ? "out of "+QTOTAL : i === 4 ? "" : t, HEAD).font = { size:9 };
        ws.getColumn(c0+i).width = i === 0 ? 9 : 17;
      });
      students.forEach((s,k) => { const r = FIRST+k, c = cell(data,T,W,s.id);
        const q = paint(ws,r,c0, c.quiz); q.dataValidation = { type:"whole", allowBlank:true, operator:"between", formulae:[0,QTOTAL] };
        [...c.skills, c.overall === "ABS" ? "Absent" : c.overall].forEach((v,i) => {
          paint(ws,r,c0+1+i, v || null).dataValidation = { type:"list", allowBlank:true, formulae:[i === 3 ? '"D,A,F,N,Absent"' : '"D,A,F,N"'] }; });
      });
    }
    ws.getRow(5).height = 54;
    students.forEach((s,k) => { paint(ws,FIRST+k,1,s.n,null,{ horizontal:"left" }); ws.getRow(FIRST+k).height = 20; });
    colourRules(ws, `B${FIRST}:${END}${last}`);
  }

  /* MASTER: live formulas, so changing a dropdown in a term tab updates it */
  const heads = ["Student Name","Latest level","Quizzes done","Quiz average","Term 1","Term 2","Term 3","Term 4","Skills Developing","Skills Achieved","Skills Flying"];
  heads.forEach((h,i) => { paint(master,1,i+1,h,HEAD).font = { bold:true }; master.getColumn(i+1).width = i ? 16 : 22; });
  master.getRow(1).height = 32;
  students.forEach((s,k) => {
    const r = 2+k, row = FIRST+k, m = summary(data,s.id);
    const rng = T => `'Term ${T}'!$B$${row}:$${END}$${row}`, tag = T => `'Term ${T}'!$B$4:$${END}$4`;
    const count = (T,what,v) => `COUNTIFS(${tag(T)},"${what}",${rng(T)},"${v}")`;
    const done = [1,2,3,4].map(T => count(T,"Quiz",">=0")).join("+"), sum = [1,2,3,4].map(T => `SUMIF(${tag(T)},"Quiz",${rng(T)})`).join("+");
    const termLevel = T => { const d = count(T,"Overall","D"), a = count(T,"Overall","A"), f = count(T,"Overall","F");
      return `IF(${d}+${a}+${f}=0,"",IF(${d}*2>(${d}+${a}+${f}),"D",IF(${f}*2>(${d}+${a}+${f}),"F","A")))`; };
    paint(master,r,1,s.n,null,{ horizontal:"left" });
    paint(master,r,2, m.latest || null);
    paint(master,r,3, { formula: done, result: m.quizCount });
    paint(master,r,4, { formula: `IF((${done})=0,"",(${sum})/(${done})/${QTOTAL})`, result: m.quizAvg === null ? "" : m.quizAvg/100 }).numFmt = "0%";
    [1,2,3,4].forEach(T => paint(master,r,4+T, { formula: termLevel(T), result: m.terms[T-1] }));
    ["D","A","F"].forEach((l,i) => paint(master,r,9+i, { formula: [1,2,3,4].map(T => count(T,"Skill",l)).join("+"), result: m.n[l] }));
    master.getRow(r).height = 20;
  });
  if (students.length) { colourRules(master, `B2:B${students.length+1}`); colourRules(master, `E2:H${students.length+1}`); }
  paint(master, students.length+3, 1, "D = Developing, A = Achieved, F = Flying, N = not enough evidence. 'Latest level' is as at " + niceDate(today()) + ".", null, { wrapText:false, horizontal:"left" }).border = {};

  /* one tab per student */
  for (const s of students) {
    const ws = wb.addWorksheet(sheetName(s.n, used), { pageSetup:{ orientation:"portrait", paperSize:9, fitToPage:true, fitToWidth:1, fitToHeight:1 } });
    [14,9,8,48,20].forEach((w,i) => ws.getColumn(i+1).width = w);
    ws.getCell("A1").value = s.n + ": writing progress"; ws.getCell("A1").font = { bold:true, size:16 };
    const m = summary(data,s.id);
    ws.getCell("A2").value = `Latest level: ${m.latest ? LV[m.latest] : "not marked yet"}    Quiz average: ${m.quizAvg === null ? "no quizzes yet" : m.quizAvg + "%"}`;
    let r = 4;
    ["Date","Week","Quiz","What they achieved","Level"].forEach((h,i) => paint(ws,r,i+1,h,HEAD).font = { bold:true });
    for (const x of m.h) {
      const c = cell(data,x.T,x.W,s.id);
      const lines = c.skills.map((l,i) => l ? [x.names[i], l] : null).filter(Boolean);
      lines.push(["Overall" + (x.note ? " (note: " + x.note + ")" : ""), c.overall]);
      lines.forEach(([text,l], i) => { r++;
        paint(ws,r,1, i ? null : asDate(x.date)).numFmt = "d mmm yyyy"; paint(ws,r,2, i ? null : x.id);
        paint(ws,r,3, i || x.quiz === null ? null : x.quiz + "/" + QTOTAL);
        paint(ws,r,4, text, null, { horizontal:"left" }); paint(ws,r,5, l ? LV[l] : null, l ? COL[l] : null);
      });
    }
    if (!m.h.length) ws.getCell(++r,1).value = "Nothing recorded yet.";
    r += 2;
    for (const ch of chartsFor(data,s.id)) {
      ws.getCell(r,1).value = ch.title; ws.getCell(r,1).font = { bold:true };
      const p = await png(ch.svg);
      ws.addImage(wb.addImage({ base64: p.data, extension:"png" }), { tl:{ col:0, row:r }, ext:{ width:p.w, height:p.h } });
      r += Math.ceil(p.h/20) + 3;
    }
  }

  const log = wb.addWorksheet("Achievement log", { views:[{ state:"frozen", ySplit:1 }] });
  log.columns = [["Date",14],["Student",22],["Term",7],["Week",7],["What",55],["Result",18]].map(([header,width]) => ({ header, width }));
  log.getColumn(1).numFmt = "d mmm yyyy";
  const rows = [];
  for (const s of students) for (const x of summary(data,s.id).h) {
    const c = cell(data,x.T,x.W,s.id), add = (what,res) => rows.push([asDate(x.date), s.n, x.T, x.W, what, res]);
    if (x.quiz !== null) add("Weekly quiz", x.quiz + "/" + QTOTAL);
    c.skills.forEach((l,i) => l && add(x.names[i], LV[l]));
    if (c.overall) add("Overall", LV[c.overall]);
  }
  rows.sort((a,b) => (a[2]*100+a[3]) - (b[2]*100+b[3]) || a[1].localeCompare(b[1])).forEach(r => log.addRow(r));
  log.getRow(1).font = { bold:true }; log.autoFilter = "A1:F1";

  const key = wb.addWorksheet("Skills key", { views:[{ state:"frozen", ySplit:1 }] });
  key.columns = [["Term",7],["Week",7],["Skill",7],["I can…",45],["Developing",40],["Achieved",40],["Flying",40]].map(([header,width]) => ({ header, width }));
  for (let T=1; T<=4; T++) for (let W=1; W<=10; W++) (((window.__WF_RUBRIC||{})[T]||{})[W]?.r || []).forEach((r,i) => {
    key.addRow([T,W,i+1,r[0],r[2],r[5],r[7]]).alignment = { wrapText:true, vertical:"top" }; });
  key.getRow(1).font = { bold:true };
  return wb;
}

export async function exportExcel(data, students){
  const wb = await buildWorkbook(data, students);
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = "Writing Gradebook " + today() + ".xlsx"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
