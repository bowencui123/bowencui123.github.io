import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { hero } from "../siteConfig";
import "../css/GitHubActivity.css";

// Live GitHub contribution calendar (ported from the previous site). Data comes from
// a public CORS-enabled API on every visit, so the graph is always current.
const API = "https://github-contributions-api.jogruber.de/v4/";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const githubUser = (hero.socialLinks.find((link) => link.icon === "github")?.url || "").match(/github\.com\/([^/?#]+)/)?.[1];

const sum = (days) => days.reduce((total, day) => total + (day.count || 0), 0);
const formatDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

async function grab(query) {
  const response = await fetch(`${API}${encodeURIComponent(githubUser)}${query}`);
  if (!response.ok) throw new Error(`GitHub contributions: ${response.status}`);
  return response.json();
}

async function loadDays() {
  const days = (await grab("?y=last"))?.contributions || [];
  if (sum(days) > 0) return days;
  // The rolling-year route can serve a stale cached 0 right after a profile
  // visibility change; rebuild the trailing year from the two calendar years.
  const year = new Date().getFullYear();
  const [previous, current] = await Promise.all([grab(`?y=${year - 1}`).catch(() => ({})), grab(`?y=${year}`).catch(() => ({}))]);
  const from = new Date(Date.now() - 370 * 864e5).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  return [...(previous.contributions || []), ...(current.contributions || [])].filter((day) => day && day.date >= from && day.date <= to);
}

function toWeeks(days) {
  const weeks = [];
  let week = new Array(7).fill(null);
  for (const day of days) {
    const weekday = new Date(`${day.date}T00:00:00`).getDay();
    week[weekday] = { date: day.date, count: day.count || 0, level: Math.max(0, Math.min(4, day.level || 0)) };
    if (weekday === 6) { weeks.push(week); week = new Array(7).fill(null); }
  }
  if (week.some(Boolean)) weeks.push(week);
  let lastMonth = -1, lastColumn = -99;
  const months = weeks.map((cells, index) => {
    const first = cells.find(Boolean);
    const month = first ? new Date(`${first.date}T00:00:00`).getMonth() : -1;
    if (month === -1 || month === lastMonth || index - lastColumn < 3) return "";
    lastMonth = month; lastColumn = index;
    return MONTHS[month];
  });
  return { weeks, months };
}

export default function GitHubActivity() {
  const [state, setState] = useState({ status: "loading" });
  const [tip, setTip] = useState(null);
  const scroller = useRef(null);
  const frame = useRef(null);

  useEffect(() => {
    if (!githubUser) return undefined;
    let active = true;
    loadDays()
      .then((days) => { if (active) setState(days.length ? { status: "ready", total: sum(days), ...toWeeks(days) } : { status: "error" }); })
      .catch(() => { if (active) setState({ status: "error" }); });
    return () => { active = false; };
  }, []);

  // Start at the most recent weeks; older months are a scroll away.
  useLayoutEffect(() => {
    if (state.status === "ready" && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [state.status]);

  if (!githubUser) return null;
  const profile = `https://github.com/${githubUser}`;

  const onOver = (event) => {
    const cell = event.target.closest?.("[data-date]");
    const box = frame.current?.getBoundingClientRect();
    if (!cell || !box) { setTip(null); return; }
    const rect = cell.getBoundingClientRect();
    const x = rect.left - box.left + rect.width / 2;
    // keep the readout inside the box near either edge
    const align = x < 110 ? "start" : x > box.width - 110 ? "end" : "center";
    setTip({ count: Number(cell.dataset.count), date: cell.dataset.date, x, y: rect.top - box.top, align });
  };

  return (
    <section className="github-activity" id="github" aria-labelledby="github-heading">
      <div className="github-heading-row">
        <h2 className="card-title" id="github-heading">GitHub Activity</h2>
        {state.status === "ready" && <span className="github-total">{state.total.toLocaleString("en-US")} contributions in the last year</span>}
      </div>
      <div className="github-box" ref={frame}>
        {state.status === "loading" && <div className="github-message">Loading contribution graph…</div>}
        {state.status === "error" && <div className="github-message">Live data unavailable right now. <a href={profile} target="_blank" rel="noreferrer">View @{githubUser} on GitHub →</a></div>}
        {state.status === "ready" && <>
          <div className="github-scroll" ref={scroller} onPointerOver={onOver} onPointerLeave={() => setTip(null)} onScroll={() => setTip(null)}>
            <div className="github-grid" role="img" aria-label={`${state.total} GitHub contributions in the last year`}>
              <div className="github-months" aria-hidden="true">{state.months.map((month, index) => <span key={index}>{month && <i>{month}</i>}</span>)}</div>
              <div className="github-weeks">
                {state.weeks.map((week, index) => <div className="github-week" key={index}>
                  {week.map((day, weekday) => day
                    ? <span key={weekday} className={`github-cell lv${day.level}`} data-date={day.date} data-count={day.count} />
                    : <span key={weekday} className="github-cell is-empty" />)}
                </div>)}
              </div>
            </div>
          </div>
          {tip && <div className={`chart-tooltip align-${tip.align}`} style={{ left: tip.x, top: tip.y }} role="presentation">
            <strong>{tip.count}</strong> contribution{tip.count === 1 ? "" : "s"} · {formatDay(tip.date)}
          </div>}
          <div className="github-foot">
            <a href={profile} target="_blank" rel="noreferrer">@{githubUser} on GitHub →</a>
            <div className="github-legend" aria-hidden="true">
              <span>Less</span>{[0, 1, 2, 3, 4].map((level) => <span key={level} className={`github-cell lv${level}`} />)}<span>More</span>
            </div>
          </div>
        </>}
      </div>
    </section>
  );
}
