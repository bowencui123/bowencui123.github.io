import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { site } from "../siteConfig";

// Visitor count from GoatCounter (privacy-friendly: no cookies, no personal data).
// Loads GoatCounter's count.js once to record the visit, then shows the site-wide
// visitor total from its public counter endpoint. Requires "Allow adding visitor
// counts on your website" in the GoatCounter settings. Hidden until site.goatcounter
// is set, and whenever the count cannot be loaded. count.js ignores localhost.
const code = site.goatcounter;
const base = code ? `https://${code}.goatcounter.com` : "";

function recordVisit() {
  if (!base || document.querySelector("script[data-goatcounter]")) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://gc.zgo.at/count.js";
  script.dataset.goatcounter = `${base}/count`;
  document.head.appendChild(script);
}

export default function VisitCounter() {
  const [visitors, setVisitors] = useState(null);

  useEffect(() => {
    if (!base) return undefined;
    recordVisit();
    let active = true;
    // Give count.js a moment so this visit is usually included.
    const timer = window.setTimeout(() => {
      fetch(`${base}/counter/TOTAL.json`)
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          const count = Number.parseInt(String(data?.count ?? "").replace(/[^0-9]/g, ""), 10);
          if (active && Number.isFinite(count)) setVisitors(count);
        })
        .catch(() => {});
    }, 1200);
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  if (visitors === null) return null;
  return (
    <div className="visit-counter" title="Unique visitors, counted by GoatCounter">
      <Users aria-hidden="true" />
      <span><strong>{visitors.toLocaleString("en-US")}</strong> {visitors === 1 ? "visitor" : "visitors"}</span>
    </div>
  );
}
