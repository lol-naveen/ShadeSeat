const COLORS = {
  LEFT: "#10b981",
  RIGHT: "#f59e0b",
  ANY: "#94a3b8",
  NIGHT: "#6366f1",
};

const COMPASS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];

// Default date input to today
const dateInput = document.getElementById("date");
dateInput.value = new Date().toISOString().slice(0, 10);

// Initialize Leaflet map (centered on India)
const map = L.map("map").setView([24.5, 76.5], 5);
L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
  attribution: "&copy; OpenStreetMap &copy; CARTO",
  maxZoom: 18,
}).addTo(map);

const routeLayer = L.layerGroup().addTo(map);

const form = document.getElementById("trip-form");
const submitBtn = document.getElementById("submit-btn");
const statusEl = document.getElementById("status");
const resultCard = document.getElementById("result-card");

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", isError);
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

function bearing(lat1, lon1, lat2, lon2) {
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dl = toRad(lon2 - lon1);
  const x = Math.sin(dl) * Math.cos(p2);
  const y = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (toDeg(Math.atan2(x, y)) + 360) % 360;
}

function compassLabel(deg) {
  return COMPASS[Math.round(deg / 22.5) % 16];
}

function seatSide(lat, lon, travelDir, dateObj) {
  const sunPos = SunCalc.getPosition(dateObj, lat, lon);
  if (sunPos.altitude <= 0) return "NIGHT";

  // SunCalc azimuth is from South clockwise; convert to compass bearing (North = 0, East = 90)
  const sunAz = (toDeg(sunPos.azimuth) + 180 + 360) % 360;
  const diff = (sunAz - travelDir + 360) % 360;

  if (diff < 20 || diff > 340 || Math.abs(diff - 180) < 20) return "ANY";
  return diff < 180 ? "LEFT" : "RIGHT"; // sun on right -> sit left
}

function buildUtcDate(dateStr, timeStr, offsetMinutes) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  // Convert local wall-clock time at chosen offset to UTC epoch ms
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0) - offsetMinutes * 60 * 1000;
  return new Date(utcMs);
}

