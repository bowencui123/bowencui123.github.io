import { useEffect, useRef, useState } from "react";
import snapshot from "../../config/citations.json";
import { scholarProfileUrl } from "../siteConfig";
import { fetchScholarProfile } from "../utils/scholarProfile";
import "../css/CitationChart.css";

// Google Scholar summary for the Publications section: citation totals and a
// citations-per-year column chart. Starts from the snapshot in
// config/citations.json and switches to live profile data once it loads.
const BAR_MAX = 64; // px for the largest year; the value label sits above it

const formatDate = (iso) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

function fromSnapshot() {
  return { citations: snapshot.citations, hIndex: snapshot.hIndex, i10Index: snapshot.i10Index, years: snapshot.years, asOf: snapshot.asOf };
}

export default function CitationChart() {
  const [data, setData] = useState(fromSnapshot);
  const [tip, setTip] = useState(null);
  const plot = useRef(null);

  useEffect(() => {
    let active = true;
    fetchScholarProfile().then((profile) => {
      if (!active || !profile || !Number.isFinite(profile.citations) || !profile.years?.length) return;
      setData({ citations: profile.citations, hIndex: profile.hIndex, i10Index: profile.i10Index, years: profile.years, asOf: profile.fetchedAt });
    });
    return () => { active = false; };
  }, []);

  if (!snapshot.enabled) return null;
  const max = Math.max(1, ...data.years.map((entry) => entry.count));
  // The readout sits above the column's value label so it never covers it.
  const showTip = (entry, column) => {
    const box = plot.current?.getBoundingClientRect();
    const label = column.querySelector(".citation-value")?.getBoundingClientRect();
    if (box && label) setTip({ entry, x: label.left - box.left + label.width / 2, y: label.top - box.top });
  };

  return (
    <div className="citation-panel">
      <dl className="citation-stats">
        {[["Citations", data.citations], ["h-index", data.hIndex], ["i10-index", data.i10Index]].map(([label, value]) => (
          <div className="citation-stat" key={label}><dt>{label}</dt><dd>{Number.isFinite(value) ? value.toLocaleString("en-US") : "–"}</dd></div>
        ))}
      </dl>
      <figure className="citation-chart">
        <figcaption className="citation-chart-title">Citations per year</figcaption>
        <div className="citation-plot" ref={plot} onPointerLeave={() => setTip(null)}>
          {data.years.map((entry) => (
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
          <caption>Google Scholar citations per year</caption>
          <thead><tr><th scope="col">Year</th><th scope="col">Citations</th></tr></thead>
          <tbody>{data.years.map((entry) => <tr key={entry.year}><td>{entry.year}</td><td>{entry.count}</td></tr>)}</tbody>
        </table>
      </figure>
      <p className="citation-source">
        Google Scholar · updated {formatDate(data.asOf)}
        {scholarProfileUrl && <> · <a href={scholarProfileUrl} target="_blank" rel="noreferrer">profile →</a></>}
      </p>
    </div>
  );
}
