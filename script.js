// API endpoints and local storage settings
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const CACHE_DURATION = 30 * 60 * 1000;
const CACHE_PREFIX = "my-weather-cache-";
const RECENT_KEY = "my-weather-recent-cities";
const UNIT_KEY = "my-weather-temperature-unit";

const weatherCodes = {
  0: { text: "صاف" },
  1: { text: "کمی ابری" },
  2: { text: "کمی ابری" },
  3: { text: "ابری" },
  45: { text: "مه" },
  48: { text: "مه" },
  51: { text: "نم‌نم باران" },
  53: { text: "نم‌نم باران" },
  55: { text: "نم‌نم باران" },
  56: { text: "نم‌نم باران" },
  57: { text: "نم‌نم باران" },
  61: { text: "باران" },
  63: { text: "باران" },
  65: { text: "باران" },
  66: { text: "باران" },
  67: { text: "باران" },
  71: { text: "برف" },
  73: { text: "برف" },
  75: { text: "برف" },
  77: { text: "برف" },
  80: { text: "رگبار باران" },
  81: { text: "رگبار باران" },
  82: { text: "رگبار باران" },
  85: { text: "رگبار برف" },
  86: { text: "رگبار برف" },
  95: { text: "رعد و برق" },
  96: { text: "رعد و برق" },
  99: { text: "رعد و برق" },
};

const elements = {
  form: document.querySelector("#search-form"),
  input: document.querySelector("#city-input"),
  searchButton: document.querySelector("#search-button"),
  message: document.querySelector("#message"),
  results: document.querySelector("#city-results"),
  recent: document.querySelector("#recent-cities"),
  weather: document.querySelector("#weather-section"),
  currentCard: document.querySelector("#current-card"),
  unitToggle: document.querySelector("#unit-toggle"),
  location: document.querySelector("#location-name"),
  date: document.querySelector("#current-date"),
  icon: document.querySelector("#current-icon"),
  temperature: document.querySelector("#current-temperature"),
  temperatureUnit: document.querySelector("#temperature-unit"),
  description: document.querySelector("#weather-description"),
  feelsLike: document.querySelector("#feels-like"),
  humidity: document.querySelector("#humidity"),
  wind: document.querySelector("#wind-speed"),
  forecast: document.querySelector("#forecast-list"),
  source: document.querySelector("#data-source"),
};

let selectedWeather = null;

let temperatureUnit =
  readStorage(UNIT_KEY) === "fahrenheit" ? "fahrenheit" : "celsius";

let activeRequest = 0;

// Read browser storage safely
function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Save browser storage values safely
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// Show status, success, and error messages
function showMessage(message, type = "") {
  elements.message.textContent = message;
  elements.message.className = `message ${type}`.trim();
}

// Toggle loading state and prevent duplicate submissions
function setLoading(isLoading) {
  elements.searchButton.disabled = isLoading;
  elements.input.disabled = isLoading;
  elements.form.classList.toggle("is-loading", isLoading);
}

// Fetch JSON and handle HTTP errors
async function fetchJson(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

// Convert Celsius to the selected temperature unit
function convertTemperature(value) {
  return temperatureUnit === "fahrenheit" ? (value * 9) / 5 + 32 : value;
}

// Format a temperature value with its unit symbol
function formatTemperature(value) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "—";
  }

  return `${Math.round(convertTemperature(Number(value)))}°`;
}

// Format API dates using the Persian calendar
function formatDate(dateString, options = {}) {
  const date = new Date(`${dateString}T12:00:00`);

  return new Intl.DateTimeFormat("fa-IR", options).format(date);
}

// Return weather description
function getWeatherInfo(code) {
  return (
    weatherCodes[code] || {
      text: "نامشخص",
    }
  );
}

