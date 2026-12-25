const STRINGS = {
  en: {
    title: "M.A.D. Nav'z status",
    eyebrow: "Public status",
    lede: "This page shows whether the public sites are answering.",
    overallHeading: "Current status",
    loading: "Loading the latest check…",
    lastChecked: "Last checked",
    easternTime: "Eastern Time",
    endpointsHeading: "Sites",
    historyHeading: "Recent checks",
    historyHint: "Each bar is one recorded check, oldest on the left.",
    historyEmpty: "No checks have been recorded yet.",
    legendOk: "Responding",
    legendDegraded: "Slow or partial",
    legendOutage: "Not responding",
    note: "Checks run from GitHub Actions roughly every 10 minutes. This page is hosted separately from the live sites, so it can stay up even when madnavz.com is down. Uptime is calculated only from checks that were actually recorded.",
    loadError: "The latest status file could not be loaded.",
    overall: {
      ok: "All checked sites are responding",
      degraded: "Something is slow or only partly available",
      outage: "The main site is not responding",
      unknown: "Status is not available yet",
    },
    detail: {
      ok: "The latest check reached every public site on this page.",
      degraded: "The main site answered, but at least one check was slow or failed.",
      outage: "The latest check could not get a normal response from the main site.",
      unknown: "Once the first check is recorded, the result will show up here.",
    },
    endpointStatus: {
      ok: "Responding",
      degraded: "Slow",
      outage: "Not responding",
    },
    http: "HTTP",
    latency: "Latency",
    siteStatus: "Status",
    ms: "ms",
    noCode: "—",
    uptime: "Uptime from recorded checks",
    checks: "checks",
    names: {
      main: "Main site",
      method: "Nav'z Method Engine",
      offgrid: "Off-Grid Nav'z",
      novel: "Edges of Distortion",
    },
  },
  es: {
    title: "Estado de M.A.D. Nav'z",
    eyebrow: "Estado público",
    lede: "Aquí se ve si los sitios públicos están respondiendo.",
    overallHeading: "Estado actual",
    loading: "Cargando la última comprobación…",
    lastChecked: "Última comprobación",
    easternTime: "Hora del Este",
    endpointsHeading: "Sitios",
    historyHeading: "Comprobaciones recientes",
    historyHint: "Cada barra es una comprobación registrada, la más antigua a la izquierda.",
    historyEmpty: "Todavía no hay comprobaciones registradas.",
    legendOk: "Responde",
    legendDegraded: "Lento o parcial",
    legendOutage: "No responde",
    note: "Las comprobaciones salen de GitHub Actions más o menos cada 10 minutos. Esta página está alojada aparte de los sitios en vivo, así que puede seguir en línea aunque madnavz.com esté caído. El tiempo en línea se calcula solo con las comprobaciones que de verdad se registraron.",
    loadError: "No se pudo cargar el archivo de estado más reciente.",
    overall: {
      ok: "Todos los sitios revisados están respondiendo",
      degraded: "Algo va lento o solo está disponible en parte",
      outage: "El sitio principal no está respondiendo",
      unknown: "Todavía no hay un estado disponible",
    },
    detail: {
      ok: "La última comprobación llegó a todos los sitios públicos de esta página.",
      degraded: "El sitio principal respondió, pero al menos una comprobación fue lenta o falló.",
      outage: "La última comprobación no obtuvo una respuesta normal del sitio principal.",
      unknown: "Cuando se registre la primera comprobación, el resultado aparecerá aquí.",
    },
    endpointStatus: {
      ok: "Responde",
      degraded: "Lento",
      outage: "No responde",
    },
    http: "HTTP",
    latency: "Latencia",
    siteStatus: "Estado",
    ms: "ms",
    noCode: "—",
    uptime: "Tiempo en línea según las comprobaciones registradas",
    checks: "comprobaciones",
    names: {
      main: "Sitio principal",
      method: "Motor de métodos Nav'z",
      offgrid: "Off-Grid Nav'z",
      novel: "Edges of Distortion",
    },
  },
};

const LANG_KEY = "madnavz-status-lang";

let currentLang = "en";
let latestStatus = null;
let latestHistory = null;
let loadFailed = false;

function detectLang() {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === "en" || saved === "es") return saved;
  return navigator.language && navigator.language.toLowerCase().startsWith("es")
    ? "es"
    : "en";
}

