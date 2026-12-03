// Live Google Scholar profile data: totals, h-index, i10-index, citations per year
// and per-paper counts. Scholar has no API and no CORS, so the profile page is read
// through public relays; the result is cached for 12 hours and shared by every caller.
// Callers fall back to the snapshot in config/citations.json when this returns null.
import { scholarProfileUrl } from "../siteConfig";

const CACHE_KEY = `site:scholar-profile:v2:${scholarProfileUrl || "disabled"}`;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function normalizeTitle(value = "") {
  return value.toLowerCase().replace(/<[^>]*>/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

const toInt = (text) => {
  const value = Number.parseInt(String(text || "").replace(/[^0-9]/g, ""), 10);
  return Number.isFinite(value) ? value : 0;
};
const rightOf = (element) => Number.parseFloat((element.getAttribute("style") || "").match(/right:\s*([\d.]+)px/)?.[1]);

// Full profile HTML: everything the chart and the publication tags need.
export function parseProfileHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const papers = {};
  doc.querySelectorAll("tr.gsc_a_tr").forEach((row) => {
    const title = normalizeTitle(row.querySelector(".gsc_a_at")?.textContent);
    if (title) papers[title] = Math.max(papers[title] || 0, toInt(row.querySelector(".gsc_a_ac")?.textContent));
  });
  const stats = [...doc.querySelectorAll("#gsc_rsb_st td.gsc_rsb_std")].map((cell) => toInt(cell.textContent));
  // Year labels and bars are positioned independently; years without citations have no bar.
  const labels = [...doc.querySelectorAll("#gsc_rsb_cit .gsc_g_t")].map((el) => ({ year: toInt(el.textContent), right: rightOf(el) }));
  const bars = [...doc.querySelectorAll("#gsc_rsb_cit .gsc_g_a")].map((el) => ({ count: toInt(el.querySelector(".gsc_g_al")?.textContent), right: rightOf(el) }));
  const years = labels.map(({ year }) => ({ year, count: 0 }));
  bars.forEach((bar, index) => {
    let target = index;
    if (Number.isFinite(bar.right) && labels.every((label) => Number.isFinite(label.right))) {
      target = labels.reduce((best, label, i) => (Math.abs(label.right - bar.right) < Math.abs(labels[best].right - bar.right) ? i : best), 0);
    }
    if (years[target]) years[target].count = bar.count;
  });
  if (stats.length < 5 && !Object.keys(papers).length) return null;
  return {
    citations: stats[0] ?? null, hIndex: stats[2] ?? null, i10Index: stats[4] ?? null,
    years: years.filter((entry) => entry.year).sort((a, b) => a.year - b.year),
    papers,
  };
}

// Markdown rendering of the profile (papers only): "| [Title](…) authors | [10](…) | 2025 |".
export function parseProfileMarkdown(text) {
  const papers = {};
  for (const line of text.split("\n")) {
    const row = line.match(/^\|\s*\[([^\]]+)\]\([^)]*\)[^|]*\|\s*(?:\[(\d+)\]\([^)]*\)|(\d*))\s*\|/);
    if (row && !/^title$/i.test(row[1])) {
      const title = normalizeTitle(row[1]);
      if (title) papers[title] = Math.max(papers[title] || 0, toInt(row[2] || row[3]));
    }
  }
  return Object.keys(papers).length ? { citations: null, hIndex: null, i10Index: null, years: [], papers } : null;
}

async function fetchText(url, headers) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store", headers });
    return response.ok ? await response.text() : "";
  } catch {
    return "";
  } finally {
    window.clearTimeout(timer);
  }
}

function readCache(allowExpired = false) {
  try {
    const cached = JSON.parse(window.localStorage.getItem(CACHE_KEY));
    return cached?.profile && (allowExpired || Date.now() - cached.savedAt < CACHE_TTL_MS) ? cached.profile : null;
  } catch {
    return null;
  }
}

function writeCache(profile) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ profile, savedAt: Date.now() }));
  } catch {
    // Optional data: never let storage errors reach the page.
  }
}

async function loadProfile() {
  if (!scholarProfileUrl) return null;
  const cached = readCache();
  if (cached) return cached;
  const url = /[?&]hl=/.test(scholarProfileUrl) ? scholarProfileUrl : `${scholarProfileUrl}&hl=en`;
  const attempts = [
    () => fetchText(`https://r.jina.ai/${url}`, { "X-Return-Format": "html" }).then((t) => (t.includes("gsc_") ? parseProfileHtml(t) : null)),
    () => fetchText(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`).then((t) => (t.includes("gsc_") ? parseProfileHtml(t) : null)),
    () => fetchText(`https://r.jina.ai/${url}`).then((t) => (t ? parseProfileMarkdown(t) : null)),
  ];
  for (const attempt of attempts) {
    const profile = await attempt().catch(() => null);
    if (profile) {
      const result = { ...profile, fetchedAt: new Date().toISOString() };
      writeCache(result);
      return result;
    }
  }
  return readCache(true);
}

let pending = null;
export function fetchScholarProfile() {
  if (!pending) pending = loadProfile().catch(() => null);
  return pending;
}
