(function () {
  "use strict";
  const studio = window.BadgeStudio;
  const $ = (id) => document.getElementById(id);
  const openEditor = () => {
    $("tab-props").click();
    if (window.innerWidth < 760) document.querySelector(".sidebar").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const syncName = () => { $("project-name").value = studio.scene.name; };
  syncName();

  $("project-name").addEventListener("input", (event) => studio.rename(event.target.value));
  $("tpl").addEventListener("change", syncName);
  $("projfile").addEventListener("change", () => setTimeout(syncName, 50));
  $("projpaste").addEventListener("click", () => setTimeout(syncName, 0));
  $("top-export").addEventListener("click", () => {
    $("tab-export").click();
    if (window.innerWidth < 760) document.querySelector(".sidebar").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  function draw() {
    if (studio.scene.layers[studio.selection]?.constructor.TYPE !== "PixelArt") studio.addLayer("PixelArt");
    openEditor();
    studio.setTip("Drag to paint. Open Edit layer to pulse, blink, or change its colors.");
    $("quick-draw").classList.add("active");
  }
  $("quick-draw").addEventListener("click", draw);
  $("quick-text").addEventListener("click", () => {
    studio.addLayer("TextLayer");
    openEditor();
    studio.setTip("Edit the text, position, color, and animation in the layer panel.");
  });
  function addShape(kind) {
    const layer = studio.addLayer("ShapeLayer");
    layer.shape = kind;
    layer.name = kind;
    studio.refresh();
    openEditor();
    studio.setTip("Edit the " + kind.toLowerCase() + " shape's colors, size, and animation in Edit layer.");
  }
  $("quick-shape").addEventListener("click", () => addShape("Rectangle"));
  $("shape-kind").addEventListener("change", (event) => {
    if (event.target.value) addShape(event.target.value);
    event.target.value = "";
  });
  $("quick-image").addEventListener("click", () => $("image-file").click());
  $("image-file").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (file) await importImage(file);
    event.target.value = "";
  });

  async function importImage(file) {
    if (!file.type.startsWith("image/")) {
      studio.setTip("Choose an image file to import.");
      return;
    }
    let image;
    let objectURL;
    try {
      objectURL = URL.createObjectURL(file);
      image = new Image();
      image.src = objectURL;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 88;
      canvas.height = 31;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const scale = Math.min(88 / image.naturalWidth, 31 / image.naturalHeight);
      const w = Math.max(1, Math.round(image.naturalWidth * scale));
      const h = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.drawImage(image, Math.floor((88 - w) / 2), Math.floor((31 - h) / 2), w, h);
      const layer = studio.addLayer("PixelArt");
      layer.name = file.name.replace(/\.[^.]+$/, "").slice(0, 30) || "Imported image";
      layer.frames[0].set(ctx.getImageData(0, 0, 88, 31).data);
      studio.refresh();
      openEditor();
      studio.setTip("Image added as a paintable pixel layer. Drag to draw on top of it.");
    } catch (error) {
      studio.setTip("This image could not be imported. Try PNG, JPEG, GIF, or WebP.");
    } finally {
      if (objectURL) URL.revokeObjectURL(objectURL);
    }
  }

  const stage = $("stage");
  stage.addEventListener("dragover", (event) => {
    if ([...event.dataTransfer.types].includes("Files")) {
      event.preventDefault();
      stage.classList.add("dragging");
    }
  });
  stage.addEventListener("dragleave", () => stage.classList.remove("dragging"));
  stage.addEventListener("drop", async (event) => {
    event.preventDefault();
    stage.classList.remove("dragging");
    const file = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
    if (file) await importImage(file);
  });
  document.addEventListener("paste", async (event) => {
    if (event.target.matches("input,textarea,[contenteditable]")) return;
    const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith("image/"));
    if (file) { event.preventDefault(); await importImage(file); }
  });

  $("quick-color").addEventListener("input", (event) => {
    studio.setBrush(event.target.value);
    if ($("pxcolor")) $("pxcolor").value = event.target.value;
  });
  $("brush-size").addEventListener("change", (event) => studio.setBrushSize(event.target.value));
  $("quick-eraser").addEventListener("click", () => {
    const value = $("quick-eraser").getAttribute("aria-pressed") !== "true";
    $("quick-eraser").setAttribute("aria-pressed", String(value));
    studio.setEraser(value);
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "pxcolor") $("quick-color").value = event.target.value;
  });
  document.addEventListener("click", (event) => {
    if (event.target.id === "pxeraser") $("quick-eraser").setAttribute("aria-pressed", String(studio.pix.eraser));
    if (event.target.closest("#layerlist")) {
      setTimeout(() => {
        const isPixel = studio.scene.layers[studio.selection]?.constructor.TYPE === "PixelArt";
        studio.setTip(isPixel ? "Drag across the canvas to paint this layer." : "Select Draw to add a paintable pixel layer.");
      }, 0);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.matches("input,textarea,select,[contenteditable]")) return;
    if (event.key.toLowerCase() === "b") draw();
    if (event.key.toLowerCase() === "e") $("quick-eraser").click();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && $("pxundo")) {
      event.preventDefault();
      $("pxundo").click();
    }
  });
})();
