#!/usr/bin/env node
/**
 * Zero-dependency health checker for the public M.A.D. Nav'z sites.
 * Probes only endpoints that were verified to return HTTP 200 without signing in.
 * Writes status.json and appends to history.json from real probe results.
 */

import { readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATUS_PATH = join(ROOT, "status.json");
const HISTORY_PATH = join(ROOT, "history.json");

const USER_AGENT = "MADNavz-Status-Monitor/1.0";
const TIMEOUT_MS = 15_000;
const DEGRADED_LATENCY_MS = 3_000;
const HISTORY_LIMIT = 288;

/**
 * Verified public endpoints (checked 2026-12-25):
 * - https://madnavz.com/                         200 HTML
 * - https://method.madnavz.com/                  200 HTML
 * - https://off-grid.madnavz.com/                200 HTML
 * - https://edgesofdistortion.madnavz.com/       200 HTML
 *
 * Not monitored (would cause false failures):
 * - https://madnavz.com/api/health               401 Sign in first
 * - https://madnavz.com/health                   404 No such route
 */
const ENDPOINTS = [
  {
    id: "main",
    url: "https://madnavz.com/",
    name: { en: "Main site", es: "Sitio principal" },
  },
  {
    id: "method",
    url: "https://method.madnavz.com/",
    name: { en: "Nav'z Method Engine", es: "Motor de métodos Nav'z" },
  },
  {
    id: "offgrid",
    url: "https://off-grid.madnavz.com/",
    name: { en: "Off-Grid Nav'z", es: "Off-Grid Nav'z" },
  },
  {
    id: "novel",
    url: "https://edgesofdistortion.madnavz.com/",
    name: { en: "Edges of Distortion", es: "Edges of Distortion" },
  },
];

function utcNow() {
  return new Date().toISOString();
}

function classify(httpStatus, latencyMs, error) {
  if (error || httpStatus == null || httpStatus < 200 || httpStatus >= 400) {
    return "outage";
  }
  if (httpStatus >= 300 || latencyMs >= DEGRADED_LATENCY_MS) {
    return "degraded";
  }
  return "ok";
}

function overallFrom(results) {
  const main = results.find((item) => item.id === "main");
  if (!main || main.status === "outage") {
    return "outage";
  }
  if (results.some((item) => item.status === "outage" || item.status === "degraded")) {
    return "degraded";
  }
  return "ok";
}

function roundPercent(part, total) {
  if (!total) return null;
  return Math.round((part / total) * 10000) / 100;
}

async function readJson(path, fallback) {
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

async function writeJsonAtomic(path, data) {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tmp, path);
}

async function probe(endpoint) {
  const checkedAt = utcNow();
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let httpStatus = null;
  let error = null;

  try {
    const response = await fetch(endpoint.url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    httpStatus = response.status;
    await response.arrayBuffer();
  } catch (err) {
    if (err && err.name === "AbortError") {
      error = `Timed out after ${TIMEOUT_MS} ms`;
    } else {
      error = err && err.message ? String(err.message) : "Request failed";
    }
  } finally {
    clearTimeout(timer);
  }

  const latencyMs = Math.round(performance.now() - started);
  const status = classify(httpStatus, latencyMs, error);

  return {
    id: endpoint.id,
    url: endpoint.url,
    name: endpoint.name,
    status,
    httpStatus,
    latencyMs,
    ok: status === "ok",
    error,
    checkedAt,
  };
}

function computeUptime(checks) {
  const total = checks.length;
  const counts = { ok: 0, degraded: 0, outage: 0 };
  const byEndpoint = {};

  for (const endpoint of ENDPOINTS) {
    byEndpoint[endpoint.id] = { ok: 0, degraded: 0, outage: 0, checks: 0 };
  }

  for (const check of checks) {
    if (counts[check.overall] != null) {
      counts[check.overall] += 1;
    }
    for (const endpoint of check.endpoints || []) {
      const bucket = byEndpoint[endpoint.id];
      if (!bucket) continue;
      bucket.checks += 1;
      if (bucket[endpoint.status] != null) {
        bucket[endpoint.status] += 1;
      }
    }
  }

  const reachable = counts.ok + counts.degraded;
  const endpoints = {};
  for (const [id, bucket] of Object.entries(byEndpoint)) {
    const up = bucket.ok + bucket.degraded;
    endpoints[id] = {
      checks: bucket.checks,
      ok: bucket.ok,
      degraded: bucket.degraded,
      outage: bucket.outage,
      uptimePercent: roundPercent(up, bucket.checks),
    };
  }

  return {
    checks: total,
    ok: counts.ok,
    degraded: counts.degraded,
    outage: counts.outage,
    uptimePercent: roundPercent(reachable, total),
    windowStart: total ? checks[0].checkedAt : null,
    windowEnd: total ? checks[total - 1].checkedAt : null,
    endpoints,
  };
}

function historyEntry(results, overall, checkedAt) {
  return {
    checkedAt,
    overall,
    endpoints: results.map((item) => ({
      id: item.id,
      status: item.status,
      httpStatus: item.httpStatus,
      latencyMs: item.latencyMs,
    })),
  };
}

async function main() {
  const previousHistory = await readJson(HISTORY_PATH, { checks: [] });
  const priorChecks = Array.isArray(previousHistory.checks) ? previousHistory.checks : [];

  const results = [];
  for (const endpoint of ENDPOINTS) {
    results.push(await probe(endpoint));
  }

  const checkedAt = utcNow();
  const overall = overallFrom(results);
  const nextChecks = [...priorChecks, historyEntry(results, overall, checkedAt)].slice(
    -HISTORY_LIMIT,
  );
  const uptime = computeUptime(nextChecks);

  const status = {
    generatedAt: checkedAt,
    checkedAt,
    overall,
    userAgent: USER_AGENT,
    timeoutMs: TIMEOUT_MS,
    degradedLatencyMs: DEGRADED_LATENCY_MS,
    endpoints: results,
    uptime,
  };

  const history = {
    updatedAt: checkedAt,
    maxChecks: HISTORY_LIMIT,
    checks: nextChecks,
  };

  await writeJsonAtomic(STATUS_PATH, status);
  await writeJsonAtomic(HISTORY_PATH, history);

  const summary = results
    .map((item) => {
      const code = item.httpStatus == null ? "—" : String(item.httpStatus);
      return `${item.id} ${item.status} HTTP ${code} ${item.latencyMs}ms`;
    })
    .join(" | ");

  console.log(`overall=${overall} checks=${nextChecks.length} ${summary}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
