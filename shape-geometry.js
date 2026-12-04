(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.BadgeShapeGeometry = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function regularPolygon(sides, innerRadius = 1) {
    return Array.from({ length: sides }, (_, i) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / sides;
      const radius = i % 2 && innerRadius < 1 ? innerRadius : 1;
      return [0.5 + Math.cos(angle) * 0.48 * radius, 0.5 + Math.sin(angle) * 0.48 * radius];
    });
  }

  const polygonPoints = {
    Triangle: [[0.5, 0], [1, 1], [0, 1]],
    "Inverted triangle": [[0, 0], [1, 0], [0.5, 1]],
    Trapezoid: [[0.2, 0], [0.8, 0], [1, 1], [0, 1]],
    Parallelogram: [[0.25, 0], [1, 0], [0.75, 1], [0, 1]],
    Pentagon: regularPolygon(5),
    Hexagon: regularPolygon(6),
    Octagon: regularPolygon(8),
    Star: regularPolygon(10, 0.42)
  };

  const names = ["Rectangle", "Circle", "Rhombus", "Heart", ...Object.keys(polygonPoints)];

  function pointInPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function contains(shape, u, v) {
    const nx = 2 * u - 1, ny = 2 * v - 1;
    switch (shape) {
      case "Circle": return nx * nx + ny * ny <= 1;
      case "Rhombus": return Math.abs(nx) + Math.abs(ny) <= 1;
      case "Heart": {
        const left = Math.pow((u - 0.28) / 0.26, 2) + Math.pow((v - 0.28) / 0.28, 2) <= 1;
        const right = Math.pow((u - 0.72) / 0.26, 2) + Math.pow((v - 0.28) / 0.28, 2) <= 1;
        const point = v >= 0.25 && Math.abs(u - 0.5) <= 0.5 * (1 - v) / 0.75;
        return left || right || point;
      }
      default: return polygonPoints[shape] ? pointInPolygon(u, v, polygonPoints[shape]) : true;
    }
  }

  return { names, contains };
});