function formatInOffset(dateObj, offsetMinutes) {
  const shifted = new Date(dateObj.getTime() + offsetMinutes * 60 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

async function geocode(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Geocoding service failed.");
  const data = await res.json();
  if (!data.length) throw new Error(`Location not found: "${query}"`);
  return {
    lat: parseFloat(data[0].lat),
    lon: parseFloat(data[0].lon),
    name: data[0].display_name.split(",")[0],
  };
}

async function fetchRoute(start, end) {
  const url = `https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${end.lon},${end.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Routing service (OSRM) failed.");
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes.length) {
    throw new Error("Could not find a driving route between those locations.");
  }
  const route = data.routes[0];
  return {
    coords: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
    distanceKm: route.distance / 1000,
    durationHours: route.duration / 3600,
  };
}

function updateDiagram(verdict) {
  const leftSeat = document.getElementById("side-left");
  const rightSeat = document.getElementById("side-right");
  const sunLeft = document.getElementById("sun-left");
  const sunRight = document.getElementById("sun-right");

  leftSeat.setAttribute("fill", "#334155");
  rightSeat.setAttribute("fill", "#334155");
  sunLeft.classList.add("hidden");
  sunRight.classList.add("hidden");

  if (verdict === "LEFT") {
    leftSeat.setAttribute("fill", COLORS.LEFT);
    sunRight.classList.remove("hidden");
  } else if (verdict === "RIGHT") {
    rightSeat.setAttribute("fill", COLORS.RIGHT);
    sunLeft.classList.remove("hidden");
  } else if (verdict === "TIE") {
    leftSeat.setAttribute("fill", "#0ea5e9");
    rightSeat.setAttribute("fill", "#0ea5e9");
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  submitBtn.disabled = true;
  resultCard.classList.add("hidden");
  routeLayer.clearLayers();

  try {
    const originQuery = document.getElementById("origin").value.trim();
    const destQuery = document.getElementById("destination").value.trim();
    const dateStr = document.getElementById("date").value;
    const timeStr = document.getElementById("time").value;
    const offsetMin = Number(document.getElementById("timezone").value);
    const customDuration = document.getElementById("duration").value;

    setStatus("Looking up locations…");
    const [start, end] = await Promise.all([geocode(originQuery), geocode(destQuery)]);

    setStatus("Fetching real road route via OSRM…");
    const route = await fetchRoute(start, end);
    const durationHours = customDuration ? parseFloat(customDuration) : route.durationHours;
    const departUtc = buildUtcDate(dateStr, timeStr, offsetMin);

    const coords = route.coords;
    // Downsample very long geometries for smooth rendering (~120 segments max)
    const step = Math.max(1, Math.floor((coords.length - 1) / 120));
    const sampled = [];
    for (let i = 0; i < coords.length - 1; i += step) sampled.push(coords[i]);
    sampled.push(coords[coords.length - 1]);

    const counts = { LEFT: 0, RIGHT: 0, ANY: 0, NIGHT: 0 };
    const timeline = [];

    for (let i = 0; i < sampled.length - 1; i++) {
      const a = sampled[i];
      const b = sampled[i + 1];
      const frac = i / (sampled.length - 1);
      const segTime = new Date(departUtc.getTime() + frac * durationHours * 3600 * 1000);
      const dir = bearing(a[0], a[1], b[0], b[1]);
      const side = seatSide(a[0], a[1], dir, segTime);
      counts[side]++;

      L.polyline([a, b], {
        color: COLORS[side],
        weight: 5,
        opacity: 0.9,
      }).addTo(routeLayer);

      // Save ~8 evenly spaced checkpoints for the breakdown list
      const checkStep = Math.max(1, Math.floor((sampled.length - 1) / 8));
      if (i % checkStep === 0 || i === sampled.length - 2) {
        timeline.push({
          time: formatInOffset(segTime, offsetMin),
          dir: `${Math.round(dir)}° ${compassLabel(dir)}`,
          side,
        });
      }
    }

    // Start & end markers
    L.circleMarker([start.lat, start.lon], { radius: 7, color: "#fff", fillColor: "#22c55e", fillOpacity: 1 })
      .bindPopup(`<b>Start:</b> ${start.name}`)
      .addTo(routeLayer);
    L.circleMarker([end.lat, end.lon], { radius: 7, color: "#fff", fillColor: "#ef4444", fillOpacity: 1 })
      .bindPopup(`<b>End:</b> ${end.name}`)
      .addTo(routeLayer);

    map.fitBounds(L.latLngBounds(coords).pad(0.12));

    const total = sampled.length - 1;
    const pct = (k) => Math.round((counts[k] / total) * 100);

    let verdict = "ANY";
    let title = "Sit anywhere";
    let sub = "The sun is mostly ahead/behind or it's a night trip.";

    if (counts.LEFT === 0 && counts.RIGHT === 0) {
      verdict = counts.NIGHT > counts.ANY ? "NIGHT" : "ANY";
      title = verdict === "NIGHT" ? "Night trip — sit anywhere" : "Sun ahead/behind — sit anywhere";
    } else if (counts.LEFT === counts.RIGHT) {
      verdict = "TIE";
      title = "It's a tie!";
      sub = "Both sides get equal sun exposure along this route.";
    } else if (counts.LEFT > counts.RIGHT) {
      verdict = "LEFT";
      title = "Sit on the LEFT";
      sub = `Shaded for ${pct("LEFT")}% of the route (sun is mostly on the right).`;
    } else {
      verdict = "RIGHT";
      title = "Sit on the RIGHT";
      sub = `Shaded for ${pct("RIGHT")}% of the route (sun is mostly on the left).`;
    }

    document.getElementById("verdict-title").textContent = title;
    document.getElementById("verdict-sub").textContent = sub;
    updateDiagram(verdict);

    document.getElementById("stats-bar").innerHTML = `
      <div class="stat-pill"><strong style="color:${COLORS.LEFT}">${pct("LEFT")}%</strong><span>Left</span></div>
      <div class="stat-pill"><strong style="color:${COLORS.RIGHT}">${pct("RIGHT")}%</strong><span>Right</span></div>
      <div class="stat-pill"><strong style="color:${COLORS.ANY}">${pct("ANY")}%</strong><span>Any</span></div>
      <div class="stat-pill"><strong style="color:${COLORS.NIGHT}">${pct("NIGHT")}%</strong><span>Night</span></div>
    `;

    const overallDir = bearing(start.lat, start.lon, end.lat, end.lon);
    document.getElementById("route-meta").textContent =
      `${route.distanceKm.toFixed(0)} km · ~${durationHours.toFixed(1)} hrs · General heading ${Math.round(overallDir)}° (${compassLabel(overallDir)})`;

    document.getElementById("timeline-list").innerHTML = timeline
      .map(
        (t) =>
          `<li><span>${t.time} (${t.dir})</span><strong style="color:${COLORS[t.side]}">${t.side}</strong></li>`
      )
      .join("");

    resultCard.classList.remove("hidden");
    setStatus("");
  } catch (err) {
    setStatus(err.message || "Something went wrong.", true);
  } finally {
    submitBtn.disabled = false;
  }
});