// Return an emoji for each weather condition
function getWeatherEmoji(code, isDay = true) {
  if (code === 0) return isDay ? "☀️" : "🌙";
  if (code === 1) return isDay ? "🌤️" : "🌙";
  if (code === 2) return "⛅";
  if (code === 3) return "☁️";

  if ([45, 48].includes(code)) {
    return "🌫️";
  }

  if ([51, 53, 55, 56, 57].includes(code)) {
    return "🌦️";
  }

  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return "🌧️";
  }

  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return "❄️";
  }

  if ([95, 96, 99].includes(code)) {
    return "⛈️";
  }

  return "?";
}

// Build a cache key from city coordinates
function getCacheKey(city) {
  return `${CACHE_PREFIX}${Number(city.latitude).toFixed(3)}-${Number(city.longitude).toFixed(3)}`;
}

// Read and validate cached weather data
function readCache(city) {
  try {
    const saved = readStorage(getCacheKey(city));

    if (!saved) {
      return null;
    }

    const parsed = JSON.parse(saved);

    return parsed && parsed.weather && Number.isFinite(parsed.savedAt)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

// Store weather data with its save time.
function saveCache(city, weather) {
  const saved = writeStorage(
    getCacheKey(city),
    JSON.stringify({ savedAt: Date.now(), weather }),
  );

  if (!saved) {
    showMessage(
      "ذخیره‌سازی مرورگر در دسترس نیست؛ اطلاعات فعلی همچنان نمایش داده می‌شود.",
    );
  }
}

// Request current weather and a seven-day forecast.
async function requestWeather(city) {
  const params = new URLSearchParams({
    latitude: city.latitude,
    longitude: city.longitude,
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: "7",
  });

  return fetchJson(`${FORECAST_URL}?${params.toString()}`);
}

// Calculate the age of cached weather data.
function formatAge(milliseconds) {
  const minutes = Math.max(1, Math.floor(milliseconds / 60000));

  if (minutes < 60) {
    return `${minutes} دقیقه پیش`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (remainingMinutes === 0) {
    return `${hours} ساعت پیش`;
  }

  return `${hours} ساعت و ${remainingMinutes} دقیقه پیش`;
}

// Load fresh weather or fall back to cached data.
async function loadWeather(city, requestId) {
  const cached = readCache(city);

  if (cached && Date.now() - cached.savedAt < CACHE_DURATION) {
    if (requestId !== activeRequest) {
      return;
    }

    renderWeather(city,cached.weather,`نمایش از حافظه موقت • ${formatAge(Date.now() - cached.savedAt)} به‌روزرسانی شده`);

    showMessage("اطلاعات از حافظه موقت مرورگر نمایش داده شد.", "success");

    return;
  }

  try {
    const weather = await requestWeather(city);

    if (
      !weather.current ||
      !weather.daily ||
      !Array.isArray(weather.daily.time)
    ) {
      throw new Error("Incomplete weather response");
    }

    if (requestId !== activeRequest) {
      return;
    }

    saveCache(city, weather);

    renderWeather(city, weather, "اطلاعات به‌روز");

    showMessage("اطلاعات آب‌وهوا با موفقیت دریافت شد.", "success");
  } catch (error) {
    if (requestId !== activeRequest) {
      return;
    }

    if (cached?.weather) {
      renderWeather(
        city,
        cached.weather,
        `نمایش از حافظه موقت • ${formatAge(Date.now() - cached.savedAt)} از آخرین به‌روزرسانی`,
      );

      showMessage(
        "ارتباط با سرویس برقرار نشد؛ آخرین اطلاعات ذخیره‌شده این شهر نمایش داده شده است.",
        "error",
      );
    } else {
      showMessage(
        "دریافت اطلاعات آب‌وهوا ممکن نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.",
        "error",
      );

      console.error(error);
    }
  }
}

// Read and validate the five most recent cities.
function getRecentCities() {
  try {
    const recent = JSON.parse(readStorage(RECENT_KEY) || "[]");

    return Array.isArray(recent)
      ? recent.filter(
          (city) =>
            city &&
            city.name &&
            Number.isFinite(Number(city.latitude)) &&
            Number.isFinite(Number(city.longitude)),
        )
      : [];
  } catch {
    return [];
  }
}

// Save a selected city in the recent-city list.
function addRecentCity(city) {
  const recent = getRecentCities().filter(
    (item) => Number(item.id) !== Number(city.id),
  );

  recent.unshift({
    id: city.id,
    name: city.name,
    country: city.country,
    admin1: city.admin1,
    latitude: city.latitude,
    longitude: city.longitude,
    timezone: city.timezone,
  });

  if (!writeStorage(RECENT_KEY, JSON.stringify(recent.slice(0, 5)))) {
    showMessage("امکان ذخیره فهرست شهرهای اخیر وجود ندارد.");
  }

  renderRecentCities();
}

// Render recent cities as accessible buttons.
function renderRecentCities() {
  const cities = getRecentCities();

  elements.recent.replaceChildren();

  if (!cities.length) {
    return;
  }

  const label = document.createElement("span");
  label.className = "recent-label";
  label.textContent = "شهرهای اخیر:";

  elements.recent.append(label);

  cities.forEach((city) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "recent-city";
    button.textContent = city.name;

    button.addEventListener("click", () => selectCity(city));

    elements.recent.append(button);
  });
}

// Render matching city search results.
function renderCityResults(cities) {
  elements.results.replaceChildren();

  cities.forEach((city) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "city-option";

    const name = document.createElement("strong");
    name.textContent = city.name;

    const details = document.createElement("small");
    details.textContent =
      [city.admin1, city.country].filter(Boolean).join("، ") ||
      "موقعیت جغرافیایی";

    button.append(name, details);

    button.addEventListener("click", () => selectCity(city));

    elements.results.append(button);
  });
}

// Select a city and load its weather.
async function selectCity(city) {
  const requestId = ++activeRequest;

  elements.results.replaceChildren();
  elements.weather.hidden = false;

  addRecentCity(city);

  setLoading(true);
  showMessage("در حال دریافت وضعیت آب‌وهوا...");

  try {
    await loadWeather(city, requestId);
  } finally {
    if (requestId === activeRequest) {
      setLoading(false);
    }
  }
}

// Search for a city and handle different result counts.
async function searchCity(cityName, requestId) {
  const params = new URLSearchParams({
    name: cityName,
    count: "5",
    language: "fa",
    format: "json",
  });

  const data = await fetchJson(`${GEOCODING_URL}?${params.toString()}`);

  if (requestId !== activeRequest) {
    return;
  }

  const cities = data.results || [];

  if (!cities.length) {
    elements.results.replaceChildren();

    showMessage("شهری با این نام پیدا نشد.", "error");

    return;
  }

  if (cities.length === 1) {
    await selectCity(cities[0]);

    return;
  }

  renderCityResults(cities);

  showMessage("چند شهر با این نام پیدا شد؛ شهر موردنظر را انتخاب کنید.");
}

// Format wind speed using the API unit.
function formatWind(speed, unit) {
  if (
    speed === null ||
    speed === undefined ||
    !Number.isFinite(Number(speed))
  ) {
    return "—";
  }

  return `${Math.round(Number(speed))} ${unit || "km/h"}`;
}

// Render current weather and preserve its source label.
function renderWeather(city, weather, sourceLabel) {
  selectedWeather = {
    city,
    weather,
    sourceLabel,
  };

  const current = weather.current;
  const info = getWeatherInfo(current.weather_code);

  elements.weather.hidden = false;

  elements.location.textContent = [city.name, city.admin1, city.country]
    .filter(Boolean)
    .join("، ");

  elements.date.textContent = formatDate(current.time.slice(0, 10), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  elements.icon.textContent = getWeatherEmoji(
    current.weather_code,
    current.is_day === 1,
  );

  elements.temperature.textContent = Math.round(
    convertTemperature(current.temperature_2m),
  );

  elements.temperatureUnit.textContent =
    temperatureUnit === "fahrenheit" ? "°F" : "°C";

  elements.description.textContent = info.text;

  elements.feelsLike.textContent = formatTemperature(
    current.apparent_temperature,
  );

  elements.humidity.textContent =
    current.relative_humidity_2m == null
      ? "—"
      : `${current.relative_humidity_2m}%`;

  elements.wind.textContent = formatWind(
    current.wind_speed_10m,
    weather.current_units?.wind_speed_10m,
  );

  elements.source.textContent = sourceLabel;

  elements.currentCard.classList.toggle("day-card", current.is_day === 1);

  elements.currentCard.classList.toggle("night-card", current.is_day === 0);

  renderForecast(weather.daily);
  updateUnitButton();
}

// Build forecast cards from daily API records.
function renderForecast(daily) {
  elements.forecast.replaceChildren();

  daily.time.forEach((date, index) => {
    const info = getWeatherInfo(daily.weather_code[index]);

    const item = document.createElement("li");
    item.className = "forecast-card";

    const day = document.createElement("span");
    day.className = "forecast-day";

    day.textContent =
      index === 0 ? "امروز" : formatDate(date, { weekday: "long" });

    const icon = document.createElement("span");
    icon.className = "forecast-icon";
    icon.textContent = getWeatherEmoji(daily.weather_code[index]);

    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", info.text);

    const description = document.createElement("span");
    description.className = "forecast-description";
    description.textContent = info.text;

    const temperatures = document.createElement("span");
    temperatures.className = "forecast-temperatures";

    const high = document.createElement("span");
    high.textContent = formatTemperature(daily.temperature_2m_max[index]);

    const low = document.createElement("span");
    low.className = "forecast-low";
    low.textContent = formatTemperature(daily.temperature_2m_min[index]);

    temperatures.append(high, low);

    const rain = document.createElement("span");
    rain.className = "rain-chance";

    const rainIcon = document.createElement("span");
    rainIcon.textContent = "💧";
    rainIcon.setAttribute("aria-hidden", "true");

    const rainText = document.createElement("span");

    const probability = daily.precipitation_probability_max?.[index];

    rainText.textContent = `${probability ?? "—"}٪ احتمال بارش`;

    rain.append(rainIcon, rainText);

    item.append(day, icon, description, temperatures, rain);

    elements.forecast.append(item);
  });
}

// Update temperature unit styling and accessible label.
function updateUnitButton() {
  const isCelsius = temperatureUnit === "celsius";

  elements.unitToggle
    .querySelector('[data-unit="celsius"]')
    .classList.toggle("active-unit", isCelsius);

  elements.unitToggle
    .querySelector('[data-unit="fahrenheit"]')
    .classList.toggle("active-unit", !isCelsius);

  elements.unitToggle.setAttribute(
    "aria-label",
    `واحد فعلی ${isCelsius ? "سلسیوس" : "فارنهایت"} است؛ برای تغییر کلیک کنید`,
  );
}

// Handle city search submissions.
elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const cityName = elements.input.value.trim();

  elements.results.replaceChildren();

  if (!cityName) {
    showMessage("لطفاً نام یک شهر را وارد کنید.", "error");
    return;
  }

  const requestId = ++activeRequest;

  setLoading(true);
  showMessage("در حال جستجوی شهر...");

  try {
    await searchCity(cityName, requestId);
  } catch (error) {
    if (requestId === activeRequest) {
      showMessage(
        "جستجوی شهر با مشکل روبه‌رو شد. اتصال اینترنت را بررسی و دوباره تلاش کنید.",
        "error",
      );

      console.error(error);
    }
  } finally {
    if (requestId === activeRequest) {
      setLoading(false);
    }
  }
});

// Switch temperature units without another API request.
elements.unitToggle.addEventListener("click", () => {
  temperatureUnit = temperatureUnit === "celsius" ? "fahrenheit" : "celsius";

  writeStorage(UNIT_KEY, temperatureUnit);

  updateUnitButton();

  if (selectedWeather) {
    renderWeather(
      selectedWeather.city,
      selectedWeather.weather,
      selectedWeather.sourceLabel,
    );
  }
});

// Restore saved preferences and recent cities.
updateUnitButton();
renderRecentCities();