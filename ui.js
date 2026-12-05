/* badge creator mobile — UI layer over engine.js */
"use strict";
(function () {
const E = window.BadgeEngine;
const TEMPLATES = window.BadgeTemplates;
const W = E.W, H = E.H;
const $ = (id) => document.getElementById(id);

window.onerror = function (msg, src, line) {
  const el = $("err");
  el.style.display = "block";
  el.textContent = "JS error: " + msg + " (" + (src || "").split("/").pop() + ":" + line + ")";
};

// ---------------------------------------------------------------- state
let scene = TEMPLATES[1][1]();
let t = 0, playing = true, sel = scene.layers.length - 1;
let codeDirty = false;
let sceneHistory = [], sceneHistoryIndex = -1, historyTimer = null;
let savedColors = [];
try {
  const storedColors = JSON.parse(localStorage.getItem("badge-color-palette") || "[]");
  if (Array.isArray(storedColors)) savedColors = storedColors.filter(color => /^#[0-9a-f]{6}$/i.test(color));
} catch (ex) { /* start with an empty palette */ }
let paletteTarget = "";
const pix = { frame: 0, brush: [255, 255, 255, 255], size: 1, eraser: false, onion: true, scrubbed: false, undo: [] };
let lastTick = performance.now();

const view = $("view"), vctx = view.getContext("2d");
const actual = $("actual"), actx = actual.getContext("2d");
let canvasTool = "move";
function setCanvasTool(tool) {
  canvasTool = tool === "draw" ? "draw" : "move";
  $("quick-move").classList.toggle("active", canvasTool === "move");
  $("quick-draw").classList.toggle("active", canvasTool === "draw");
  view.style.cursor = canvasTool === "move" ? "grab" : "crosshair";
}
const off = document.createElement("canvas");
off.width = W; off.height = H;
const octx = off.getContext("2d");
const imgData = octx.createImageData(W, H);

function editingLayer() {
  const l = scene.layers[sel];
  return l && l.constructor.TYPE === "PixelArt" ? l : null;
}

// ---------------------------------------------------------------- render
function tick(now) {
  const dt = Math.min((now - lastTick) / 1000, 0.1);
  lastTick = now;
  const ed = editingLayer();
  if (ed && !playing && !pix.scrubbed) t = ((pix.frame + 0.001) / Math.max(ed.fps, 0.001)) % scene.duration;
  else if (playing) t = (t + dt) % scene.duration;
  draw();
  requestAnimationFrame(tick);
}
function draw() {
  const frame = scene.render(t);
  imgData.data.set(frame.d);
  octx.putImageData(imgData, 0, 0);
  vctx.imageSmoothingEnabled = false;
  vctx.clearRect(0, 0, view.width, view.height);
  vctx.drawImage(off, 0, 0, view.width, view.height);
  const ed = editingLayer();
  if (ed && !playing && canvasTool === "draw") {
    const z = view.width / W;
    if (pix.onion && ed.nFrames() > 1) { // ghost of previous frame
      const prev = ed.frames[(pix.frame - 1 + ed.nFrames()) % ed.nFrames()];
      const g = octx.createImageData(W, H);
      g.data.set(prev);
      const oc = document.createElement("canvas");
      oc.width = W; oc.height = H;
      oc.getContext("2d").putImageData(g, 0, 0);
      vctx.globalAlpha = 0.35;
      vctx.drawImage(oc, ed.offset_x * z, ed.offset_y * z, view.width, view.height);
      vctx.globalAlpha = 1;
    }
    vctx.strokeStyle = "rgba(255,255,255,0.10)";
    vctx.lineWidth = 1;
    vctx.beginPath();
    for (let gx = 0; gx <= W; gx++) { vctx.moveTo(gx * z + 0.5, 0); vctx.lineTo(gx * z + 0.5, H * z); }
    for (let gy = 0; gy <= H; gy++) { vctx.moveTo(0, gy * z + 0.5); vctx.lineTo(W * z, gy * z + 0.5); }
    vctx.stroke();
  }
  actx.imageSmoothingEnabled = false;
  actx.clearRect(0, 0, W, H);
  actx.drawImage(off, 0, 0);
  $("timeline").value = Math.floor(t / scene.duration * 1000);
  $("timelbl").textContent = t.toFixed(2) + "s";
}
function fitCanvas() {
  const w = $("stage").clientWidth - 2;
  const z = Math.max(2, Math.floor(w / W));
  view.width = W * z; view.height = H * z;
  view.style.width = (W * z) + "px";
}
window.addEventListener("resize", fitCanvas);

// ---------------------------------------------------------------- transport
function setPlaying(on) {
  playing = on;
  $("play").textContent = playing ? "⏸" : "▶";
}
$("play").onclick = () => setPlaying(!playing);
$("timeline").oninput = (e) => {
  setPlaying(false);
  pix.scrubbed = true;
  t = e.target.value / 1000 * scene.duration;
};
$("dur").onchange = (e) => { scene.duration = parseFloat(e.target.value) || 4; autosave(); };

// ---------------------------------------------------------------- tabs
for (const name of ["layers", "props", "code", "export"]) {
  $("tab-" + name).onclick = () => {
    for (const n of ["layers", "props", "code", "export"]) {
      $("tab-" + n).classList.toggle("on", n === name);
      $("p-" + n).classList.toggle("on", n === name);
    }
  };
}
function showProps() { $("tab-props").click(); }

// ---------------------------------------------------------------- templates
const tplSel = $("tpl");
let activeTemplate = 1;
TEMPLATES.forEach(([name], i) => {
  const o = document.createElement("option");
  o.value = i; o.textContent = name;
  tplSel.appendChild(o);
});
tplSel.value = 1;
tplSel.onchange = () => loadTemplate(parseInt(tplSel.value, 10));
const examples = $("template-examples");
const exampleStart = Math.max(0, TEMPLATES.length - 5);
TEMPLATES.slice(exampleStart).forEach(([name, makeScene], offset) => {
  const index = exampleStart + offset;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "example-button";
  button.setAttribute("aria-label", "Use " + name + " template");
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const context = canvas.getContext("2d");
  const preview = makeScene().render(0);
  context.putImageData(new ImageData(preview.d, W, H), 0, 0);
  const label = document.createElement("span");
  label.textContent = name;
  button.append(canvas, label);
  button.onclick = () => loadTemplate(index);
  examples.appendChild(button);
});
function loadTemplate(i) {
  activeTemplate = i;
  tplSel.value = i;
  examples.querySelectorAll(".example-button").forEach((button, offset) => {
    button.classList.toggle("active", exampleStart + offset === i);
  });
  scene = TEMPLATES[i][1]();
  t = 0; sel = scene.layers.length - 1;
  setCanvasTool("move");
  $("dur").value = scene.duration;
  setPlaying(true);
  rebuildLayers(); rebuildProps(); autosave();
}

// ---------------------------------------------------------------- layers
const addSel = $("addsel");
for (const [key, label] of E.CATEGORIES) {
  const og = document.createElement("optgroup");
  og.label = label;
  for (const type in E.REGISTRY) {
    const cls = E.REGISTRY[type];
    if (cls.CATEGORY === key) {
      const o = document.createElement("option");
      o.value = type; o.textContent = cls.LABEL;
      og.appendChild(o);
    }
  }
  addSel.appendChild(og);
}
$("addbtn").onclick = () => {
  scene.layers.push(new E.REGISTRY[addSel.value]({}));
  sel = scene.layers.length - 1;
  setCanvasTool("move");
  rebuildLayers(); rebuildProps(); showProps(); autosave();
};
function deleteLayer(index) {
  if (index < 0 || index >= scene.layers.length) return;
  scene.layers.splice(index, 1);
  if (sel === index) sel = Math.min(index, scene.layers.length - 1);
  else if (sel > index) sel--;
  setCanvasTool("move");
  rebuildLayers(); rebuildProps(); autosave();
}
$("ldel").onclick = () => deleteLayer(sel);
$("lup").onclick = () => moveLayer(1);
$("ldown").onclick = () => moveLayer(-1);
$("lduplicate").onclick = () => duplicateLayer(sel);
$("history-undo").onclick = undoScene;
$("history-redo").onclick = redoScene;
function moveLayer(d) {
  const j = sel + d;
  if (sel < 0 || j < 0 || j >= scene.layers.length) return;
  const L = scene.layers;
  [L[sel], L[j]] = [L[j], L[sel]];
  sel = j;
  rebuildLayers(); autosave();
}
function duplicateLayer(index) {
  if (index < 0 || index >= scene.layers.length) return;
  const original = scene.layers[index];
  const copy = E.Scene.fromDict({
    name: scene.name, duration: scene.duration, layers: [original.toDict()]
  }).layers[0];
  copy.name = original.name + " copy";
  scene.layers.splice(index + 1, 0, copy);
  sel = index + 1;
  rebuildLayers(); rebuildProps(); autosave();
}
function reorderLayer(sourceIndex, targetIndex, insertAfter) {
  if (sourceIndex === targetIndex) return;
  const dragged = scene.layers[sourceIndex];
  const target = scene.layers[targetIndex];
  if (!dragged || !target) return;
  const selected = scene.layers[sel];
  const visualOrder = scene.layers.slice().reverse();
  visualOrder.splice(visualOrder.indexOf(dragged), 1);
  const targetPosition = visualOrder.indexOf(target);
  visualOrder.splice(targetPosition + (insertAfter ? 1 : 0), 0, dragged);
  scene.layers = visualOrder.reverse();
  sel = scene.layers.indexOf(selected);
  rebuildLayers(); autosave();
}
function rebuildLayers() {
  if ($("project-name")) $("project-name").value = scene.name;
  const ul = $("layerlist");
  ul.innerHTML = "";
  let dragIndex = -1;
  for (let i = scene.layers.length - 1; i >= 0; i--) {
    const layer = scene.layers[i];
    const li = document.createElement("li");
    li.draggable = true;
    li.ondragstart = (event) => {
      dragIndex = i;
      event.dataTransfer.effectAllowed = "move";
      li.classList.add("dragging");
    };
    li.ondragover = (event) => { event.preventDefault(); li.classList.add("drag-over"); };
    li.ondragleave = () => li.classList.remove("drag-over");
    li.ondrop = (event) => {
      event.preventDefault();
      li.classList.remove("drag-over");
      if (dragIndex >= 0) {
        const bounds = li.getBoundingClientRect();
        reorderLayer(dragIndex, i, event.clientY >= bounds.top + bounds.height / 2);
      }
    };
    li.ondragend = () => { li.classList.remove("dragging", "drag-over"); };
    if (i === sel) li.classList.add("sel");
    li.onclick = () => { sel = i; setCanvasTool("move"); rebuildLayers(); rebuildProps(); };
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.checked = layer.visible;
    cb.setAttribute("aria-label", "Show " + layer.name);
    cb.onclick = (event) => event.stopPropagation();
    cb.onchange = () => { layer.visible = cb.checked; autosave(); };
    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "layer-select";
    choose.textContent = layer.name;
    choose.setAttribute("aria-label", "Select " + layer.name);
    if (i === sel) choose.setAttribute("aria-current", "true");
    choose.onclick = (event) => { event.stopPropagation(); sel = i; setCanvasTool("move"); rebuildLayers(); rebuildProps(); };
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "layer-edit";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", "Edit " + layer.name);
    edit.onclick = (event) => { event.stopPropagation(); sel = i; setCanvasTool("move"); rebuildLayers(); rebuildProps(); showProps(); };
    const duplicate = document.createElement("button");
    duplicate.type = "button";
    duplicate.className = "layer-duplicate";
    duplicate.textContent = "Duplicate";
    duplicate.setAttribute("aria-label", "Duplicate " + layer.name);
    duplicate.onclick = (event) => { event.stopPropagation(); duplicateLayer(i); };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "layer-delete";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", "Delete " + layer.name);
    remove.onclick = (event) => { event.stopPropagation(); deleteLayer(i); };
    li.appendChild(cb); li.appendChild(choose); li.appendChild(edit); li.appendChild(duplicate); li.appendChild(remove);
    ul.appendChild(li);
  }
}

// ---------------------------------------------------------------- props
const rgbToHex = (c) => "#" + c.slice(0, 3).map(v =>
  Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const hexToRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16),
                         parseInt(h.slice(5, 7), 16)];
function buildPaletteEditor(layer) {
  const colorParams = layer.constructor.PARAMS.filter(param => param.kind === "color");
  if (!colorParams.length) return null;
  if (!colorParams.some(param => param.name === paletteTarget)) paletteTarget = colorParams[0].name;

  const box = document.createElement("section");
  box.className = "palette-manager";
  const heading = document.createElement("h3");
  heading.textContent = "Saved colors";
  box.appendChild(heading);

  const controls = document.createElement("div");
  controls.className = "palette-controls";
  if (colorParams.length > 1) {
    const target = document.createElement("select");
    target.setAttribute("aria-label", "Color property to apply swatches to");
    for (const param of colorParams) {
      const option = document.createElement("option");
      option.value = param.name; option.textContent = param.label;
      target.appendChild(option);
    }
    target.value = paletteTarget;
    target.onchange = () => { paletteTarget = target.value; };
    controls.appendChild(target);
  }
  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Save current color";
  save.onclick = () => {
    const color = rgbToHex(layer[paletteTarget]);
    if (!savedColors.includes(color)) savedColors.push(color);
    if (savedColors.length > 12) savedColors.shift();
    try { localStorage.setItem("badge-color-palette", JSON.stringify(savedColors)); }
    catch (ex) { /* palette remains available until this page closes */ }
    rebuildProps();
  };
  controls.appendChild(save);
  box.appendChild(controls);

  const swatches = document.createElement("div");
  swatches.className = "palette-swatches";
  for (const color of savedColors) {
    const item = document.createElement("div");
    item.className = "palette-item";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "palette-swatch";
    apply.style.backgroundColor = color;
    apply.setAttribute("aria-label", "Apply color " + color);
    apply.title = "Apply " + color;
    apply.onclick = () => {
      layer[paletteTarget] = hexToRGB(color);
      autosave(); rebuildProps();
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "palette-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove color " + color);
    remove.onclick = () => {
      savedColors = savedColors.filter(saved => saved !== color);
      try { localStorage.setItem("badge-color-palette", JSON.stringify(savedColors)); }
      catch (ex) { /* palette remains available until this page closes */ }
      rebuildProps();
    };
    item.append(apply, remove);
    swatches.appendChild(item);
  }
  if (savedColors.length) box.appendChild(swatches);
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Save a layer color, then reuse it on this or another layer.";
  box.appendChild(hint);
  return box;
}
function rebuildProps() {
  const box = $("props");
  box.innerHTML = "";
  $("pixtools").innerHTML = "";
  const layer = scene.layers[sel];
  if (!layer) { box.innerHTML = "<div class='hint'>No layer selected.</div>"; return; }
  const nameRow = row("name");
  const nameIn = document.createElement("input");
  nameIn.type = "text"; nameIn.value = layer.name;
  nameIn.oninput = () => { layer.name = nameIn.value; rebuildLayers(); autosave(); };
  nameRow.appendChild(nameIn); box.appendChild(nameRow);
  const paletteEditor = buildPaletteEditor(layer);
  if (paletteEditor) box.appendChild(paletteEditor);
  const animatable = layer.constructor.TYPE === "PixelArt" || layer.constructor.TYPE === "ShapeLayer";
  const colorMode = layer.animation === "Color fade" || layer.animation === "Color swap";
  for (const p of layer.constructor.PARAMS) {
    if (p.name === "scale") {
      const heading = document.createElement("h3");
      heading.className = "prop-heading";
      heading.textContent = "Transform";
      box.appendChild(heading);
    }
    if (layer.constructor.TYPE === "ShapeLayer" && p.name === "x") {
      const heading = document.createElement("h3");
      heading.className = "prop-heading";
      heading.textContent = "Position";
      box.appendChild(heading);
    }
    if (layer.constructor.TYPE === "ShapeLayer" && p.name === "w") {
      const heading = document.createElement("h3");
      heading.className = "prop-heading";
      heading.textContent = "Size";
      box.appendChild(heading);
    }
    if (p.name === "offset_x" && layer.constructor.TYPE !== "ShapeLayer") {
      const heading = document.createElement("h3");
      heading.className = "prop-heading";
      heading.textContent = "Position";
      box.appendChild(heading);
    }
    if (animatable) {
      if ((p.name === "animation_speed" || p.name === "animation_phase") && layer.animation === "None") continue;
      if (p.name === "pulse_amount" && layer.animation !== "Pulse") continue;
      if (["color_a", "color_b", "alternate_fill"].includes(p.name) && !colorMode) continue;
      if (p.name === "animation") {
        const heading = document.createElement("h3");
        heading.className = "prop-heading";
        heading.textContent = "Animation";
        box.appendChild(heading);
      }
    }
    const r = row(p.label);
    let w;
    if (p.kind === "int" || p.kind === "float") {
      w = document.createElement("input");
      w.type = "number";
      w.dataset.prop = p.name;
      if (p.extra) { w.min = p.extra[0]; w.max = p.extra[1]; w.step = p.extra[2]; }
      else w.step = p.kind === "int" ? 1 : 0.1;
      w.value = layer[p.name];
      w.oninput = () => {
        const v = p.kind === "int" ? parseInt(w.value, 10) : parseFloat(w.value);
        if (!isNaN(v)) { layer[p.name] = v; autosave(); }
      };
      const axis = p.name === "x" || p.name === "offset_x" ? "x"
        : p.name === "y" || p.name === "offset_y" ? "y" : null;
      if (axis) {
        const control = document.createElement("div");
        control.className = "nudge-control";
        control.appendChild(w);
        const directions = axis === "x"
          ? [{ glyph: "←", name: "left", amount: -1 }, { glyph: "→", name: "right", amount: 1 }]
          : [{ glyph: "↑", name: "up", amount: -1 }, { glyph: "↓", name: "down", amount: 1 }];
        for (const direction of directions) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "position-nudge";
          button.textContent = direction.glyph;
          button.title = "Nudge " + p.label + " " + direction.name + " 1 pixel";
          button.setAttribute("aria-label", button.title);
          button.onclick = () => {
            const value = Number(w.value) + direction.amount;
            const min = p.extra ? p.extra[0] : -Infinity;
            const max = p.extra ? p.extra[1] : Infinity;
            layer[p.name] = Math.max(min, Math.min(max, value));
            w.value = layer[p.name];
            autosave();
          };
          control.appendChild(button);
        }
        r.appendChild(control);
      } else {
        r.appendChild(w);
      }
    } else if (p.kind === "bool") {
      w = document.createElement("input");
      w.type = "checkbox"; w.checked = !!layer[p.name];
      w.style.flex = "0 0 24px"; w.style.height = "24px";
      w.onchange = () => { layer[p.name] = w.checked; autosave(); };
    } else if (p.kind === "color") {
      w = document.createElement("input");
      w.type = "color"; w.value = rgbToHex(layer[p.name]);
      w.oninput = () => { layer[p.name] = hexToRGB(w.value); autosave(); };
    } else if (p.kind === "choice") {
      w = document.createElement("select");
      for (const opt of p.extra) {
        const o = document.createElement("option");
        o.value = o.textContent = opt;
        w.appendChild(o);
      }
      w.value = layer[p.name];
      w.onchange = () => {
        layer[p.name] = w.value; autosave();
        if (animatable && p.name === "animation") rebuildProps();
      };
    } else {
      w = document.createElement("input");
      w.type = "text"; w.value = layer[p.name];
      w.oninput = () => { layer[p.name] = w.value; autosave(); };
    }
    if (!r.contains(w)) r.appendChild(w);
    box.appendChild(r);
  }
  const moveHint = document.createElement("p");
  moveHint.className = "hint";
  moveHint.textContent = "Use Move to drag this layer on the canvas, or enter an exact offset here.";
  box.appendChild(moveHint);
  if (animatable && colorMode && layer.constructor.TYPE === "PixelArt") {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "Color animation recolors every painted pixel. Use separate drawing layers for independent colors.";
    box.appendChild(hint);
  }
  if (animatable && layer.animation !== "None") {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "Press Play to preview this layer's animation.";
    box.appendChild(hint);
  }
  if (layer.constructor.TYPE === "PixelArt") {
    setPlaying(false);
    pix.scrubbed = false;
    pix.frame = Math.min(pix.frame, layer.nFrames() - 1);
    pix.undo.length = 0;
    buildPixTools(layer);
  }
  function row(labelText) {
    const r = document.createElement("div");
    r.className = "row";
    const l = document.createElement("label");
    l.textContent = labelText;
    r.appendChild(l);
    return r;
  }
}

// ---------------------------------------------------------------- pixel editor
function buildPixTools(layer) {
  const box = $("pixtools");
  box.innerHTML =
    "<div class='grp'><h3>Pixel editor — draw on the preview</h3>" +
    "<div class='row'><span id='pxlbl' style='flex:1'></span>" +
    "<button id='pxprev'>◀</button><button id='pxnext'>▶</button></div>" +
    "<div class='row'><button id='pxblank'>+ blank</button><button id='pxdup'>+ dup</button>" +
    "<button id='pxdel'>del</button><button id='pxclear'>clear</button></div>" +
    "<div class='row'><label>brush</label><input id='pxcolor' type='color' value='" +
    rgbToHex(pix.brush) + "'></div>" +
    "<div class='row'><button id='pxeraser'>Eraser: off</button>" +
    "<button id='pxonion'>Onion: " + (pix.onion ? "on" : "off") + "</button>" +
    "<button id='pxundo'>Undo</button></div>" +
    "<div class='hint'>Tap/drag on the big preview to paint. Frames animate at the " +
    "layer's frame rate. Choose an animation above to pulse, blink, or change colors.</div></div>";
  const sync = () => {
    $("pxlbl").textContent = "frame " + (pix.frame + 1) + " / " + layer.nFrames();
    $("pxeraser").textContent = "Eraser: " + (pix.eraser ? "ON" : "off");
    $("pxonion").textContent = "Onion: " + (pix.onion ? "on" : "off");
  };
  $("pxprev").onclick = () => { setPlaying(false); pix.scrubbed = false; pix.frame = (pix.frame - 1 + layer.nFrames()) % layer.nFrames(); pix.undo.length = 0; sync(); };
  $("pxnext").onclick = () => { setPlaying(false); pix.scrubbed = false; pix.frame = (pix.frame + 1) % layer.nFrames(); pix.undo.length = 0; sync(); };
  $("pxblank").onclick = () => { setPlaying(false); pix.scrubbed = false; layer.addFrame(); pix.frame = layer.nFrames() - 1; sync(); autosave(); };
  $("pxdup").onclick = () => { setPlaying(false); pix.scrubbed = false; layer.addFrame(pix.frame); pix.frame = layer.nFrames() - 1; sync(); autosave(); };
  $("pxdel").onclick = () => { setPlaying(false); pix.scrubbed = false; layer.deleteFrame(pix.frame); pix.frame = Math.min(pix.frame, layer.nFrames() - 1); sync(); autosave(); };
  $("pxclear").onclick = () => { setPlaying(false); pix.scrubbed = false; beginStroke(layer); layer.clearFrame(pix.frame); autosave(); };
  $("pxcolor").oninput = (e) => { pix.brush = hexToRGB(e.target.value).concat([255]); };
  $("pxeraser").onclick = () => { pix.eraser = !pix.eraser; sync(); };
  $("pxonion").onclick = () => { pix.onion = !pix.onion; sync(); };
  $("pxundo").onclick = () => {
    const u = pix.undo.pop();
    if (u && u.frame < layer.nFrames()) { layer.frames[u.frame] = u.data; autosave(); }
  };
  sync();
}
function beginStroke(layer) {
  pix.undo.push({ frame: pix.frame, data: new Uint8ClampedArray(layer.frames[pix.frame]) });
  if (pix.undo.length > 40) pix.undo.shift();
}
let lastPaint = null;
function paintAt(clientX, clientY) {
  const layer = editingLayer();
  if (!layer) return;
  const r = view.getBoundingClientRect();
  const x = Math.floor((clientX - r.left) / r.width * W) - Math.round(layer.offset_x || 0);
  const y = Math.floor((clientY - r.top) / r.height * H) - Math.round(layer.offset_y || 0);
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const stamp = (px, py) => {
    const radius = Math.floor((pix.size - 1) / 2);
    for (let yy = 0; yy < pix.size; yy++)
      for (let xx = 0; xx < pix.size; xx++)
        layer.setPixel(pix.frame, px + xx - radius, py + yy - radius,
          pix.eraser ? [0, 0, 0, 0] : pix.brush);
  };
  if (lastPaint) {
    const steps = Math.max(Math.abs(x - lastPaint.x), Math.abs(y - lastPaint.y));
    for (let i = 1; i <= steps; i++)
      stamp(Math.round(lastPaint.x + (x - lastPaint.x) * i / steps),
            Math.round(lastPaint.y + (y - lastPaint.y) * i / steps));
  } else stamp(x, y);
  lastPaint = { x, y };
}
let stroking = false, moving = null;
function moveAt(clientX, clientY) {
  if (!moving) return;
  const r = view.getBoundingClientRect();
  moving.layer.offset_x = Math.max(-W, Math.min(W,
    moving.x + Math.round((clientX - moving.clientX) / r.width * W)));
  moving.layer.offset_y = Math.max(-H, Math.min(H,
    moving.y + Math.round((clientY - moving.clientY) / r.height * H)));
  const xInput = document.querySelector('#props [data-prop="offset_x"]');
  const yInput = document.querySelector('#props [data-prop="offset_y"]');
  if (xInput) xInput.value = moving.layer.offset_x;
  if (yInput) yInput.value = moving.layer.offset_y;
}
view.addEventListener("pointerdown", (e) => {
  const layer = scene.layers[sel];
  if (!layer) return;
  if (canvasTool === "move") {
    e.preventDefault();
    setPlaying(false);
    view.setPointerCapture(e.pointerId);
    moving = { layer, clientX: e.clientX, clientY: e.clientY,
      x: layer.offset_x || 0, y: layer.offset_y || 0 };
    view.style.cursor = "grabbing";
    return;
  }
  if (layer.constructor.TYPE !== "PixelArt") return;
  e.preventDefault();
  if (playing) {
    pix.frame = Math.floor(t * layer.fps) % layer.nFrames();
    setPlaying(false);
    if ($("pxlbl")) $("pxlbl").textContent = "frame " + (pix.frame + 1) + " / " + layer.nFrames();
  }
  if (pix.scrubbed) {
    pix.frame = Math.floor(t * layer.fps) % layer.nFrames();
    pix.scrubbed = false;
  }
  view.setPointerCapture(e.pointerId);
  stroking = true;
  lastPaint = null;
  beginStroke(layer);
  paintAt(e.clientX, e.clientY);
});
view.addEventListener("pointermove", (e) => {
  if (moving) { e.preventDefault(); moveAt(e.clientX, e.clientY); return; }
  if (stroking) { e.preventDefault(); paintAt(e.clientX, e.clientY); }
});
function endPointer() {
  if (moving || stroking) autosave();
  moving = null; stroking = false; lastPaint = null;
  view.style.cursor = canvasTool === "move" ? "grab" : "crosshair";
}
view.addEventListener("pointerup", endPointer);
view.addEventListener("pointercancel", endPointer);

// ---------------------------------------------------------------- save/export
function saveFile(name, mime, u8) {
  if (window.AndroidBridge && window.AndroidBridge.saveFile) {
    window.AndroidBridge.saveFile(name, mime, E.b64encode(u8));
    return;
  }
  const blob = new Blob([u8], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const strBytes = (s) => new TextEncoder().encode(s);
$("expgif").onclick = () => {
  const fps = parseInt($("giffps").value, 10);
  saveFile(scene.name + ".gif", "image/gif", E.exportGIF(scene, fps));
};
$("exppng").onclick = () => {
  off.toBlob((blob) => blob.arrayBuffer().then((buf) =>
    saveFile(scene.name + "-frame.png", "image/png", new Uint8Array(buf))));
};
$("expsheet").onclick = () => {
  const fps = 30;
  const n = Math.max(1, Math.round(scene.duration * fps));
  const c = document.createElement("canvas");
  c.width = W * n; c.height = H;
  const cx = c.getContext("2d");
  const id = cx.createImageData(W, H);
  for (let i = 0; i < n; i++) {
    id.data.set(scene.render(i / fps).d);
    cx.putImageData(id, i * W, 0);
  }
  c.toBlob((blob) => blob.arrayBuffer().then((buf) => {
    saveFile(scene.name + "-sheet.png", "image/png", new Uint8Array(buf));
    const css = ".badge-" + scene.name + " {\n  width: " + W + "px; height: " + H +
      "px;\n  background: url('" + scene.name + "-sheet.png') left center;\n" +
      "  image-rendering: pixelated;\n  animation: badge-" + scene.name + " " +
      scene.duration + "s steps(" + n + ") infinite;\n}\n@keyframes badge-" +
      scene.name + " { to { background-position: -" + (W * n) + "px 0; } }\n";
    saveFile(scene.name + "-sheet.css", "text/css", strBytes(css));
  }));
};
$("projsave").onclick = () =>
  saveFile(scene.name + ".json", "application/json",
           strBytes(JSON.stringify(scene.toDict())));
$("projload").onclick = () => $("projfile").click();
$("projfile").onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  f.text().then((txt) => loadProjectJSON(txt));
  e.target.value = "";
};
$("projpaste").onclick = () => loadProjectJSON($("projtext").value);
function escapeHTMLAttribute(value) {
  return String(value).replace(/[&"<>]/g, character => ({
    "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;"
  })[character]);
}
function embedHTML() {
  const filename = escapeHTMLAttribute(scene.name + ".gif");
  const alt = escapeHTMLAttribute(scene.name + " 88x31 badge");
  return '<img src="' + filename + '" width="' + W + '" height="' + H + '" alt="' + alt + '">';
}
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextFallback(text));
  }
  return Promise.resolve(copyTextFallback(text));
}
function copyTextFallback(text) {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch (ex) { copied = false; }
  field.remove();
  return copied;
}
$("copy-embed").onclick = async () => {
  const markup = embedHTML();
  $("embed-code").value = markup;
  const copied = await copyText(markup);
  $("embed-status").textContent = copied ? "Embed HTML copied." : "Select and copy the snippet above.";
};
function makeShareURL() {
  const bytes = strBytes(JSON.stringify(scene.toDict()));
  const encoded = E.b64encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  if (encoded.length > 16000) throw new Error("This project is too large for a share link. Save the project JSON instead.");
  return location.href.split("#")[0] + "#project=" + encoded;
}
$("copy-share").onclick = async () => {
  try {
    const url = makeShareURL();
    $("share-link").value = url;
    const copied = await copyText(url);
    $("share-status").textContent = copied ? "Project link copied." : "Select and copy the link above.";
  } catch (ex) {
    $("share-status").textContent = ex.message;
  }
};
function restoreSharedProject() {
  const prefix = "#project=";
  if (!location.hash.startsWith(prefix)) return;
  try {
    let encoded = location.hash.slice(prefix.length).replace(/-/g, "+").replace(/_/g, "/");
    encoded += "=".repeat((4 - encoded.length % 4) % 4);
    const json = new TextDecoder().decode(E.b64decode(encoded));
    scene = parseProjectJSON(json);
    sel = scene.layers.length - 1;
    activeTemplate = -1;
  } catch (ex) { console.error("Could not load shared project:", ex); }
}
$("codetext").addEventListener("input", () => {
  codeDirty = true;
  setCodeStatus("Code has unapplied edits.");
});
$("codeapply").onclick = () => {
  try {
    replaceScene(parseProjectJSON($("codetext").value));
    codeDirty = false;
    autosave();
    setCodeStatus("Code applied. Preview and visual editor are in sync.");
  } catch (ex) {
    setCodeStatus("Could not apply code: " + ex.message);
  }
};
$("coderefresh").onclick = () => syncCodeEditor(true);
function setCodeStatus(message) {
  $("code-status").textContent = message;
}
function syncCodeEditor(force) {
  if (codeDirty && !force) return;
  $("codetext").value = JSON.stringify(scene.toDict(), null, 2);
  codeDirty = false;
  setCodeStatus("In sync with the visual editor.");
}
function parseProjectJSON(txt) {
  const data = JSON.parse(txt);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Project must be a JSON object.");
  }
  if (data.layers !== undefined && !Array.isArray(data.layers)) {
    throw new Error("Project layers must be an array.");
  }
  if (data.duration !== undefined && (!Number.isFinite(data.duration) || data.duration <= 0)) {
    throw new Error("Loop duration must be a positive number.");
  }
  return E.Scene.fromDict(data);
}
function replaceScene(nextScene) {
  scene = nextScene;
  t = 0; sel = scene.layers.length - 1;
  pix.frame = 0; pix.scrubbed = false; pix.undo.length = 0;
  setCanvasTool("move");
  $("dur").value = scene.duration;
  rebuildLayers(); rebuildProps(); setPlaying(true);
}
function loadProjectJSON(txt) {
  try {
    replaceScene(parseProjectJSON(txt));
    codeDirty = false;
    autosave();
  } catch (ex) { alert("Could not load project: " + ex.message); }
}
let autosaveTimer = null;
function autosave() {
  syncCodeEditor(false);
  queueHistorySnapshot();
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    try { localStorage.setItem("badge-autosave", JSON.stringify(scene.toDict())); }
    catch (ex) { /* storage unavailable — fine */ }
  }, 800);
}
function sceneSnapshot() { return JSON.stringify(scene.toDict()); }
function initializeHistory() {
  sceneHistory = [sceneSnapshot()];
  sceneHistoryIndex = 0;
  updateHistoryButtons();
}
function queueHistorySnapshot() {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(commitHistorySnapshot, 300);
  updateHistoryButtons();
}
function commitHistorySnapshot() {
  clearTimeout(historyTimer);
  historyTimer = null;
  const snapshot = sceneSnapshot();
  if (snapshot !== sceneHistory[sceneHistoryIndex]) {
    sceneHistory.splice(sceneHistoryIndex + 1);
    sceneHistory.push(snapshot);
    if (sceneHistory.length > 80) sceneHistory.shift();
    sceneHistoryIndex = sceneHistory.length - 1;
  }
  updateHistoryButtons();
}
function updateHistoryButtons() {
  if (sceneHistoryIndex < 0) return;
  const pending = sceneSnapshot() !== sceneHistory[sceneHistoryIndex];
  $("history-undo").disabled = sceneHistoryIndex <= 0 && !pending;
  $("history-redo").disabled = pending || sceneHistoryIndex >= sceneHistory.length - 1;
}
function restoreHistory(index) {
  if (index < 0 || index >= sceneHistory.length) return;
  sceneHistoryIndex = index;
  codeDirty = false;
  replaceScene(E.Scene.fromDict(JSON.parse(sceneHistory[index])));
  autosave();
  updateHistoryButtons();
}
function undoScene() {
  commitHistorySnapshot();
  if (sceneHistoryIndex > 0) restoreHistory(sceneHistoryIndex - 1);
}
function redoScene() {
  commitHistorySnapshot();
  if (sceneHistoryIndex < sceneHistory.length - 1) restoreHistory(sceneHistoryIndex + 1);
}
document.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
  if (event.target.closest("input, textarea, select, [contenteditable='true']")) return;
  const key = event.key.toLowerCase();
  if (key === "z") {
    event.preventDefault();
    if (event.shiftKey) redoScene(); else undoScene();
  } else if (key === "y") {
    event.preventDefault();
    redoScene();
  }
});
function tryRestore() {
  try {
    const s = localStorage.getItem("badge-autosave");
    if (s) {
      scene = E.Scene.fromDict(JSON.parse(s));
      sel = scene.layers.length - 1;
      activeTemplate = -1;
    }
  } catch (ex) { /* fall through to template */ }
}

