"use strict";
const $ = (id) => document.getElementById(id);
const canvas = $("earth"),
  ctx = canvas.getContext("2d");
const sky = $("sky"),
  sparks = sky.getContext("2d");
const base = document.createElement("canvas"),
  map = base.getContext("2d");
const photo = new Image();
photo.src = "earth.jpg";
const hour = 3600000,
  day = 24 * hour;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const wrap = (x) => x - 360 * Math.floor((x + 180) / 360);
const clock = (ms) => new Date(ms).toISOString().slice(11, 19);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const meridian = (time) => wrap((-time / hour) * 15);
let w,
  h,
  dpr,
  sx,
  sy,
  zoom = 1,
  center = 0,
  latitude = 12,
  following = true;
let dirty = true,
  now = Date.now(),
  replay = null;
const xFor = (lon) => w / 2 + wrap(lon - center) * sx;
const yFor = (lat) => h / 2 + (latitude - lat) * sy;
const narrow = () => w < h * 1.2;
const home = () =>
  replay || narrow() ? meridian(now) : Math.sign(meridian(now)) * Math.max(0, Math.abs(meridian(now)) - 112);

function decode(arc, scale, translate) {
  let x = 0,
    y = 0;
  return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
}
function outlines(arcs) {
  const path = new Path2D();
  for (const arc of arcs) {
    const points = decode(arc, atlas.transform.scale, atlas.transform.translate);
    path.moveTo(...points[0]);
    for (const point of points) path.lineTo(...point);
  }
  return path;
}
const coast = outlines(atlas.coast),
  borders = outlines(atlas.inland);
const arcs = atlas.zones.map((a) => decode(a, [0.01, 0.005], [-180, -90]));
const ocean = new Path2D();
for (const polygons of atlas.sea)
  for (const polygon of polygons)
    for (const ring of polygon) {
      let first = true;
      for (const id of ring) {
        const points = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
        for (const p of points) {
          if (first) ocean.moveTo(...p);
          else ocean.lineTo(...p);
          first = false;
        }
      }
      ocean.closePath();
    }

const featured = [
  ["Tokyo", "Asia/Tokyo"],
  ["New York", "America/New_York"],
  ["London", "Europe/London"],
  ["Sydney", "Australia/Sydney"],
  ["São Paulo", "America/Sao_Paulo"],
  ["Los Angeles", "America/Los_Angeles"],
  ["Cape Town", "Africa/Johannesburg"],
  ["Mumbai", "Asia/Kolkata"],
  ["Singapore", "Asia/Singapore"],
  ["Cairo", "Africa/Cairo"],
  ["Moscow", "Europe/Moscow"],
  ["Shanghai", "Asia/Shanghai"],
  ["Mexico City", "America/Mexico_City"],
  ["Anchorage", "America/Anchorage"],
  ["Honolulu", "Pacific/Honolulu"],
  ["Auckland", "Pacific/Auckland"],
  ["Nuku'alofa", "Pacific/Tongatapu", "Tonga"],
  ["Brisbane", "Australia/Brisbane"],
  ["Dubai", "Asia/Dubai"],
  ["Amsterdam", "Europe/Amsterdam"],
  ["Bangkok", "Asia/Bangkok"],
  ["Jakarta", "Asia/Jakarta"],
  ["Hong Kong", "Asia/Hong_Kong"],
  ["Nairobi", "Africa/Nairobi"],
  ["Vancouver", "America/Vancouver"],
  ["Lima", "America/Lima"],
  ["Buenos Aires", "America/Argentina/Buenos_Aires"],
  ["Seoul", "Asia/Seoul"],
  ["Berlin", "Europe/Berlin"],
  ["Paris", "Europe/Paris"],
  ["Chicago", "America/Chicago"],
  ["Denver", "America/Denver"],
  ["Madrid", "Europe/Madrid"],
  ["Lagos", "Africa/Lagos"],
  ["Tehran", "Asia/Tehran"],
  ["Kathmandu", "Asia/Kathmandu"],
  ["Adelaide", "Australia/Adelaide"],
  ["Darwin", "Australia/Darwin"],
  ["Perth", "Australia/Perth"],
  ["Suva", "Pacific/Fiji"],
  ["Kiritimati", "Pacific/Kiritimati"],
  ["Pago Pago", "Pacific/Pago_Pago"],
];
const priority = new Map(
  featured.map(([name, zone, label = name], order) => [zone + "/" + name, { order, label }]),
);
const fallback = {
  "America/Coyhaique": "America/Punta_Arenas",
  "America/Ciudad_Juarez": "America/Denver",
  "Europe/Kyiv": "Europe/Kiev",
  "Pacific/Kanton": "Pacific/Enderbury",
  "Asia/Qostanay": "Asia/Almaty",
};
function formatter(name) {
  const make = (timeZone) => new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" });
  try {
    return make(name);
  } catch {
    return fallback[name] ? make(fallback[name]) : null;
  }
}
const zones = atlas.names.map((name, i) => ({
  name,
  sea: name.startsWith("Etc/GMT"),
  format: formatter(name),
  places: atlas.places[i],
}));
const cities = zones
  .flatMap((zone) =>
    zone.places.map(([lon, lat, name], rank) => ({
      lon,
      lat,
      name,
      zone,
      order: 100 + rank,
      label: name,
      ...priority.get(zone.name + "/" + name),
    })),
  )
  .sort((a, b) => a.order - b.order);
