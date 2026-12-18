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

// Initialize Leaflet map (centered on India until user location loads)
const map = L.map("map").setView([24.5, 76.5], 5);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
  maxZoom: 19,
}).addTo(map);

const routeLayer = L.layerGroup().addTo(map);

// Auto-detect user's live location and focus the map there
let userCoords = null;
let userMarker = null;
const originInput = document.getElementById("origin");

if ("geolocation" in navigator) {
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude } = pos.coords;
      userCoords = { lat: latitude, lon: longitude, name: "Your location" };
      originInput.value = "Your location";
      map.setView([latitude, longitude], 13);

      if (userMarker) map.removeLayer(userMarker);
      userMarker = L.circleMarker([latitude, longitude], {
        radius: 7,
        color: "#fff",
        fillColor: "#38bdf8",
        fillOpacity: 1,
      })
        .bindPopup("<b>Your location</b>")
        .addTo(map);
    },
    () => {
      // If permission denied, leave field blank for manual entry
      originInput.placeholder = "Enter start location";
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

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
