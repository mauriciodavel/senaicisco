const $ = (s) => document.querySelector(s),
  tree = $("#tree"),
  canvas = $("#canvas"),
  vp = $("#viewport");
const colors = [
  ["#e4edff", "#7697d4"],
  ["#e6f5ed", "#75ac8b"],
  ["#fff0df", "#d9a269"],
  ["#f0e8ff", "#aa91d2"],
  ["#ffe8ee", "#ca8294"],
  ["#e4f6f7", "#70aeb2"],
];
let maps = [],
  current = null,
  admin = false,
  editing = null,
  expanded = new Set(["r"]),
  scale = 1,
  pendingPdf = undefined,
  dirty = false;

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const type = res.headers.get("content-type") || "";
  const out = type.includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error(out?.error || "Erro de comunicação.");
  return out;
}
const safe = (value = "") => {
  const d = document.createElement("div");
  d.textContent = value;
  return d.innerHTML;
};
const nodeId = (p) =>
  p.type === "root"
    ? "r"
    : p.type === "module"
      ? `m${p.mi}`
      : p.type === "unit"
        ? `u${p.mi}-${p.ui}`
        : `c${p.mi}-${p.ui}-${p.ci}`;
const nodeStyle = (i) => {
  const c = colors[i % colors.length];
  return `--tint:${c[0]};--edge:${c[1]}`;
};
function notify(message) {
  const t = $("#toast");
  t.textContent = message;
  t.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => t.classList.remove("show"), 2200);
}
function markDirty() {
  dirty = true;
  $("#save").textContent = "Salvar no banco •";
}

async function start() {
  try {
    admin = (await api("/api/auth")).authenticated;
    await loadMaps();
    setAdminUI();
  } catch (error) {
    showEmpty(error.message);
  }
}
async function loadMaps(preferred) {
  maps = await api("/api/maps");
  const route = location.pathname.match(/^\/mapa\/([^/]+)/)?.[1];
  const id = preferred || route || current?.id || maps[0]?.id;
  current = maps.find((m) => m.id === id) || maps[0] || null;
  renderPicker();
  render();
  if (current && location.pathname !== "/" && route !== current.id)
    history.replaceState({}, "", `/mapa/${current.id}`);
}
function renderPicker() {
  const select = $("#map-select");
  select.replaceChildren(...maps.map((m) => new Option(m.name, m.id)));
  if (current) select.value = current.id;
  select.disabled = !maps.length;
  $("#export-html").disabled = !current;
  $("#export-map-html").disabled = !current;
}
function setAdminUI() {
  const show = admin;
  $("#admin-actions").hidden = !show;
  $("#logout").hidden = !show;
  $("#login").hidden = show;
  draw();
}
function showEmpty(message = "Nenhum mapa cadastrado.") {
  $("#canvas").hidden = true;
  $("#empty").hidden = false;
  $("#export-html").disabled = true;
  $("#export-map-html").disabled = true;
  $("#empty").querySelector("h2").textContent = message;
  $("#summary").textContent = "";
}