const inhabited = zones.filter((z) => z.places.length && z.format);
const edges = arcs.flatMap((points, i) => {
  const owners = atlas.owners[i].map((index) => zones[index]).filter((z) => z.format);
  if (owners.length < 2 || owners.every((z) => z.sea)) return [];
  const land = owners.filter((z) => !z.sea);
  return [{ points, left: land[0], right: land[1] }];
});
let lastMinute, next, celebrating;
function isJanOne(date) {
  return new Date(date * day).toISOString().slice(5, 10) === "01-01";
}
function updateTime() {
  const minute = Math.floor(now / 60000);
  if (minute === lastMinute) return;
  lastMinute = minute;
  for (const zone of zones) {
    if (!zone.format) continue;
    const value = zone.format.formatToParts(now).find((p) => p.type === "timeZoneName").value;
    const [hours, minutes] = value.slice(4).split(":").map(Number);
    zone.offset = (value[3] === "-" ? -1 : 1) * (hours * hour + (minutes || 0) * 60000);
    zone.date = Math.floor((now + zone.offset) / day);
    zone.midnight = zone.date * day - zone.offset;
  }
  // For a few hours on either side of the date line, two different
  // dates can start together. Keep the New Year countdown on January 1.
  const upcoming = inhabited.filter((z) => isJanOne(z.date + 1) && z.midnight + day - now <= hour);
  const candidates = upcoming.length ? upcoming : inhabited;
  const soonest = Math.min(...candidates.map((z) => z.midnight + day));
  next = cities.find((c) => c.zone.midnight + day === soonest && candidates.includes(c.zone));
  celebrating = cities.filter(
    (c) => now - c.zone.midnight < (replay ? 44 : 5) * 60000 && isJanOne(c.zone.date),
  );
}
function size() {
  wheelZoom = null;
  w = innerWidth;
  h = innerHeight;
  dpr = Math.min(devicePixelRatio, 2);
  for (const c of [base, canvas, sky]) {
    c.width = Math.round(dpr * w);
    c.height = Math.round(dpr * h);
    c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  scale();
  dirty = true;
}
function scale() {
  sx = Math.max(w / 360, h / 215) * zoom;
  sy = sx * clamp(h / ((165 * sx) / zoom), 1, 1.35);
  latitude = clamp(latitude, Math.min(12, h / (2 * sy) - 90), Math.max(12, 90 - h / (2 * sy)));
}
function copies(context, draw) {
  for (const turn of [-360, 0, 360]) {
    const origin = w / 2 + (turn - center) * sx;
    if (origin - 180 * sx > w || origin + 180 * sx < 0) continue;
    context.save();
    context.translate(origin, yFor(0));
    context.scale(sx, -sy);
    draw(context);
    context.restore();
  }
}
function drawBase() {
  map.fillStyle = "#07101e";
  map.fillRect(0, 0, w, h);
  map.imageSmoothingQuality = "high";
  copies(map, (c) => {
    c.save();
    c.scale(1, -1);
    if (photo.naturalWidth) c.drawImage(photo, -180, -90, 360, 180);
    c.restore();
    c.fillStyle = "rgba(13,38,70,.23)";
    c.fillRect(-180, -90, 360, 180);
    c.lineWidth = 0.65 / sx;
    c.strokeStyle = "#99bad454";
    c.stroke(coast);
    c.strokeStyle = "#a5bfdb44";
    c.stroke(borders);
    c.beginPath();
    for (let lon = -180; lon < 180; lon += 15) {
      c.moveTo(lon, -90);
      c.lineTo(lon, 90);
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      c.moveTo(-180, lat);
      c.lineTo(180, lat);
    }
    c.lineWidth = 0.6 / sx;
    c.strokeStyle = "#8bb4e316";
    c.stroke();
  });
}
// NOAA's fractional-year approximation. Longitude is east-positive in
// degrees, declination is in radians. Use the same clock as the replay.
const rad = Math.PI / 180;
function sunPosition(time) {
  const year = new Date(time).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const phase = (2 * Math.PI * (time - start - day / 2)) / (Date.UTC(year + 1, 0, 1) - start);
  const cos = (n) => Math.cos(n * phase),
    sin = (n) => Math.sin(n * phase);
  const minutes =
    229.18 * (0.000075 + 0.001868 * cos(1) - 0.032077 * sin(1) - 0.014615 * cos(2) - 0.040849 * sin(2));
  const declination =
    0.006918 -
    0.399912 * cos(1) +
    0.070257 * sin(1) -
    0.006758 * cos(2) +
    0.000907 * sin(2) -
    0.002697 * cos(3) +
    0.00148 * sin(3);
  return { lon: wrap(180 + meridian(time) - minutes / 4), declination };
}

// Paint one translucent world centered on solar noon, then slide it across
// the map. Only the seasonal tilt changes the shape of the twilight band.
const light = document.createElement("canvas");
light.width = 720;
light.height = 360;
const tint = light.getContext("2d");
const pixels = tint.createImageData(light.width, light.height);
const hours = Array.from({ length: light.width }, (_, x) => Math.cos(((x + 0.5) / 2 - 180) * rad));
let lastTilt;
function drawDaylight() {
  const { lon, declination } = sunPosition(now);
  if (lastTilt === undefined || Math.abs(declination - lastTilt) > 0.0003) {
    lastTilt = declination;
    let i = 0;
    for (let y = 0; y < light.height; y++) {
      const lat = (90 - (y + 0.5) / 2) * rad;
      const a = Math.sin(lat) * Math.sin(declination);
      const b = Math.cos(lat) * Math.cos(declination);
      for (const cosine of hours) {
        const elevation = a + b * cosine; // sine of solar elevation
        const fade = clamp((elevation + 0.1) / 0.21, 0, 1);
        const daylight = fade * fade * (3 - 2 * fade);
        const gold = Math.max(0, 1 - (elevation / 0.115) ** 2) ** 2;
        pixels.data[i++] = 70 + 92 * gold;
        pixels.data[i++] = 111 + 13 * gold;
        pixels.data[i++] = 147 - 50 * gold;
        pixels.data[i++] = 255 * daylight * (0.19 + 0.09 * elevation);
      }
    }
    tint.putImageData(pixels, 0, 0);
  }
  const width = 360 * sx;
  const left = xFor(lon) - width / 2;
  for (const x of [left - width, left, left + width]) {
    if (x + width > 0 && x < w) ctx.drawImage(light, x, yFor(90), width, 180 * sy);
  }
}

// Keep the moving solar meridian out of civil zones. Close the gap at
// each shoreline only where the dates on its two sides disagree.
function boundary() {
  const line = new Path2D(),
    mid = meridian(now);
  for (const { points, left, right } of edges) {
    if (right) {
      if (left.date === right.date || Math.abs(left.offset - right.offset) > 12 * hour) continue;
      line.moveTo(...points[0]);
      for (const p of points) line.lineTo(...p);
      continue;
    }
    // Islands like Tonga use the next calendar day across the 180° seam.
    // Compare with solar midnight on the same side of the date line.
    const differs = (lon) => {
      const solar = (lon * hour) / 15;
      const offset = solar + Math.round((left.offset - solar) / day) * day;
      return left.date !== Math.floor((now + offset) / day);
    };
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        [xx, yy] = points[i];
      let a = differs(x),
        b = differs(xx);
      if (!a && !b) continue;
      const cut = [mid, y + ((yy - y) * (mid - x)) / (xx - x)];
      if (a !== b && (mid < Math.min(x, xx) || mid > Math.max(x, xx))) continue;
      line.moveTo(...(a ? [x, y] : cut));
      line.lineTo(...(b ? [xx, yy] : cut));
    }
  }
  return line;
}
function drawLine() {
  const line = boundary(),
    mid = meridian(now);
  const seaLine = new Path2D();
  seaLine.moveTo(mid, -90);
  seaLine.lineTo(mid, 90);
  copies(ctx, (c) => {
    c.lineCap = c.lineJoin = "round";
    const strokes = [
      [16, "#ff273511"],
      [8, "#ff33442a"],
      [4, "#ff243e77"],
      [2.2, "#ff4048"],
      [0.75, "#ffaf92"],
    ];
    for (const path of [line, seaLine]) {
      if (path === seaLine) c.clip(ocean, "evenodd");
      for (const [width, color] of strokes) {
        c.lineWidth = width / sx;
        c.strokeStyle = color;
        c.stroke(path);
      }
    }
  });
}
function dateTag(id, ms) {
  const date = new Date(ms);
  const fmt = (options) => date.toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  const label =
    "<small>" +
    fmt({ weekday: "long" }) +
    "</small>" +
    fmt({ month: "short", day: "numeric", year: "numeric" });
  if ($(id).innerHTML !== label) $(id).innerHTML = label;
}
function drawLabels() {
  const midX = xFor(meridian(now)),
    margin = w > 760 ? 155 : 118;
  const midnight = replay
    ? replay.newYear
    : isJanOne(next.zone.date + 1)
      ? (next.zone.date + 1) * day
      : Math.round(now / day) * day;
  $("dates").style.left = midX + "px";
  $("dates").hidden = midX < margin || midX > w - margin;
  dateTag("before", midnight - day);
  dateTag("after", midnight);
  const placed = [];
  const compact = w <= 760;
  ctx.font = (compact ? "500 12px" : "500 13px") + ' -apple-system, "Helvetica Neue", Arial, sans-serif';
  ctx.textBaseline = "middle";
  const list = [next, ...cities.slice(0, zoom > 1.8 ? cities.length : compact ? 27 : 20)];
  for (const city of list) {
    const x = xFor(city.lon),
      y = yFor(city.lat);
    if (y < h * 0.183 || y > h * (compact ? 0.74 : 0.855) || x < 10 || x > w - 10) continue;
    const label = zoom > 1.8 && city.label !== city.name ? city.name + ", " + city.label : city.label,
      tw = ctx.measureText(label).width;
    const active = city === next;
    const left = x - tw - 10,
      right = x + 10;
    const preferLeft = x < midX && (active || x + tw + 16 > midX);
    const positions = preferLeft ? [left, right] : [right, left];
    const placement = positions
      .map((tx) => ({
        tx,
        l: Math.min(x - 5, tx),
        r: Math.max(x + 5, tx + tw),
        y,
      }))
      .find(({ l, r }) => {
        if (l < 6 || r > w - 6) return false;
        if (r > w - (compact ? 55 : w * 0.03 + 54) && Math.abs(y - h * (compact ? 0.6 : 0.5)) < 80)
          return false;
        return !placed.some(
          (p) => Math.abs(p.y - y) < (zoom > 1.8 ? 34 : 52) && p.l < r + 12 && p.r > l - 12,
        );
      });
    if (!placement) continue;
    const { tx } = placement;
    placed.push(placement);
    ctx.beginPath();
    ctx.arc(x, y, active ? 6 : 3, 0, Math.PI * 2);
    ctx.strokeStyle = active ? "#ff6365" : "#08101d";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = active ? "#ff495363" : "#eff7fe";
    ctx.fill();
    if (active) {
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
    }
    ctx.lineWidth = 3.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#05101edb";
    ctx.strokeText(label, tx, y);
    ctx.fillStyle = active ? "#fff" : "#dce7f3";
    ctx.fillText(label, tx, y);
  }
}
function render() {
  updateTime();
  if (following && center !== home()) {
    center = home();
    dirty = true;
  }
  if (dirty) drawBase();
  ctx.drawImage(base, 0, 0, w, h);
  drawDaylight();
  drawLine();
  drawLabels();
  $("clock").textContent = clock(now);
  $("caption").textContent = isJanOne(next.zone.date + 1) ? "Next New Year" : "Next midnight";
  $("city").textContent = next.name;
  $("countdown").textContent = clock(Math.ceil((next.zone.midnight + day - now) / 1000) * 1000);
  dirty = false;
}

