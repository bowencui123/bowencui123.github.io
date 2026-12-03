// Live Semantic Scholar author data from the official Graph API (CORS-enabled):
// citations, h-index, paper count and citations per year (from each citing paper's
// year). Cached for 12 hours; callers fall back to the snapshot in
// config/citations.json when this returns null (e.g. the shared rate limit).
import { semanticScholarAuthorId } from "../siteConfig";

const API = "https://api.semanticscholar.org/graph/v1/author/";
const CACHE_KEY = `site:semantic-scholar:v1:${semanticScholarAuthorId || "disabled"}`;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function citationsPerYear(papers = []) {
  const counts = {};
  for (const paper of papers) {
    for (const citation of paper.citations || []) {
      if (Number.isInteger(citation?.year)) counts[citation.year] = (counts[citation.year] || 0) + 1;
    }
  }
  const years = Object.keys(counts).map(Number);
  if (!years.length) return [];
  const result = [];
  for (let year = Math.min(...years); year <= Math.max(...years); year++) result.push({ year, count: counts[year] || 0 });
  return result;
}

async function getJson(url) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Semantic Scholar: ${response.status}`);
    return await response.json();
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

async function loadProfile() {
  if (!semanticScholarAuthorId) return null;
  const cached = readCache();
  if (cached) return cached;
  try {
    const author = await getJson(`${API}${semanticScholarAuthorId}?fields=citationCount,hIndex,paperCount`);
    const papers = await getJson(`${API}${semanticScholarAuthorId}/papers?fields=citations.year&limit=100`);
    const profile = {
      citations: author.citationCount, hIndex: author.hIndex, paperCount: author.paperCount,
      years: citationsPerYear(papers.data), fetchedAt: new Date().toISOString(),
    };
    try { window.localStorage.setItem(CACHE_KEY, JSON.stringify({ profile, savedAt: Date.now() })); } catch { /* optional */ }
    return profile;
  } catch {
    return readCache(true);
  }
}

let pending = null;
export function fetchSemanticScholar() {
  if (!pending) pending = loadProfile().catch(() => null);
  return pending;
}