function editButton(node, path) {
  if (!admin) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "edit-node";
  b.title = "Editar";
  b.textContent = "✎";
  b.onclick = (e) => {
    e.stopPropagation();
    openEditor(path);
  };
  node.append(b);
}
function branch(path, title, meta, cls, children, css = "") {
  const key = nodeId(path),
    b = document.createElement("div"),
    n = document.createElement("button");
  b.className = "branch";
  b.style.cssText = css;
  n.className = "node " + cls;
  n.innerHTML = `<span class="toggle">${expanded.has(key) ? "−" : "+"}</span><strong>${safe(title)}</strong><div class="meta">${safe(meta)}</div>`;
  n.onclick = () => {
    expanded.has(key) ? expanded.delete(key) : expanded.add(key);
    draw();
  };
  editButton(n, path);
  b.append(n);
  if (expanded.has(key)) {
    const box = document.createElement("div");
    box.className = "children";
    children().forEach((child) => box.append(child));
    b.append(box);
  }
  return b;
}
function courseNode(course, path, mi) {
  const n = document.createElement("div");
  n.className = "node course-node";
  n.style.cssText = nodeStyle(mi);
  n.innerHTML = `<strong>${safe(course.name)}</strong><div class="meta">${safe(course.level || "Complementar")} aderência${course.hours ? ` · ${safe(course.hours)} h` : ""}</div>${course.description ? `<button type="button" class="description-toggle" aria-expanded="false">Exibir descrição</button><div class="course-details" hidden><p>${safe(course.description)}</p></div>` : ""}${course.url ? `<a target="_blank" rel="noopener" href="${safe(course.url)}">Informações do curso ↗</a>` : ""}`;
  const toggle = n.querySelector(".description-toggle");
  if (toggle) {
    toggle.onclick = () => {
      const details = n.querySelector(".course-details");
      const opening = details.hidden;
      details.hidden = !opening;
      toggle.setAttribute("aria-expanded", String(opening));
      toggle.textContent = opening ? "Recolher descrição" : "Exibir descrição";
      requestAnimationFrame(lines);
    };
  }
  editButton(n, path);
  return n;
}

function reusableCourses() {
  const result = [];
  const seen = new Set();
  maps.forEach((map) =>
    map.map_data.modules.forEach((module) =>
      module.units.forEach((unit) =>
        unit.courses.forEach((course) => {
          const key = JSON.stringify([
            course.name || "",
            course.hours || 0,
            course.level || "",
            course.description || "",
            course.url || "",
          ]);
          if (seen.has(key)) return;
          seen.add(key);
          result.push({
            course,
            source: `${map.name} · ${unit.name}`,
          });
        }),
      ),
    ),
  );
  return result.sort((a, b) =>
    a.course.name.localeCompare(b.course.name, "pt-BR"),
  );
}

function renderReusableCourses() {
  const catalog = reusableCourses();
  const select = $("#reuse-course");
  select.replaceChildren(
    ...catalog.map(
      (entry, index) =>
        new Option(`${entry.course.name} — ${entry.source}`, String(index)),
    ),
  );
  $("#reuse-course-button").disabled = catalog.length === 0;
  if (!catalog.length)
    select.append(new Option("Nenhum curso Cisco cadastrado", ""));
  return catalog;
}
function draw() {
  if (!current) return;
  const data = current.map_data,
    totalUnits = data.modules.reduce((s, m) => s + m.units.length, 0),
    hours = Number(current.workload || data.hours || 0);
  tree.replaceChildren(
    branch(
      { type: "root" },
      data.name,
      `${hours} horas · ${data.institution || ""}`,
      "root",
      () =>
        data.modules.map((m, mi) =>
          branch(
            { type: "module", mi },
            m.name,
            `${m.units.reduce((s, u) => s + Number(u.hours || 0), 0)} horas · ${m.units.length} UCs`,
            "module",
            () =>
              m.units.map((u, ui) =>
                branch(
                  { type: "unit", mi, ui },
                  u.name,
                  `${u.hours || 0} h · ${u.courses.length} curso(s)`,
                  "unit",
                  () =>
                    u.courses.length
                      ? u.courses.map((c, ci) =>
                          courseNode(c, { type: "course", mi, ui, ci }, mi),
                        )
                      : [
                          Object.assign(document.createElement("div"), {
                            className: "node gap",
                            textContent: "Sem curso Cisco correlacionado.",
                          }),
                        ],
                  nodeStyle(mi),
                ),
              ),
            nodeStyle(mi),
          ),
        ),
    ),
  );
  canvas.style.zoom = scale;
  $("#zoom").textContent = Math.round(scale * 100) + "%";
  $("#page-title").textContent = data.name;
  $("#summary").textContent =
    `${hours} h • ${data.modules.length} módulos • ${totalUnits} unidades curriculares`;
  $("#ppc").hidden = !current.has_ppc;
  requestAnimationFrame(lines);
}
function render() {
  if (!current) {
    showEmpty();
    return;
  }
  $("#canvas").hidden = false;
  $("#empty").hidden = true;
  $("#export-html").disabled = false;
  $("#export-map-html").disabled = false;
  draw();
}