// Bursts are tied to the instant a town crossed midnight. Animate in real
// seconds during replay, even though its clock runs 1,200 times faster.
const colors = ["#ffd890", "#ff807d", "#f7eee2", "#94dfff", "#ffbc78"];
function fireworks() {
  sparks.clearRect(0, 0, w, h);
  const speed = replay ? 1200 : 1;
  if (!celebrating.length) return;
  const seen = [];
  const launches = new Map();
  for (const place of celebrating) {
    const x = xFor(place.lon),
      y = yFor(place.lat);
    if (x < 0 || x > w || y < h * 0.11 || y > h * 0.87 || seen.some((p) => Math.hypot(p.x - x, p.y - y) < 58))
      continue;
    const start = place.zone.midnight;
    const i = launches.get(start) ?? 0;
    if (i >= 9) continue;
    launches.set(start, i + 1);
    const elapsed = (now - start) / speed / 1000 - i * 0.17;
    if (elapsed < 0) continue;
    seen.push({ x, y });
    const round = Math.floor(elapsed / 2.5);
    const age = elapsed - round * 2.5;
    if (age > 1.95 || (replay && round > 0)) continue;
    const color = colors[(round + i) % colors.length];
    const radius = 34 + 15 * Math.sin(i + round) ** 2;
    const top = y - radius * 0.74;
    const u = reduced.matches ? 0.47 : age - 0.24;
    sparks.save();
    sparks.globalCompositeOperation = "lighter";
    sparks.lineCap = "round";
    sparks.strokeStyle = color;
    if (u < 0) {
      sparks.beginPath();
      sparks.moveTo(x, y);
      sparks.lineTo(x, top - (u / 0.24) * (y - top));
      sparks.lineWidth = 1.5;
      sparks.stroke();
    } else {
      const glow = sparks.createRadialGradient(x, top, 0, x, top, radius * 1.35);
      glow.addColorStop(0, color + "75");
      glow.addColorStop(1, color + "00");
      sparks.fillStyle = glow;
      sparks.globalAlpha = Math.exp(-3.2 * u);
      sparks.fillRect(x - 2 * radius, top - 2 * radius, 4 * radius, 4 * radius);
      for (let j = 0; j < 68; j++) {
        const angle = j * 2.4 + i + round,
          v = radius * (0.28 + 0.72 * Math.abs(Math.sin(j * 13.47)));
        const point = (s) => [
          x + Math.cos(angle) * v * (1 - Math.exp(-2.6 * s)),
          top + Math.sin(angle) * v * (1 - Math.exp(-2.6 * s)) + 12 * s * s,
        ];
        sparks.globalAlpha = clamp(1.3 - u * (0.75 + 0.48 * (j % 3)), 0, 1);
        sparks.beginPath();
        sparks.moveTo(...point(Math.max(0, u - 0.17)));
        sparks.lineTo(...point(u));
        sparks.lineWidth = j % 4 ? 0.95 : 1.6;
        sparks.stroke();
      }
    }
    sparks.restore();
  }
}
let wheelZoom = null;
const limitZoom = (value) => clamp(value, Math.min(1, w / 360 / (h / 215)), 7);
function reset() {
  wheelZoom = null;
  following = true;
  latitude = 12;
  zoom = 1;
  scale();
  dirty = true;
}
function magnify(factor, x = w / 2, y = h / 2) {
  const lon = center + (x - w / 2) / sx,
    lat = latitude - (y - h / 2) / sy;
  zoom = limitZoom(zoom * factor);
  scale();
  center = wrap(lon - (x - w / 2) / sx);
  latitude = lat + (y - h / 2) / sy;
  following = false;
  scale();
  dirty = true;
}
function pan(dx, dy) {
  wheelZoom = null;
  following = false;
  center = wrap(center - dx / sx);
  latitude += dy / sy;
  scale();
  dirty = true;
}
const fingers = new Map();
const surface = document.querySelector("main");
// iOS Safari can start pull-to-refresh even on a fixed, non-scrolling page.
// Reserve canvas touches from the start. Buttons still need
// native taps and the range input needs its own drag handling.
function preventPageDrag(event) {
  if (event.cancelable && event.target !== $("seek")) event.preventDefault();
}
canvas.addEventListener("touchstart", preventPageDrag, { passive: false });
surface.addEventListener("touchmove", preventPageDrag, { passive: false, capture: true });
surface.addEventListener("pointerdown", () => (wheelZoom = null));
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, e);
};
canvas.onlostpointercapture = (e) => fingers.delete(e.pointerId);
canvas.onpointermove = (e) => {
  const last = fingers.get(e.pointerId);
  if (!last) return;
  fingers.set(e.pointerId, e);
  if (fingers.size === 1) pan(e.clientX - last.clientX, e.clientY - last.clientY);
  if (fingers.size === 2) {
    const other = [...fingers.values()].find((p) => p !== e);
    const dist = (p) => Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY);
    pan((e.clientX - last.clientX) / 2, (e.clientY - last.clientY) / 2);
    magnify(
      dist(e) / Math.max(1, dist(last)),
      (other.clientX + e.clientX) / 2,
      (other.clientY + e.clientY) / 2,
    );
  }
};
surface.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      pan(-e.deltaX * unit, -e.deltaY * unit);
      return;
    }
    const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002));
    const target = limitZoom((wheelZoom?.target ?? zoom) * factor);
    if (target === zoom) {
      wheelZoom = null;
      return;
    }
    wheelZoom = { target, x: e.clientX, y: e.clientY, last: wheelZoom?.last ?? performance.now() };
  },
  { passive: false },
);

