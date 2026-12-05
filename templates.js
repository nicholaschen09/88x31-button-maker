(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./engine.js"));
  else root.BadgeTemplates = factory(root.BadgeEngine);
})(typeof self !== "undefined" ? self : this, function (E) {
"use strict";
const { Scene, REGISTRY } = E;
const {
  Fill, DitherGradient, Checkerboard, DiagonalStripes, Starfield, Plasma, Panel,
  MatrixRain, SolidBorder, BevelBorder, MarchingAnts, BorderChase, TwinkleBorder,
  TextLayer, FireText, SlotReel, Sparkles, Lightning, FallingBits, Fireworks,
  Scanlines, Glitch, MarqueeLights, DvdBounce
} = REGISTRY;

function pixelLayer(name, paint) {
  const layer = new REGISTRY.PixelArt({ name });
  const data = layer.frames[0];
  const set = (x, y, color) => {
    if (x < 0 || x >= E.W || y < 0 || y >= E.H) return;
    const offset = (y * E.W + x) * 4;
    data[offset] = color[0];
    data[offset + 1] = color[1];
    data[offset + 2] = color[2];
    data[offset + 3] = 255;
  };
  const rect = (x, y, width, height, color) => {
    for (let py = y; py < y + height; py++)
      for (let px = x; px < x + width; px++) set(px, py, color);
  };
  paint(set, rect);
  return layer;
}

return [
  ["Blank", () => new Scene("blank", 4, [new Fill()])],
  ["I ♥ slot machine", () => new Scene("i-heart-slot", 4.6, [
    new Starfield({ count: 20, seed: 3 }),
    new TextLayer({ name: "I", text: "I", x: 6, y: 8, scale: 2, color: [255, 255, 255] }),
    new TextLayer({ name: "heart", text: "♥", x: 12, y: 8, scale: 2, color: [255, 60, 90] }),
    new SlotReel({}), new BorderChase({})])],
  ["Terminal typewriter", () => new Scene("terminal", 4, [
    new Fill({ color: [6, 14, 8] }),
    new Checkerboard({ color1: [10, 40, 16], color2: [6, 14, 8], size: 3, speed_x: 10, speed_y: 0 }),
    new Panel({ x: 1, y: 1, w: 86, h: 23, fill: [6, 14, 8], show_border: false }),
    new TextLayer({ text: "BEST VIEWED\\nWITH EYES", x: 6, y: 5, color: [140, 255, 140], animation: "typewriter", speed: 11 }),
    new MarchingAnts({ color1: [160, 255, 160], color2: [20, 60, 25], dash: 3, speed: 14 })])],
  ["Lava marquee", () => new Scene("lava-marquee", 6, [
    new DitherGradient({}),
    new TextLayer({ text: "WELCOME TO MY HOMEPAGE!", x: 0, y: 11, scale: 2, color: [255, 255, 255], animation: "scroll", speed: 40 }),
    new Sparkles({ count: 4, seed: 11, period: 1.8 })])],
  ["Under construction", () => new Scene("under-construction", 3, [
    new DiagonalStripes({}),
    new Panel({ x: 4, y: 9, w: 80, h: 13, fill: [10, 10, 10], border: [255, 200, 0] }),
    new TextLayer({ text: "UNDER CONSTRUCTION", x: 9, y: 13, color: [255, 200, 0], animation: "blink", speed: 1.2 })])],
  ["NEW! starburst", () => new Scene("new-starburst", 4, [
    new Starfield({ count: 26, seed: 9, fill: [10, 4, 20] }),
    new TextLayer({ text: "NEW!", x: 29, y: 10, scale: 3, color: [255, 255, 0], animation: "wave", speed: 6, amount: 2, rainbow: true }),
    new Sparkles({ count: 6, seed: 4, period: 1.4 }),
    new BevelBorder({ light: [200, 160, 255], dark: [60, 20, 100], thickness: 1 })])],
  ["Thunderstorm", () => new Scene("thunderstorm", 6, [
    new DitherGradient({ color1: [18, 20, 38], color2: [38, 42, 66], color3: [24, 26, 46], cycle_speed: 0 }),
    new FallingBits({ style: "rain", count: 22, speed: 16, sway: 0, wind: 14, color: [150, 180, 230], color2: [100, 130, 190], seed: 8 }),
    new Lightning({ period: 2, duration: 0.35, seed: 5 }),
    new TextLayer({ text: "STORMY", x: 5, y: 22, color: [210, 225, 255], animation: "flicker", speed: 1 })])],
  ["Sakura petals", () => new Scene("sakura", 8, [
    new DitherGradient({ color1: [255, 226, 238], color2: [244, 214, 250], color3: [214, 226, 252], cycle_speed: 0.04 }),
    new TextLayer({ text: "SAKURA", x: 32, y: 20, color: [178, 60, 110], animation: "wave", speed: 2.2, amount: 1 }),
    new FallingBits({ style: "petals", count: 16, speed: 6, sway: 4, wind: 3, color: [255, 150, 190], color2: [255, 224, 238] })])],
  ["Fire text", () => new Scene("fire-text", 4, [
    new Fill({ color: [8, 2, 0] }), new FireText({}),
    new SolidBorder({ color: [60, 12, 0], thickness: 1 })])],
  ["Matrix rain", () => new Scene("matrix", 6, [
    new MatrixRain({}),
    new TextLayer({ text: "WAKE UP...", x: 6, y: 13, color: [190, 255, 190], animation: "typewriter", speed: 6 })])],
  ["Fireworks", () => new Scene("fireworks", 4, [
    new Starfield({ count: 14, seed: 6, fill: [6, 4, 18] }),
    new Fireworks({}),
    new TextLayer({ text: "PARTY!", x: 32, y: 23, color: [255, 230, 120], animation: "wave", speed: 5, amount: 1, rainbow: true })])],
  ["Cyber CRT glitch", () => new Scene("cyber-crt", 5, [
    new Plasma({ color1: [20, 0, 40], color2: [0, 80, 160], color3: [200, 0, 180] }),
    new TextLayer({ text: "CYBER", x: 25, y: 11, scale: 2, color: [0, 255, 255] }),
    new Glitch({}), new Scanlines({})])],
  ["Fairy lights", () => new Scene("fairy-lights", 6, [
    new Fill({ color: [10, 8, 26] }),
    new FallingBits({ style: "snow", count: 12, speed: 4, sway: 2, wind: 1, color: [220, 230, 255], color2: [150, 165, 210], seed: 2 }),
    new TextLayer({ text: "COZY", x: 29, y: 11, scale: 2, color: [255, 214, 150], animation: "wave", speed: 2, amount: 1 }),
    new TwinkleBorder({ rainbow: true })])],
  ["Arcade marquee", () => new Scene("arcade", 5, [
    new Fill({ color: [14, 4, 18] }),
    new TextLayer({ text: "INSERT", x: 32, y: 6, color: [255, 80, 80], animation: "blink", speed: 1 }),
    new TextLayer({ text: "COIN", x: 36, y: 17, color: [255, 220, 80], animation: "blink", speed: 1 }),
    new Sparkles({ count: 3, seed: 5, period: 2, color: [255, 200, 255] }),
    new MarqueeLights({})])],
  ["Guestbook", () => new Scene("guestbook", 4, [
    new Checkerboard({ color1: [248, 236, 195], color2: [232, 214, 166], size: 4 }),
    new Panel({ x: 2, y: 3, w: 84, h: 25, fill: [255, 250, 224], border: [35, 44, 60] }),
    new TextLayer({ text: "SIGN MY", x: 17, y: 6, scale: 2, color: [35, 44, 60] }),
    new TextLayer({ text: "GUESTBOOK", x: 12, y: 19, color: [190, 45, 80] }),
    new BevelBorder({ light: [255, 255, 245], dark: [100, 75, 50], thickness: 1 })])],
  ["Now playing", () => new Scene("now-playing", 4, [
    new Fill({ color: [10, 15, 23] }),
    new Panel({ x: 2, y: 3, w: 84, h: 25, fill: [20, 32, 43], border: [68, 208, 178] }),
    new TextLayer({ text: "NOW PLAYING", x: 6, y: 6, color: [115, 245, 204], animation: "pulse", speed: 1.5 }),
    new TextLayer({ text: "SIDE A / TRACK 01", x: 6, y: 19, color: [238, 242, 226] }),
    new MarqueeLights({ color: [245, 196, 74] })])],
  ["Email me", () => new Scene("email-me", 4, [
    new Fill({ color: [247, 241, 222] }),
    new DiagonalStripes({ color1: [255, 255, 255], color2: [220, 230, 224], size: 5, speed: 0 }),
    new Panel({ x: 3, y: 4, w: 82, h: 23, fill: [255, 255, 255], border: [24, 50, 55] }),
    new TextLayer({ text: "EMAIL ME", x: 20, y: 7, scale: 2, color: [24, 50, 55] }),
    new TextLayer({ text: "hello@my.site", x: 13, y: 21, color: [190, 54, 100] }),
    new SolidBorder({ color: [24, 50, 55], thickness: 1 })])],
  ["Webring member", () => new Scene("webring-member", 5, [
    new Starfield({ count: 16, seed: 21, fill: [10, 18, 38] }),
    new Panel({ x: 2, y: 4, w: 84, h: 23, fill: [16, 29, 55], border: [113, 207, 240] }),
    new TextLayer({ text: "WEBRING", x: 18, y: 7, scale: 2, color: [255, 237, 130] }),
    new TextLayer({ text: "MEMBER  //  1999", x: 12, y: 21, color: [170, 224, 245] }),
    new BevelBorder({ light: [185, 231, 250], dark: [40, 78, 118], thickness: 1 })])],
  ["Pixel garden", () => new Scene("pixel-garden", 6, [
    new DitherGradient({ color1: [22, 68, 50], color2: [12, 35, 42], color3: [74, 115, 55], cycle_speed: 0.03 }),
    new Starfield({ count: 9, seed: 33, color: [255, 226, 135] }),
    new TextLayer({ text: "GROW SLOW", x: 7, y: 12, scale: 2, color: [255, 247, 208], animation: "wave", speed: 2, amount: 1 }),
    new TwinkleBorder({ rainbow: false })])],
  ["Quiet Christmas night", () => {
    const sceneArt = pixelLayer("Winter postcard", (set, rect) => {
      const sky = [15, 29, 55], snow = [206, 226, 233], pine = [24, 83, 68];
      for (let y = 0; y < 31; y++) for (let x = 0; x < 88; x++) set(x, y, sky);
      [[5, 5], [12, 3], [34, 8], [43, 3], [82, 7], [77, 4]].forEach(([x, y]) => {
        set(x, y, [242, 222, 162]);
      });
      for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) {
        if ((x - 70) * (x - 70) + (y - 6) * (y - 6) <= 20 &&
            (x - 74) * (x - 74) + (y - 4) * (y - 4) > 17) set(x, y, [255, 232, 170]);
      }
      for (let y = 8; y <= 23; y++) {
        const half = Math.min(7, Math.floor((y - 7) * 0.62));
        for (let x = 19 - half; x <= 19 + half; x++) set(x, y, pine);
        if (y % 4 === 0) {
          set(19 - half, y, [118, 177, 157]);
          set(19 + half, y, [118, 177, 157]);
        }
      }
      rect(17, 23, 5, 5, [105, 66, 48]);
      [[15, 13, [227, 73, 78]], [22, 16, [244, 203, 108]],
        [16, 20, [227, 73, 78]], [23, 22, [108, 170, 197]]].forEach(([x, y, color]) => rect(x, y, 2, 2, color));
      rect(53, 17, 27, 11, [151, 77, 64]);
      rect(56, 20, 21, 8, [183, 99, 75]);
      for (let y = 10; y <= 17; y++) {
        const half = Math.floor((y - 10) * 1.7);
        for (let x = 66 - half; x <= 66 + half; x++) set(x, y, [91, 48, 56]);
      }
      for (let x = 51; x <= 80; x++) set(x, 17, [220, 232, 231]);
      rect(64, 22, 5, 6, [93, 54, 51]);
      rect(73, 12, 4, 5, [105, 55, 53]);
      rect(0, 27, 88, 4, snow);
      rect(0, 26, 47, 1, [155, 194, 210]);
      rect(48, 27, 40, 1, [155, 194, 210]);
    });
    const windowGlow = new REGISTRY.PixelArt({ name: "Candlelit windows", fps: 1.5 });
    windowGlow.addFrame();
    [[0, [255, 223, 134]], [1, [255, 177, 94]]].forEach(([frame, color]) => {
      const data = windowGlow.frames[frame];
      for (const [x, y] of [[57, 21], [72, 21]]) {
        for (let py = y; py < y + 3; py++) for (let px = x; px < x + 3; px++) {
          const offset = (py * E.W + px) * 4;
          data[offset] = color[0]; data[offset + 1] = color[1];
          data[offset + 2] = color[2]; data[offset + 3] = 255;
        }
      }
    });
    return new Scene("quiet-christmas-night", 4.5, [
      sceneArt,
      new FallingBits({ style: "snow", count: 7, speed: 1.8, sway: 1, wind: 0,
        color: [241, 249, 255], color2: [168, 204, 218], seed: 42 }),
      windowGlow,
      new TextLayer({ name: "Noel sign", text: "NOEL", x: 30, y: 3, scale: 2, color: [255, 232, 170] }),
      new SolidBorder({ color: [129, 177, 194] })
    ]);
  }],
  ["DVD screensaver", () => new Scene("dvd-screensaver", 6, [
    new Fill({ color: [8, 12, 24] }),
    new DvdBounce({ speed_x: 28, speed_y: 10 })])]
];
});