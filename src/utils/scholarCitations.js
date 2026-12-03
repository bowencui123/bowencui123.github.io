// Per-paper "Cited by" counts for the publication cards: live Scholar data when it
// loads (see scholarProfile.js), otherwise the snapshot in config/citations.json.
import snapshot from "../../config/citations.json";
import { fetchScholarProfile, normalizeTitle } from "./scholarProfile";

export async function fetchScholarCitations() {
  const profile = await fetchScholarProfile();
  return profile?.papers || {};
}

export function resolveCitationCount(paper, citationMap = {}) {
  const target = normalizeTitle(paper.title);
  if (Number.isFinite(citationMap[target])) return citationMap[target];
  const similarTitle = Object.keys(citationMap).find(
    (candidate) => candidate.length >= 12 && (candidate.includes(target) || target.includes(candidate)),
  );
  if (similarTitle) return citationMap[similarTitle];
  return Number.isFinite(snapshot.papers?.[paper.id]) ? snapshot.papers[paper.id] : null;
}