function t() {
  return STRINGS[currentLang];
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatNavz(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/(M\.A\.D\. Nav'z)|Nav'z/g, (match, fullBrand) => {
    if (fullBrand) return fullBrand;
    return `<span class="navz">Nav'z</span>`;
  });
}

function formatTime(iso, timeZone) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const locale = currentLang === "es" ? "es" : "en";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

function cacheBust(path) {
  return `${path}?t=${Date.now()}`;
}

async function loadJson(path) {
  const response = await fetch(cacheBust(path), {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to load ${path}`);
  }
  return response.json();
}

function applyStaticCopy() {
  const copy = t();
  document.documentElement.lang = currentLang;
  document.title = copy.title;

  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (copy[key]) node.textContent = copy[key];
  });

  document.querySelectorAll(".lang-btn").forEach((button) => {
    const pressed = button.getAttribute("data-lang") === currentLang;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
  });
}

function setOverall(state) {
  const copy = t();
  const badge = document.getElementById("overall-badge");
  const label = document.getElementById("overall-label");
  const detail = document.getElementById("overall-detail");
  badge.dataset.state = state;
  label.removeAttribute("data-i18n");
  label.textContent = copy.overall[state] || copy.overall.unknown;
  detail.textContent = copy.detail[state] || copy.detail.unknown;
}

function renderTimes(iso) {
  document.getElementById("checked-local").textContent = formatTime(
    iso,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  document.getElementById("checked-eastern").textContent = formatTime(
    iso,
    "America/New_York",
  );
}

function endpointName(endpoint) {
  const copy = t();
  return copy.names[endpoint.id] || (endpoint.name && endpoint.name[currentLang]) || endpoint.id;
}

function renderEndpoints(status) {
  const copy = t();
  const list = document.getElementById("endpoint-list");
  const uptime = document.getElementById("uptime-summary");
  list.innerHTML = "";

  if (!status || !Array.isArray(status.endpoints)) {
    uptime.textContent = "";
    return;
  }

  if (status.uptime && status.uptime.checks) {
    const percent =
      status.uptime.uptimePercent == null ? "—" : `${status.uptime.uptimePercent}%`;
    uptime.textContent = `${copy.uptime}: ${percent} · ${status.uptime.checks} ${copy.checks}`;
  } else {
    uptime.textContent = "";
  }

  for (const endpoint of status.endpoints) {
    const card = document.createElement("article");
    card.className = "endpoint";
    const code = endpoint.httpStatus == null ? copy.noCode : String(endpoint.httpStatus);
    const latency =
      endpoint.latencyMs == null ? copy.noCode : `${endpoint.latencyMs} ${copy.ms}`;
    const state = endpoint.status || "outage";
    card.innerHTML = `
      <div>
        <div class="endpoint-name">${formatNavz(endpointName(endpoint))}</div>
        <a class="endpoint-url" href="${escapeHtml(endpoint.url)}" rel="noopener noreferrer">${escapeHtml(endpoint.url)}</a>
      </div>
      <div>
        <span class="metric-label">${escapeHtml(copy.siteStatus)}</span>
        <span class="metric-value">${escapeHtml(copy.endpointStatus[state] || state)}</span>
      </div>
      <div>
        <span class="metric-label">${escapeHtml(copy.http)}</span>
        <span class="metric-value">${escapeHtml(code)}</span>
      </div>
      <div>
        <span class="metric-label">${escapeHtml(copy.latency)}</span>
        <span class="metric-value">${escapeHtml(latency)}</span>
      </div>
    `;
    list.appendChild(card);
  }
}

function renderHistory(history) {
  const strip = document.getElementById("history-strip");
  const empty = document.getElementById("history-empty");
  strip.innerHTML = "";

  const checks = history && Array.isArray(history.checks) ? history.checks : [];
  if (!checks.length) {
    empty.hidden = false;
    strip.hidden = true;
    return;
  }

  empty.hidden = true;
  strip.hidden = false;
  strip.setAttribute(
    "aria-label",
    currentLang === "es"
      ? `Historial de ${checks.length} comprobaciones`
      : `History of ${checks.length} checks`,
  );

  for (const check of checks) {
    const bar = document.createElement("span");
    const state = check.overall || "outage";
    bar.className = `history-bar ${state}`;
    bar.title = `${check.checkedAt || ""} · ${state}`;
    strip.appendChild(bar);
  }
}

function render() {
  applyStaticCopy();

  if (loadFailed) {
    setOverall("unknown");
    document.getElementById("overall-detail").textContent = t().loadError;
    renderTimes(null);
    renderEndpoints(null);
    renderHistory(null);
    return;
  }

  if (!latestStatus) {
    setOverall("unknown");
    renderTimes(null);
    return;
  }

  const state = latestStatus.overall || "unknown";
  setOverall(state);
  renderTimes(latestStatus.checkedAt || latestStatus.generatedAt);
  renderEndpoints(latestStatus);
  renderHistory(latestHistory);
}

async function refresh() {
  try {
    const [status, history] = await Promise.all([
      loadJson("./status.json"),
      loadJson("./history.json"),
    ]);
    latestStatus = status;
    latestHistory = history;
    loadFailed = false;
  } catch (error) {
    loadFailed = true;
  }
  render();
}

function setLang(lang) {
  currentLang = lang;
  localStorage.setItem(LANG_KEY, lang);
  render();
}

document.querySelectorAll(".lang-btn").forEach((button) => {
  button.addEventListener("click", () => {
    setLang(button.getAttribute("data-lang"));
  });
});

currentLang = detectLang();
render();
refresh();
setInterval(refresh, 60_000);
