// Circular HUD SVG construction & progressive draw / idle rotation

const CX = 400;
const CY = 400;
const SVG_NS = "http://www.w3.org/2000/svg";

function polar(r, deg) {
  const rad = (deg * Math.PI) / 180;
  return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)];
}

function arcPath(r, startDeg, endDeg) {
  const [x1, y1] = polar(r, startDeg);
  const [x2, y2] = polar(r, endDeg);
  const span = ((endDeg - startDeg) % 360 + 360) % 360;
  const large = span > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function createHud(svgEl) {
  svgEl.innerHTML = "";

  const staticGroup = document.createElementNS(SVG_NS, "g");
  const rotatingGroup = document.createElementNS(SVG_NS, "g");
  svgEl.appendChild(staticGroup);
  svgEl.appendChild(rotatingGroup);

  const outerArcs = [
    { r: 380, start: 133, end: 304, stroke: "rgba(129, 140, 248, 0.56)", w: 1.45 },
    { r: 380, start: 330, end: 36, stroke: "rgba(251, 191, 36, 0.64)", w: 1.45 },
    { r: 380, start: 62, end: 118, stroke: "rgba(96, 165, 250, 0.48)", w: 1.4 },
    { r: 380, start: 36, end: 62, stroke: "rgba(129, 140, 248, 0.28)", w: 1.15 },
    { r: 380, start: 118, end: 133, stroke: "rgba(129, 140, 248, 0.28)", w: 1.15 },
    { r: 380, start: 304, end: 330, stroke: "rgba(129, 140, 248, 0.28)", w: 1.15 },
  ];

  const innerSegments = [
    // Rich saturated amber-gold arcs & indicator marks
    { r: 362, start: 336, end: 351, stroke: "rgba(251, 191, 36, 0.94)", w: 1.85 },
    { r: 362, start: 354.5, end: 355.5, stroke: "rgba(253, 224, 71, 1)", w: 2.3 },
    { r: 362, start: 0, end: 27, stroke: "rgba(251, 191, 36, 0.96)", w: 1.85 },
    { r: 362, start: 67, end: 75, stroke: "rgba(245, 158, 11, 0.88)", w: 1.7 },
    { r: 362, start: 266, end: 294, stroke: "rgba(251, 191, 36, 0.96)", w: 1.9 },
    // Vivid indigo / violet / sky-cyan orbital segments & marks
    { r: 362, start: 83.5, end: 84.5, stroke: "rgba(56, 189, 248, 0.92)", w: 2.15 },
    { r: 362, start: 93, end: 112, stroke: "rgba(167, 139, 250, 0.90)", w: 1.75 },
    { r: 362, start: 140, end: 200, stroke: "rgba(167, 139, 250, 0.94)", w: 1.85 },
    { r: 362, start: 208.5, end: 209.5, stroke: "rgba(253, 224, 71, 1)", w: 2.3 },
    { r: 362, start: 214, end: 230, stroke: "rgba(139, 92, 246, 0.88)", w: 1.75 },
    { r: 362, start: 240, end: 247, stroke: "rgba(56, 189, 248, 0.86)", w: 1.7 },
    { r: 362, start: 253, end: 255.5, stroke: "rgba(251, 191, 36, 0.96)", w: 2.0 },
  ];

  const trackedPaths = [];

  function addArcs(list, parent, orderOffset) {
    list.forEach((spec, idx) => {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", arcPath(spec.r, spec.start, spec.end));
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", spec.stroke);
      p.setAttribute("stroke-width", String(spec.w));
      p.setAttribute("stroke-linecap", "round");
      parent.appendChild(p);
      const len = p.getTotalLength();
      p.style.strokeDasharray = `${len}`;
      p.style.strokeDashoffset = `${len}`;
      p.style.opacity = "0";
      trackedPaths.push({ el: p, len, delay: orderOffset + idx * 0.04 });
    });
  }

  addArcs(outerArcs, staticGroup, 0.0);
  addArcs(innerSegments, rotatingGroup, 0.25);

  // Subtle fine tick marks on cardinal points
  const tickAngles = [-90, 0, 90, 180];
  const tickEls = tickAngles.map((deg) => {
    const [x1, y1] = polar(356, deg);
    const [x2, y2] = polar(368, deg);
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", x1.toFixed(2));
    line.setAttribute("y1", y1.toFixed(2));
    line.setAttribute("x2", x2.toFixed(2));
    line.setAttribute("y2", y2.toFixed(2));
    line.setAttribute("stroke", "rgba(251, 191, 36, 0.84)");
    line.setAttribute("stroke-width", "1.5");
    line.style.opacity = "0";
    staticGroup.appendChild(line);
    return line;
  });

  return {
    update(hudProgress, idleSeconds, exactAngleDeg = null) {
      for (const item of trackedPaths) {
        const local = Math.max(0, Math.min(1, (hudProgress - item.delay * 0.45) / 0.55));
        const eased = 1 - Math.pow(1 - local, 3);
        item.el.style.strokeDashoffset = `${(item.len * (1 - eased)).toFixed(2)}`;
        item.el.style.opacity = local > 0 ? String(Math.min(1, local * 1.4)) : "0";
      }

      const tickOpacity = Math.max(0, Math.min(1, (hudProgress - 0.5) * 2));
      for (const t of tickEls) {
        t.style.opacity = String(tickOpacity);
      }

      // Smooth continuous orbital rotation around the portrait
      const angle = exactAngleDeg !== null ? (exactAngleDeg % 360) : (idleSeconds * 10) % 360;
      rotatingGroup.setAttribute("transform", `rotate(${angle.toFixed(2)} ${CX} ${CY})`);
    },
  };
}
