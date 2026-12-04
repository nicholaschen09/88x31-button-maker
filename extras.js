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
    studio.setTool("draw");
    openEditor();
    studio.setTip("Drag to paint this drawing layer. Choose Move to position it.");
  }
  $("quick-move").addEventListener("click", () => {
    studio.setTool("move");
    studio.setTip("Drag the selected layer to move it. Fine-tune X/Y in Edit layer.");
  });
  $("quick-draw").addEventListener("click", draw);
  $("quick-text").addEventListener("click", () => {
    studio.addLayer("TextLayer");
    studio.setTool("move");
    openEditor();
    studio.setTip("Drag to position this text layer, or fine-tune it in Edit layer.");
  });
  function addShape(kind) {
    const layer = studio.addLayer("ShapeLayer");
    layer.shape = kind;
    layer.name = kind;
    studio.refresh();
    studio.setTool("move");
    openEditor();
    studio.setTip("Drag to position this " + kind.toLowerCase() + ", or fine-tune it in Edit layer.");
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

  const importDialog = $("image-import-dialog");
  const importCanvas = $("image-import-canvas");
  const importContext = importCanvas.getContext("2d");
  let pendingImport = null;
  function drawImportPreview() {
    if (!pendingImport) return;
    const { image, fit, scaling, zoom, offsetX, offsetY } = pendingImport;
    const scaleX = 88 / image.naturalWidth;
    const scaleY = 31 / image.naturalHeight;
    const baseScale = fit === "cover" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
    const width = fit === "stretch" ? 88 * zoom : image.naturalWidth * baseScale * zoom;
    const height = fit === "stretch" ? 31 * zoom : image.naturalHeight * baseScale * zoom;
    importContext.clearRect(0, 0, importCanvas.width, importCanvas.height);
    importContext.save();
    importContext.scale(5, 5);
    importContext.imageSmoothingEnabled = scaling === "smooth";
    importContext.imageSmoothingQuality = "high";
    importContext.drawImage(image, (88 - width) / 2 + offsetX, (31 - height) / 2 + offsetY, width, height);
    importContext.restore();
  }
  function openImagePreview(image) {
    return new Promise((resolve) => {
      pendingImport = { image, fit: "contain", scaling: "pixelated", zoom: 1, offsetX: 0, offsetY: 0 };
      const fitInput = $("image-import-fit");
      const scalingInput = $("image-import-scaling");
      const zoomInput = $("image-import-zoom");
      const update = () => {
        if (!pendingImport) return;
        pendingImport.fit = fitInput.value;
        pendingImport.scaling = scalingInput.value;
        pendingImport.zoom = Number(zoomInput.value) / 100;
        $("image-import-zoom-value").value = zoomInput.value + "%";
        drawImportPreview();
      };
      fitInput.value = "contain";
      scalingInput.value = "pixelated";
      zoomInput.value = "100";
      $("image-import-zoom-value").value = "100%";
      fitInput.oninput = update;
      scalingInput.oninput = update;
      zoomInput.oninput = update;
      $("image-import-reset").onclick = () => {
        pendingImport.offsetX = 0;
        pendingImport.offsetY = 0;
        drawImportPreview();
      };
      importCanvas.onpointerdown = (event) => {
        if (!pendingImport) return;
        importCanvas.setPointerCapture(event.pointerId);
        pendingImport.drag = { x: event.clientX, y: event.clientY };
      };
      importCanvas.onpointermove = (event) => {
        if (!pendingImport?.drag) return;
        const bounds = importCanvas.getBoundingClientRect();
        pendingImport.offsetX += (event.clientX - pendingImport.drag.x) / bounds.width * 88;
        pendingImport.offsetY += (event.clientY - pendingImport.drag.y) / bounds.height * 31;
        pendingImport.drag = { x: event.clientX, y: event.clientY };
        drawImportPreview();
      };
      importCanvas.onpointerup = importCanvas.onpointercancel = () => {
        if (pendingImport) pendingImport.drag = null;
      };
      const result = () => {
        const value = pendingImport;
        pendingImport = null;
        resolve(value);
      };
      importDialog.addEventListener("close", result, { once: true });
      $("image-import-add").onclick = () => importDialog.close();
      $("image-import-cancel").onclick = $("image-import-close").onclick = () => importDialog.close();
      drawImportPreview();
      importDialog.showModal();
    });
  }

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
      const settings = await openImagePreview(image);
      if (!settings) return;
      const canvas = document.createElement("canvas");
      canvas.width = 88;
      canvas.height = 31;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = settings.scaling === "smooth";
      ctx.imageSmoothingQuality = "high";
      const scaleX = 88 / image.naturalWidth;
      const scaleY = 31 / image.naturalHeight;
      const baseScale = settings.fit === "cover" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
      const w = settings.fit === "stretch" ? 88 * settings.zoom : image.naturalWidth * baseScale * settings.zoom;
      const h = settings.fit === "stretch" ? 31 * settings.zoom : image.naturalHeight * baseScale * settings.zoom;
      ctx.drawImage(image, (88 - w) / 2 + settings.offsetX, (31 - h) / 2 + settings.offsetY, w, h);
      const layer = studio.addLayer("PixelArt");
      layer.name = "Image: " + (file.name.replace(/\.[^.]+$/, "").slice(0, 24) || "Untitled");
      layer.frames[0].set(ctx.getImageData(0, 0, 88, 31).data);
      studio.refresh();
      studio.setTool("move");
      openEditor();
      studio.setTip("Image added as its own layer. Drag to move it; choose Draw to paint on it.");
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
  function getClipboardImage(clipboardData) {
    const item = [...(clipboardData?.items || [])]
      .find((entry) => entry.kind === "file" && entry.type.startsWith("image/"));
    if (item) return item.getAsFile();
    return [...(clipboardData?.files || [])].find((file) => file.type.startsWith("image/"));
  }
  document.addEventListener("paste", async (event) => {
    if (event.target.matches("input,textarea,[contenteditable]")) return;
    const file = getClipboardImage(event.clipboardData);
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
        studio.setTip(isPixel ? "Drag to move this drawing. Choose Draw to paint on it." : "Drag to move the selected layer.");
      }, 0);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.matches("input,textarea,select,[contenteditable]")) return;
    if (event.key.toLowerCase() === "b") draw();
    if (event.key.toLowerCase() === "m") $("quick-move").click();
    if (event.key.toLowerCase() === "e") $("quick-eraser").click();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && $("pxundo")) {
      event.preventDefault();
      $("pxundo").click();
    }
  });
})();