function exportedCourseHtml(map) {
  const data = map.map_data;
  const hours = Number(map.workload || data.hours || 0);
  const totalUnits = data.modules.reduce((sum, module) => sum + module.units.length, 0);
  const esc = (value = "") => String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
  const safeUrl = (value = "") => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? esc(url.href) : "";
    } catch {
      return "";
    }
  };
  const modules = data.modules.map((module, mi) => {
    const moduleHours = module.units.reduce((sum, unit) => sum + Number(unit.hours || 0), 0);
    const units = module.units.map((unit) => {
      const courses = unit.courses.length
        ? unit.courses.map((course) => {
            const url = safeUrl(course.url);
            return `<article class="course"><strong>${esc(course.name)}</strong><div class="meta">${esc(course.level || "Complementar")} aderência${course.hours ? ` · ${esc(course.hours)} h` : ""}</div>${course.description ? `<details><summary>Descrição</summary><p>${esc(course.description)}</p></details>` : ""}${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">Informações do curso ↗</a>` : ""}</article>`;
          }).join("")
        : '<p class="empty">Sem curso Cisco correlacionado.</p>';
      return `<details class="unit" open><summary><span>${esc(unit.name)}</span><small>${esc(unit.hours || 0)} h · ${unit.courses.length} curso(s)</small></summary><div class="courses">${courses}</div></details>`;
    }).join("");
    return `<section class="module" style="--accent:${colors[mi % colors.length][1]};--tint:${colors[mi % colors.length][0]}"><details open><summary><span>${esc(module.name)}</span><small>${moduleHours} horas · ${module.units.length} UCs</small></summary><div class="units">${units || '<p class="empty">Nenhuma unidade curricular.</p>'}</div></details></section>`;
  }).join("");
  const title = esc(data.name || "Curso");
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
:root{font:15px Inter,ui-sans-serif,system-ui,sans-serif;color:#23314b;background:#f5f7fb;--blue:#174ea6}*{box-sizing:border-box}body{margin:0}header{padding:28px clamp(18px,5vw,64px);color:#fff;background:#243e70}.eyebrow{font-size:11px;font-weight:750;letter-spacing:.12em;color:#bdd2fa}h1{margin:6px 0;font-size:clamp(24px,4vw,36px)}header p{margin:0;color:#dce7fa}.toolbar{position:sticky;top:0;z-index:2;display:flex;gap:8px;padding:10px clamp(18px,5vw,64px);border-bottom:1px solid #dbe1ec;background:#fff}button{cursor:pointer;padding:8px 12px;border:1px solid #c5cede;border-radius:8px;color:inherit;background:#fff}main{width:min(1100px,calc(100% - 32px));margin:28px auto 50px}.module{margin:18px 0;border:1px solid var(--accent);border-left:6px solid var(--accent);border-radius:14px;background:var(--tint);overflow:hidden}.module>details>summary{padding:18px 20px;font-size:18px}.units{display:grid;gap:14px;padding:0 18px 18px}.unit{border:1px solid #bdc9df;border-radius:12px;background:#fff}.unit>summary{padding:14px 16px}.courses{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;padding:0 14px 14px}.course{padding:14px;border:1px solid #dbe1ec;border-left:4px solid var(--accent);border-radius:10px;background:#fff}.course strong,summary span{display:block}.meta,summary small{display:block;margin-top:5px;font-size:12px;font-weight:400;opacity:.75}.course p{line-height:1.5;white-space:pre-wrap}.course details{margin:10px 0}.course a{color:var(--blue)}summary{cursor:pointer;font-weight:700}.empty{color:#667085}footer{padding:16px;text-align:center;color:#667085;border-top:1px solid #dbe1ec;background:#fff}@media print{.toolbar{display:none}body{background:#fff}.module,.unit,.course{break-inside:avoid}main{width:100%;margin:20px auto}}
</style></head><body><header><div class="eyebrow">SENAI × CISCO NETWORKING ACADEMY</div><h1>${title}</h1><p>${hours} h · ${data.modules.length} módulos · ${totalUnits} unidades curriculares${data.institution ? ` · ${esc(data.institution)}` : ""}</p></header><nav class="toolbar"><button type="button" id="expand">Expandir tudo</button><button type="button" id="collapse">Recolher módulos</button><button type="button" onclick="print()">Imprimir</button></nav><main>${modules || '<p class="empty">Nenhum módulo cadastrado.</p>'}</main><footer>Documento exportado para consulta · ${esc(new Date().toLocaleDateString("pt-BR"))}</footer><script>document.getElementById("expand").onclick=()=>document.querySelectorAll("details").forEach(e=>e.open=true);document.getElementById("collapse").onclick=()=>document.querySelectorAll(".module>details").forEach(e=>e.open=false)<\/script></body></html>`;
}

function downloadCurrentCourse() {
  if (!current) return;
  const html = exportedCourseHtml(current);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  const filename = (current.map_data.name || "curso")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  link.href = URL.createObjectURL(blob);
  link.download = `${filename || "curso"}.html`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  notify("Arquivo HTML exportado.");
}

function exportedMapHtml(map) {
  const data = map.map_data;
  const esc = (value = "") => String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
  const safeUrl = (value = "") => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? esc(url.href) : "";
    } catch {
      return "";
    }
  };
  const branch = (title, meta, className, children, style = "") =>
    `<div class="branch"${style ? ` style="${style}"` : ""}><button type="button" class="node ${className}"><span class="toggle">−</span><strong>${esc(title)}</strong><span class="meta">${esc(meta)}</span></button><div class="children">${children}</div></div>`;
  const courseNode = (course, mi) => {
    const url = safeUrl(course.url);
    return `<article class="node course" style="--tint:${colors[mi % colors.length][0]};--edge:${colors[mi % colors.length][1]}"><strong>${esc(course.name)}</strong><span class="meta">${esc(course.level || "Complementar")} aderência${course.hours ? ` · ${esc(course.hours)} h` : ""}</span>${course.description ? `<details><summary>Descrição</summary><p>${esc(course.description)}</p></details>` : ""}${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">Informações do curso ↗</a>` : ""}</article>`;
  };
  const modules = data.modules.map((module, mi) => {
    const style = `--tint:${colors[mi % colors.length][0]};--edge:${colors[mi % colors.length][1]}`;
    const units = module.units.map((unit) => {
      const courses = unit.courses.length
        ? unit.courses.map((course) => courseNode(course, mi)).join("")
        : '<div class="node gap">Sem curso Cisco correlacionado.</div>';
      return branch(unit.name, `${unit.hours || 0} h · ${unit.courses.length} curso(s)`, "unit", courses, style);
    }).join("");
    const moduleHours = module.units.reduce((sum, unit) => sum + Number(unit.hours || 0), 0);
    return branch(module.name, `${moduleHours} horas · ${module.units.length} UCs`, "module", units || '<div class="node gap">Nenhuma unidade curricular.</div>', style);
  }).join("");
  const hours = Number(map.workload || data.hours || 0);
  const root = branch(data.name, `${hours} horas · ${data.institution || ""}`, "root", modules || '<div class="node gap">Nenhum módulo cadastrado.</div>');
  const title = esc(data.name || "Mapa curricular");
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mapa · ${title}</title><style>
:root{font:15px Inter,ui-sans-serif,system-ui,sans-serif;color:#23314b;background:#f5f7fb;--blue:#174ea6}*{box-sizing:border-box}body{margin:0;overflow:hidden}header{display:flex;align-items:center;gap:20px;height:86px;padding:14px 24px;border-bottom:1px solid #dbe1ec;background:#fff}header div:first-child{flex:1}.eyebrow{font-size:10px;font-weight:750;letter-spacing:.12em;color:#5270a4}h1{margin:4px 0;font-size:21px}header p{margin:0;color:#667085;font-size:13px}.tools{display:flex;gap:7px;flex-wrap:wrap}button{cursor:pointer;padding:8px 11px;border:1px solid #c5cede;border-radius:8px;color:inherit;background:#fff}#zoom{align-self:center;min-width:42px;text-align:center;font-size:12px}#viewport{height:calc(100vh - 86px);overflow:auto;cursor:grab;background-image:radial-gradient(#d5dbe7 1px,transparent 1px);background-size:20px 20px}#canvas{width:max-content;min-width:100%;min-height:100%;padding:50px;transform-origin:top left}.branch,#tree{display:flex;align-items:center;width:max-content}.branch{position:relative;gap:50px}.children{position:relative;display:flex;flex-direction:column;gap:18px}.children::before{content:"";position:absolute;left:-25px;top:25px;bottom:25px;border-left:2px solid #a3aec4}.children>article::before,.children>.branch::before,.children>.gap::before{content:"";position:absolute;left:-25px;top:50%;width:25px;border-top:2px solid #a3aec4}.node{position:relative;width:255px;padding:14px 16px;border:1px solid #bdc9df;border-radius:15px;background:#fff;box-shadow:0 3px 10px #24345512;text-align:left;white-space:normal}.node.root{width:245px;color:#fff;background:#243e70}.module,.unit{background:var(--tint);border-color:var(--edge)}.course{width:310px;border-left:5px solid var(--edge)}.node strong,.node .meta{display:block}.meta{margin-top:6px;font-size:12px;opacity:.78}.toggle{float:right}.course p{font-size:13px;line-height:1.4;white-space:pre-wrap}.course summary{cursor:pointer;margin-top:10px;font-size:12px}.course a{font-size:13px;color:var(--blue)}.gap{border-style:dashed;color:#667085}.children[hidden]{display:none}.branch:has(>.children[hidden])>.node .toggle{transform:rotate(-90deg)}@media(max-width:700px){header{height:auto;align-items:flex-start;flex-direction:column}.tools{width:100%}#viewport{height:calc(100vh - 145px)}}@media print{body{overflow:visible}header{height:auto}.tools{display:none}#viewport{height:auto;overflow:visible;background:none}#canvas{zoom:.55!important;padding:20px}}
</style></head><body><header><div><span class="eyebrow">MAPA CURRICULAR · SENAI × CISCO</span><h1>${title}</h1><p>Arquivo para consulta, sem edição</p></div><div class="tools"><button id="expand">Expandir tudo</button><button id="collapse">Recolher tudo</button><button id="minus" aria-label="Diminuir zoom">−</button><button id="plus" aria-label="Aumentar zoom">+</button><span id="zoom">100%</span><button onclick="print()">Imprimir</button></div></header><main id="viewport"><div id="canvas"><div id="tree">${root}</div></div></main><script>
const canvas=document.getElementById("canvas"),vp=document.getElementById("viewport"),zoom=document.getElementById("zoom");let scale=1,drag;function setScale(value){scale=Math.max(.4,Math.min(1.6,value));canvas.style.zoom=scale;zoom.textContent=Math.round(scale*100)+"%"}document.querySelectorAll(".branch>.node").forEach(node=>node.onclick=()=>{const box=node.nextElementSibling;box.hidden=!box.hidden});document.getElementById("expand").onclick=()=>document.querySelectorAll(".children").forEach(box=>box.hidden=false);document.getElementById("collapse").onclick=()=>document.querySelectorAll(".children").forEach((box,index)=>box.hidden=index>0);document.getElementById("minus").onclick=()=>setScale(scale-.1);document.getElementById("plus").onclick=()=>setScale(scale+.1);vp.onpointerdown=event=>{if(event.target.closest(".node"))return;drag=[event.clientX,event.clientY,vp.scrollLeft,vp.scrollTop];vp.setPointerCapture(event.pointerId)};vp.onpointermove=event=>{if(drag){vp.scrollLeft=drag[2]+drag[0]-event.clientX;vp.scrollTop=drag[3]+drag[1]-event.clientY}};vp.onpointerup=vp.onpointercancel=()=>drag=null
<\/script></body></html>`;
}

function downloadCurrentMap() {
  if (!current) return;
  const blob = new Blob([exportedMapHtml(current)], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  const filename = (current.map_data.name || "mapa")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  link.href = URL.createObjectURL(blob);
  link.download = `mapa-${filename || "curricular"}.html`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  notify("Mapa HTML exportado.");
}
function lines() {
  if (!current) return;
  const svg = $("#lines"),
    r = canvas.getBoundingClientRect();
  svg.setAttribute("width", canvas.scrollWidth);
  svg.setAttribute("height", canvas.scrollHeight);
  svg.replaceChildren();
  tree.querySelectorAll(".branch").forEach((b) => {
    const a = b.firstElementChild.getBoundingClientRect(),
      children = b.children[1];
    if (!children) return;
    for (const child of children.children) {
      const q = (
          child.classList.contains("branch") ? child.firstElementChild : child
        ).getBoundingClientRect(),
        x = (a.right - r.left) / scale,
        y = (a.top + a.height / 2 - r.top) / scale,
        X = (q.left - r.left) / scale,
        Y = (q.top + q.height / 2 - r.top) / scale,
        p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute(
        "d",
        `M${x} ${y} C${(x + X) / 2} ${y},${(x + X) / 2} ${Y},${X} ${Y}`,
      );
      p.setAttribute("stroke", "#a3aec4");
      p.setAttribute("stroke-width", "1.7");
      p.setAttribute("fill", "none");
      svg.append(p);
    }
  });
}
function getItem(path) {
  const data = current.map_data;
  if (path.type === "root") return data;
  const m = data.modules[path.mi];
  if (path.type === "module") return m;
  const u = m.units[path.ui];
  return path.type === "unit" ? u : u.courses[path.ci];
}
function openLayer(selector) {
  $("#backdrop").classList.add("open");
  $(selector).classList.add("open");
  document.body.classList.add("lock");
}
function closeLayers() {
  $("#backdrop").classList.remove("open");
  $("#editor").classList.remove("open");
  $("#login-dialog").classList.remove("open");
  document.body.classList.remove("lock");
  editing = null;
}
function openEditor(path) {
  if (!admin || !current) return;
  editing = { ...path };
  const item = getItem(path),
    root = path.type === "root",
    course = path.type === "course";
  $("#editor-title").textContent =
    "Editar " +
    {
      root: "curso",
      module: "módulo",
      unit: "unidade curricular",
      course: "curso Cisco",
    }[path.type];
  $("#field-name").value = item.name || "";
  $("#field-institution").value = item.institution || "";
  $("#field-hours").value = item.hours ?? "";
  $("#field-level").value = item.level || "Complementar";
  $("#field-description").value = item.description || "";
  $("#field-url").value = item.url || "";
  document.querySelectorAll(".root-field").forEach((e) => (e.hidden = !root));
  $(".hours-field").hidden = path.type === "module";
  document
    .querySelectorAll(".course-field")
    .forEach((e) => (e.hidden = !course));
  $("#delete-item").hidden = root;
  $("#ppc-status").textContent = current.has_ppc
    ? "PPC já anexado. Escolha outro arquivo para substituí-lo."
    : "Nenhum PPC anexado.";
  $("#field-ppc").value = "";
  const labels = {
    root: ["Adicionar módulo", "Novo módulo"],
    module: ["Adicionar unidade curricular", "Nova unidade curricular"],
    unit: ["Adicionar curso Cisco", "Novo curso Cisco"],
  }[path.type];
  $("#add-section").hidden = !labels;
  if (labels) {
    $("#add-title").textContent = labels[0];
    $("#add-child").textContent = labels[1];
  }
  $("#reuse-section").hidden = path.type !== "unit";
  if (path.type === "unit") renderReusableCourses();
  openLayer("#editor");
  setTimeout(() => $("#field-name").focus(), 50);
}

$("#edit-form").onsubmit = async (event) => {
  event.preventDefault();
  if (!editing) return;
  const item = getItem(editing),
    root = editing.type === "root";
  item.name = $("#field-name").value.trim();
  if (root) {
    item.institution = $("#field-institution").value.trim();
    current.name = item.name;
    current.institution = item.institution;
    current.workload = Number($("#field-hours").value) || 0;
    item.hours = current.workload;
  } else if (editing.type !== "module")
    item.hours = Number($("#field-hours").value) || 0;
  if (editing.type === "course") {
    item.level = $("#field-level").value;
    item.description = $("#field-description").value.trim();
    item.url = $("#field-url").value.trim();
  }
  const file = $("#field-ppc").files[0];
  if (file) {
    try {
      pendingPdf = await readPdf(file);
      current.has_ppc = true;
    } catch (error) {
      return notify(error.message);
    }
  }
  markDirty();
  renderPicker();
  render();
  closeLayers();
  notify("Alteração aplicada. Clique em salvar no banco.");
};
function readPdf(file) {
  return new Promise((resolve, reject) => {
    if (file.type !== "application/pdf")
      return reject(new Error("Selecione um arquivo PDF."));
    if (file.size > 3 * 1024 * 1024)
      return reject(new Error("O PDF deve ter no máximo 3 MB."));
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: reader.result });
    reader.onerror = () => reject(new Error("Não foi possível ler o PDF."));
    reader.readAsDataURL(file);
  });
}
$("#add-child").onclick = (event) => {
  event.preventDefault();
  if (!editing) return;
  let next;
  if (editing.type === "root") {
    const a = current.map_data.modules;
    a.push({ name: "Novo módulo", units: [] });
    next = { type: "module", mi: a.length - 1 };
  } else if (editing.type === "module") {
    const a = current.map_data.modules[editing.mi].units;
    a.push({ name: "Nova unidade curricular", hours: 0, courses: [] });
    next = { type: "unit", mi: editing.mi, ui: a.length - 1 };
  } else {
    const a = current.map_data.modules[editing.mi].units[editing.ui].courses;
    a.push({
      name: "Novo curso Cisco",
      hours: 0,
      level: "Complementar",
      description: "",
      url: "",
    });
    next = { type: "course", mi: editing.mi, ui: editing.ui, ci: a.length - 1 };
  }
  expanded.add(nodeId(editing));
  markDirty();
  draw();
  openEditor(next);
};
$("#reuse-course-button").onclick = () => {
  if (!editing || editing.type !== "unit") return;
  const catalog = reusableCourses();
  const selected = catalog[Number($("#reuse-course").value)];
  if (!selected) return notify("Nenhum curso disponível para reutilização.");
  const copy = JSON.parse(JSON.stringify(selected.course));
  current.map_data.modules[editing.mi].units[editing.ui].courses.push(copy);
  expanded.add(nodeId(editing));
  markDirty();
  draw();
  renderReusableCourses();
  notify(`“${copy.name}” foi copiado para esta unidade curricular.`);
};
$("#delete-item").onclick = () => {
  if (!editing || editing.type === "root") return;
  const value = getItem(editing);
  if (!confirm(`Excluir “${value.name}” e todos os itens internos?`)) return;
  if (editing.type === "module") current.map_data.modules.splice(editing.mi, 1);
  else if (editing.type === "unit")
    current.map_data.modules[editing.mi].units.splice(editing.ui, 1);
  else
    current.map_data.modules[editing.mi].units[editing.ui].courses.splice(
      editing.ci,
      1,
    );
  markDirty();
  draw();
  closeLayers();
};

$("#save").onclick = async () => {
  if (!current) return;
  const button = $("#save");
  button.disabled = true;
  try {
    const payload = {
      name: current.map_data.name,
      institution: current.map_data.institution,
      workload: current.map_data.hours,
      map: current.map_data,
      pdf: pendingPdf,
    };
    const result = await api(
      `/api/maps${current.id ? `?id=${encodeURIComponent(current.id)}` : ""}`,
      { method: current.id ? "PUT" : "POST", body: JSON.stringify(payload) },
    );
    pendingPdf = undefined;
    dirty = false;
    button.textContent = "Salvar no banco";
    await loadMaps(result.id || current.id);
    history.replaceState({}, "", `/mapa/${result.id || current.id}`);
    notify("Mapa salvo no TiDB.");
  } catch (error) {
    notify(error.message);
  } finally {
    button.disabled = false;
  }
};
$("#new-map").onclick = () => {
  if (dirty && !confirm("Descartar alterações ainda não salvas?")) return;
  current = {
    id: null,
    name: "Novo curso",
    institution: "",
    workload: 0,
    has_ppc: false,
    map_data: { name: "Novo curso", institution: "", hours: 0, modules: [] },
  };
  pendingPdf = undefined;
  dirty = true;
  expanded = new Set(["r"]);
  render();
  openEditor({ type: "root" });
};
$("#delete-map").onclick = async () => {
  if (
    !current?.id ||
    !confirm(`Excluir permanentemente o mapa “${current.name}” e seu PPC?`)
  )
    return;
  try {
    await api(`/api/maps?id=${encodeURIComponent(current.id)}`, {
      method: "DELETE",
    });
    current = null;
    await loadMaps();
    history.replaceState({}, "", "/");
    notify("Mapa excluído.");
  } catch (error) {
    notify(error.message);
  }
};

$("#map-select").onchange = async (event) => {
  if (dirty && !confirm("Descartar alterações ainda não salvas?")) {
    event.target.value = current?.id || "";
    return;
  }
  current = maps.find((m) => m.id === event.target.value);
  dirty = false;
  pendingPdf = undefined;
  expanded = new Set(["r"]);
  history.pushState({}, "", `/mapa/${current.id}`);
  render();
};
$("#ppc").onclick = () =>
  window.open(
    `/api/ppc?id=${encodeURIComponent(current.id)}`,
    "_blank",
    "noopener",
  );
$("#export-html").onclick = downloadCurrentCourse;
$("#export-map-html").onclick = downloadCurrentMap;
$("#edit-map").onclick = () => openEditor({ type: "root" });
$("#login").onclick = () => {
  openLayer("#login-dialog");
  $("#login-error").textContent = "";
  setTimeout(() => $("#login-user").focus(), 50);
};
$("#login-form").onsubmit = async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  try {
    await api("/api/auth", {
      method: "POST",
      body: JSON.stringify({
        user: $("#login-user").value,
        password: $("#login-password").value,
      }),
    });
    admin = true;
    $("#login-password").value = "";
    closeLayers();
    setAdminUI();
    notify("Administração liberada.");
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
};
$("#logout").onclick = async () => {
  await api("/api/auth", { method: "DELETE" });
  admin = false;
  dirty = false;
  setAdminUI();
  notify("Sessão encerrada.");
};
document.querySelectorAll(".close").forEach((b) => (b.onclick = closeLayers));
$("#backdrop").onclick = closeLayers;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeLayers();
});
$("#expand").onclick = () => {
  expanded = new Set(["r"]);
  current?.map_data.modules.forEach((m, mi) => {
    expanded.add(`m${mi}`);
    m.units.forEach((u, ui) => expanded.add(`u${mi}-${ui}`));
  });
  draw();
};
$("#collapse").onclick = () => {
  expanded = new Set(["r"]);
  draw();
};
$("#minus").onclick = () => {
  scale = Math.max(0.4, scale - 0.1);
  draw();
};
$("#plus").onclick = () => {
  scale = Math.min(1.6, scale + 0.1);
  draw();
};
let drag;
vp.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".node")) return;
  drag = [e.clientX, e.clientY, vp.scrollLeft, vp.scrollTop];
  vp.setPointerCapture(e.pointerId);
});
vp.addEventListener("pointermove", (e) => {
  if (drag) {
    vp.scrollLeft = drag[2] + drag[0] - e.clientX;
    vp.scrollTop = drag[3] + drag[1] - e.clientY;
  }
});
vp.addEventListener("pointerup", () => (drag = null));
vp.addEventListener("pointercancel", () => (drag = null));
window.addEventListener("resize", lines);
window.addEventListener("popstate", () => loadMaps());
start();
