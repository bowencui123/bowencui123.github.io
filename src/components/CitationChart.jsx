import { useEffect, useRef, useState } from "react";
import snapshot from "../../config/citations.json";
import { scholarProfileUrl, semanticScholarUrl } from "../siteConfig";
import { fetchScholarProfile } from "../utils/scholarProfile";
import { fetchSemanticScholar } from "../utils/semanticScholar";
import "../css/CitationChart.css";

// Citation summary for the Publications section: totals and a citations-per-year
// column chart, switchable between Google Scholar and Semantic Scholar. Each source
// starts from its snapshot in config/citations.json and switches to live data once it
// loads; Semantic Scholar is only requested when its tab is opened.
const BAR_MAX = 64; // px for the largest year; the value label sits above it

const formatDate = (iso) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

const SOURCES = {
  google: {
    label: "Google Scholar",
    url: scholarProfileUrl,
    initial: () => ({ ...snapshot, stats: [["Citations", snapshot.citations], ["h-index", snapshot.hIndex], ["i10-index", snapshot.i10Index]] }),
    load: () => fetchScholarProfile().then((p) => (p && Number.isFinite(p.citations) && p.years?.length
      ? { years: p.years, asOf: p.fetchedAt, stats: [["Citations", p.citations], ["h-index", p.hIndex], ["i10-index", p.i10Index]] } : null)),
  },
  semantic: {
    label: "Semantic Scholar",
    url: semanticScholarUrl,
    initial: () => {
      const s = snapshot.semanticScholar;
      return s && { ...s, stats: [["Citations", s.citations], ["h-index", s.hIndex], ["Papers", s.paperCount]] };
    },
    load: () => fetchSemanticScholar().then((p) => (p && Number.isFinite(p.citations)
      ? { years: p.years, asOf: p.fetchedAt, stats: [["Citations", p.citations], ["h-index", p.hIndex], ["Papers", p.paperCount]] } : null)),
  },
};

export default function CitationChart() {
  const available = Object.keys(SOURCES).filter((key) => SOURCES[key].url && SOURCES[key].initial());
  const [source, setSource] = useState(available[0]);
  const [data, setData] = useState(() => Object.fromEntries(available.map((key) => [key, SOURCES[key].initial()])));
  const [tip, setTip] = useState(null);
  const plot = useRef(null);

  // Each loader shares one request per page and caches it, so re-opening a tab is free.
  useEffect(() => {
    if (!source) return undefined;
    let active = true;
    SOURCES[source].load().then((live) => { if (active && live) setData((current) => ({ ...current, [source]: live })); }).catch(() => {});
    return () => { active = false; };
  }, [source]);

  if (!snapshot.enabled || !source) return null;
  const view = data[source];
  const max = Math.max(1, ...view.years.map((entry) => entry.count));

  // The readout sits above the column's value label so it never covers it.
  const showTip = (entry, column) => {
    const box = plot.current?.getBoundingClientRect();
    const label = column.querySelector(".citation-value")?.getBoundingClientRect();
    if (box && label) setTip({ entry, x: label.left - box.left + label.width / 2, y: label.top - box.top });
  };

  return (
    <div className="citation-panel">
      {available.length > 1 && <div className="citation-sources" role="tablist" aria-label="Citation source">
        {available.map((key) => <button key={key} type="button" role="tab" aria-selected={key === source}
          className={key === source ? "is-active" : ""} onClick={() => { setTip(null); setSource(key); }}>{SOURCES[key].label}</button>)}
      </div>}
      <dl className="citation-stats">
        {view.stats.map(([label, value]) => (
          <div className="citation-stat" key={label}><dt>{label}</dt><dd>{Number.isFinite(value) ? value.toLocaleString("en-US") : "–"}</dd></div>
        ))}
      </dl>
      <figure className="citation-chart">
        <figcaption className="citation-chart-title">Citations per year</figcaption>
        <div className="citation-plot" ref={plot} onPointerLeave={() => setTip(null)}>
          {view.years.map((entry) => (
            <div className="citation-col" key={entry.year} tabIndex={0} aria-label={`${entry.year}: ${entry.count} citation${entry.count === 1 ? "" : "s"}`}
              onPointerEnter={(event) => showTip(entry, event.currentTarget)}
              onFocus={(event) => showTip(entry, event.currentTarget)} onBlur={() => setTip(null)}>
              <div className="citation-track">
                <span className="citation-value">{entry.count}</span>
                <span className="citation-bar" style={{ height: `${Math.max(2, Math.round((entry.count / max) * BAR_MAX))}px` }} />
              </div>
              <span className="citation-year">{entry.year}</span>
            </div>
          ))}
          {tip && <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }} role="presentation">
            <strong>{tip.entry.count}</strong> citation{tip.entry.count === 1 ? "" : "s"} in {tip.entry.year}
          </div>}
        </div>
        <table className="visually-hidden">
          <caption>{SOURCES[source].label} citations per year</caption>
          <thead><tr><th scope="col">Year</th><th scope="col">Citations</th></tr></thead>
          <tbody>{view.years.map((entry) => <tr key={entry.year}><td>{entry.year}</td><td>{entry.count}</td></tr>)}</tbody>
        </table>
      </figure>
      <p className="citation-source">
        {SOURCES[source].label} · updated {formatDate(view.asOf)} · <a href={SOURCES[source].url} target="_blank" rel="noreferrer">profile →</a>
      </p>
    </div>
  );
}
