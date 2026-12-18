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

// Default date & time to user's current local date and time
const dateInput = document.getElementById("date");
const timeInput = document.getElementById("time");
const now = new Date();
const pad2 = (n) => String(n).padStart(2, "0");
dateInput.value = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
timeInput.value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

// Initialize Leaflet map (centered on India until user location loads)
const map = L.map("map").setView([24.5, 76.5], 5);
L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
  attribution: "Tiles &copy; Esri",
  maxZoom: 16,
}).addTo(map);
const routeLayer = L.layerGroup().addTo(map);

// State for auto-detected & selected locations
let userCoords = null;
let detectedLabel = "";
let userMarker = null;
let selectedStart = null;
let selectedEnd = null;

const originInput = document.getElementById("origin");
const destInput = document.getElementById("destination");

async function reverseGeocode(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14&addressdetails=1`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return "Your location";
    const data = await res.json();
    const addr = data.address || {};
    const area =
      addr.suburb ||
      addr.neighbourhood ||
      addr.city_district ||
      addr.town ||
      addr.village ||
      addr.county ||
      "";
    const city = addr.city || addr.state_district || addr.state || "";
    const parts = [area, city].filter((p, i, arr) => p && arr.indexOf(p) === i);
    return parts.length
      ? parts.join(", ")
      : (data.display_name || "Your location").split(",").slice(0, 2).join(", ").trim();
  } catch {
    return "Your location";
  }
}

if ("geolocation" in navigator) {
  originInput.placeholder = "Detecting your location…";
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      map.setView([latitude, longitude], 13);

      const label = await reverseGeocode(latitude, longitude);
      detectedLabel = label;
      userCoords = { lat: latitude, lon: longitude, name: label };

      if (!originInput.value.trim()) {
        originInput.value = label;
        selectedStart = userCoords;
      }

      if (userMarker) map.removeLayer(userMarker);
      userMarker = L.circleMarker([latitude, longitude], {
        radius: 7,
        color: "#fff",
        fillColor: "#38bdf8",
        fillOpacity: 1,
      })
        .bindPopup(`<b>${label}</b>`)
        .addTo(map);
    },
    () => {
      originInput.placeholder = "Enter start location";
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// Autocomplete dropdown setup (Nominatim + debounce)
function setupAutocomplete(inputEl, onSelect) {
  const listEl = document.createElement("ul");
  listEl.className = "suggestions hidden";
  inputEl.parentElement.appendChild(listEl);

  let timer = null;
  let controller = null;
  let items = [];
  let activeIndex = -1;

  const hide = () => {
    listEl.classList.add("hidden");
    listEl.innerHTML = "";
    items = [];
    activeIndex = -1;
  };

  const choose = (item) => {
    const shortName = item.display_name.split(",").slice(0, 2).join(", ").trim();
    inputEl.value = shortName;
    onSelect({
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon),
      name: item.display_name.split(",")[0].trim(),
    });
    hide();
  };

  inputEl.addEventListener("input", () => {
    onSelect(null);
    const q = inputEl.value.trim();
    clearTimeout(timer);
    if (controller) controller.abort();

    if (q.length < 1) {
      hide();
      return;
    }

    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        // Bias results toward India when user is typing short queries
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&countrycodes=in&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        items = data;
        activeIndex = -1;

        if (!items.length) {
          hide();
          return;
        }

        listEl.innerHTML = items
          .map((item, idx) => {
            const parts = item.display_name.split(",");
            const title = parts[0].trim();
            const sub = parts.slice(1, 4).join(",").trim();
            return `<li data-idx="${idx}">${title}${sub ? `<small>${sub}</small>` : ""}</li>`;
          })
          .join("");
        listEl.classList.remove("hidden");
      } catch (err) {
        if (err.name !== "AbortError") hide();
      }
    }, 350);
  });

  listEl.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    e.preventDefault();
    const item = items[Number(li.dataset.idx)];
    if (item) choose(item);
  });

  inputEl.addEventListener("keydown", (e) => {
    if (listEl.classList.contains("hidden") || !items.length) return;
    const lis = listEl.querySelectorAll("li");
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % items.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + items.length) % items.length;
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      choose(items[activeIndex]);
      return;
    } else if (e.key === "Escape") {
      hide();
      return;
    } else {
      return;
    }
    lis.forEach((el, i) => el.classList.toggle("active", i === activeIndex));
  });

  inputEl.addEventListener("blur", () => {
    setTimeout(hide, 150);
  });
}

setupAutocomplete(originInput, (place) => {
  selectedStart = place;
});
setupAutocomplete(destInput, (place) => {
  selectedEnd = place;
});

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

  const sunAz = (toDeg(sunPos.azimuth) + 180 + 360) % 360;
  const diff = (sunAz - travelDir + 360) % 360;

  if (diff < 20 || diff > 340 || Math.abs(diff - 180) < 20) return "ANY";
  return diff < 180 ? "LEFT" : "RIGHT";
}

function buildUtcDate(dateStr, timeStr, offsetMinutes) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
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
    const originQuery = originInput.value.trim();
    const destQuery = destInput.value.trim();
    const dateStr = dateInput.value;
    const timeStr = timeInput.value;
    const offsetMin = Number(document.getElementById("timezone").value);
    const customDuration = document.getElementById("duration").value;

    setStatus("Looking up locations…");
    const useCurrent =
      userCoords &&
      (originQuery === detectedLabel || originQuery.toLowerCase() === "your location");

    const startPromise = selectedStart
      ? Promise.resolve(selectedStart)
      : useCurrent
        ? Promise.resolve(userCoords)
        : geocode(originQuery);

    const endPromise = selectedEnd ? Promise.resolve(selectedEnd) : geocode(destQuery);

    const [start, end] = await Promise.all([startPromise, endPromise]);

    setStatus("Fetching real road route via OSRM…");
    const route = await fetchRoute(start, end);
    const durationHours = customDuration ? parseFloat(customDuration) : route.durationHours;
    const departUtc = buildUtcDate(dateStr, timeStr, offsetMin);

    const coords = route.coords;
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

      const checkStep = Math.max(1, Math.floor((sampled.length - 1) / 8));
      if (i % checkStep === 0 || i === sampled.length - 2) {
        timeline.push({
          time: formatInOffset(segTime, offsetMin),
          dir: `${Math.round(dir)}° ${compassLabel(dir)}`,
          side,
        });
      }
    }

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
