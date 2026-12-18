# ShadeSeat ☀️

**Sun-side seat advisor using real road geometry & solar tracking.**

Never get stuck roasting in the window seat again. ShadeSeat computes the actual driving route between your start and destination, tracks the sun's position throughout the trip, and tells you whether to sit on the **left** or **right** side of the vehicle to stay in the shade.

🔗 **Live Demo:** [shadeseat.pages.dev](https://shadeseat.pages.dev)

---

## ✨ Features

- **Real Road Routing (OSRM):** Samples actual turn-by-turn road bearings instead of a straight-line estimate.
- **Solar Position Tracking (SunCalc):** Calculates the sun's azimuth and altitude at each segment based on departure date, time, timezone, and trip duration.
- **Auto-Detected Start Location:** Uses browser geolocation with Nominatim reverse geocoding to automatically fill in your current area (e.g., *Dwarka, Delhi*) and center the map.
- **Location Autocomplete:** Debounced Nominatim search dropdown for quick start and destination selection with keyboard navigation.
- **Smart Defaults:** Automatically pre-fills your current local date and departure time.
- **Interactive Dark Map:** Leaflet map with OpenStreetMap tiles styled for dark mode, color-coded by recommended seat side:
  - 🟢 **Left** — sun is on the right
  - 🟠 **Right** — sun is on the left
  - ⚪ **Any** — sun is ahead or behind
  - 🟣 **Night** — sun is below the horizon
- **Top-Down Seat Diagram & Breakdown:** Visual SVG verdict, percentage summary, route distance/duration, and a time-stamped checkpoint list.
- **Python CLI:** Includes the original command-line version (`shadeseat.py`).

---

## 🛠️ Tech Stack

- **Web Frontend:** HTML, CSS, JavaScript
- **Mapping & Routing:** [Leaflet](https://leafletjs.com/), [OpenStreetMap](https://www.openstreetmap.org/), [OSRM](https://project-osrm.org/)
- **Geocoding:** [Nominatim API](https://nominatim.org/)
- **Solar Math:** [SunCalc](https://github.com/mourner/suncalc)
- **CLI:** Python (`shadeseat.py`)
- **Hosting:** [Cloudflare Pages](https://pages.cloudflare.com/)

---

## 📁 Project Structure

```text
ShadeSeat/
├── web/
│   ├── index.html       # App layout & top-down SVG seat diagram
│   ├── style.css        # Dark UI, autocomplete dropdown & map theme
│   └── app.js           # Geolocation, autocomplete, OSRM routing & SunCalc logic
├── shadeseat.py         # Original Python CLI script
├── requirements.txt     # Python dependencies
├── LICENSE
└── README.md
```




## 👤 Author

**Naveen** — B.Tech EE, NSUT  
[GitHub](https://github.com/lol-naveen) · [LinkedIn](https://www.linkedin.com/in/naveeeenn/) · [Live App](https://shadeseat.pages.dev)