function stepZoom(t) {
  const { target, x, y, last } = wheelZoom;
  const finish = reduced.matches || Math.abs(target - zoom) < 0.001;
  const fraction = finish ? 1 : 1 - Math.exp(-Math.max(t - last, 1) / 50);
  magnify((target / zoom) ** fraction, x, y);
  wheelZoom.last = t;
  if (finish) wheelZoom = null;
}
canvas.ondblclick = (e) => magnify(1.7, e.clientX, e.clientY);
canvas.onkeydown = (e) => {
  const move = { ArrowRight: [-45, 0], ArrowLeft: [45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] }[e.key];
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (move || ["+", "=", "-", "Home"].includes(e.key)) {
    e.preventDefault();
    wheelZoom = null;
  }
  if (move) pan(...move);
  if (e.key === "+" || e.key === "=") magnify(1.5);
  if (e.key === "-") magnify(1 / 1.5);
  if (e.key === "Home") reset();
};
$("plus").onclick = () => magnify(1.5);
$("minus").onclick = () => magnify(1 / 1.5);
$("reset").onclick = reset;
const dialog = document.querySelector("dialog");
$("info").onclick = () => dialog.showModal();
$("close").onclick = () => dialog.close();
if (!document.fullscreenEnabled) $("full").hidden = true;
$("full").onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();