// ---------------------------------------------------------------- external controls for the studio shell
window.BadgeStudio = {
  get scene() { return scene; },
  get selection() { return sel; },
  get pix() { return pix; },
  get tool() { return canvasTool; },
  addLayer(type) {
    const layer = new E.REGISTRY[type]({});
    scene.layers.push(layer);
    sel = scene.layers.length - 1;
    setCanvasTool("move");
    rebuildLayers(); rebuildProps(); showProps(); autosave();
    return layer;
  },
  selectLayer(index) {
    if (index < 0 || index >= scene.layers.length) return;
    sel = index; setCanvasTool("move"); rebuildLayers(); rebuildProps();
  },
  setTool: setCanvasTool,
  refresh() { rebuildLayers(); rebuildProps(); autosave(); },
  rename(name) { scene.name = name.trim() || "untitled"; autosave(); },
  save: autosave,
  setBrush(color) { pix.brush = hexToRGB(color).concat([255]); },
  setEraser(value) { pix.eraser = !!value; if ($("pxeraser")) $("pxeraser").textContent = "Eraser: " + (pix.eraser ? "ON" : "off"); },
  setBrushSize(value) { pix.size = Math.max(1, Math.min(8, Number(value) || 1)); },
  setTip(text) { if ($("canvas-tip")) $("canvas-tip").textContent = text; }
};
// ---------------------------------------------------------------- boot
tryRestore();
restoreSharedProject();
initializeHistory();
examples.querySelectorAll(".example-button").forEach((button, offset) => {
  button.classList.toggle("active", exampleStart + offset === activeTemplate);
});
$("dur").value = scene.duration;
syncCodeEditor(true);
fitCanvas();
setCanvasTool("move");
rebuildLayers();
rebuildProps();
requestAnimationFrame(tick);
})();