function mode() {
  lastMinute = undefined;
  document.body.classList.toggle("replay", !!replay);
  $("play").hidden = !!replay;
  $("controls").hidden = !replay;
  $("status").textContent = replay ? "Replay" : "Live";
  reset();
}
function pause(value) {
  replay.paused = value;
  $("pause").setAttribute("aria-label", value ? "Resume replay" : "Pause replay");
  $("pause")
    .querySelector("path")
    .setAttribute("d", value ? "M7 5l11 7-11 7Z" : "M8 5v14M16 5v14");
}
$("play").onclick = () => {
  const year = new Date(Date.now() + 182 * day).getUTCFullYear();
  const start = Date.UTC(year, 0, 1) - 14 * hour - 8 * 60000;
  replay = {
    start,
    newYear: Date.UTC(year, 0, 1),
    duration: 25 * hour + 54 * 60000,
    last: performance.now(),
  };
  now = start;
  mode();
  pause(false);
};
$("seek").oninput = () => {
  now = replay.start + replay.duration * Number($("seek").value);
  dirty = true;
};
$("pause").onclick = () => pause(!replay.paused);
$("live").onclick = () => {
  replay = null;
  now = Date.now();
  mode();
};
let skyActive = false;
function frame(t) {
  if (wheelZoom) stepZoom(t);
  if (replay) {
    if (!replay.paused) now += Math.min(100, t - replay.last) * 1200;
    replay.last = t;
    $("seek").value = (now - replay.start) / replay.duration;
    if (now >= replay.start + replay.duration) $("live").click();
  } else now = Date.now();
  if (dirty || (replay && !replay.paused) || Math.floor(now / 1000) !== Math.floor(lastDrawTime / 1000)) {
    render();
    lastDrawTime = now;
  }
  if (skyActive || celebrating.length) fireworks();
  skyActive = !!celebrating.length;
  requestAnimationFrame(frame);
}
let lastDrawTime = -1;
photo.onload = () => (dirty = true);
window.addEventListener("resize", size);
function focusPlace() {
  const place = cities.find(
    (c) => c.order < featured.length && "#" + encodeURIComponent(c.label.toLowerCase()) === location.hash,
  );
  if (!place) return;
  following = false;
  wheelZoom = null;
  center = place.lon;
  latitude = place.lat;
  zoom = 3;
  scale();
  dirty = true;
}
window.addEventListener("hashchange", focusPlace);
size();
focusPlace();
requestAnimationFrame(frame);
