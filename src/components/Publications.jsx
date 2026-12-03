import React, { lazy, Suspense, useEffect, useState } from "react";
import { SiHuggingface } from "react-icons/si";
import { AiOutlineCheck, AiOutlineCopy, AiOutlineFileText, AiOutlineFundProjectionScreen, AiOutlineGithub } from "react-icons/ai";
import "../css/Publications.css";
import { publications } from "../siteConfig";
import { fetchScholarCitations, resolveCitationCount } from "../utils/scholarCitations";
import CitationChart from "./CitationChart";

const loadPublicationPreview = () => import("./PublicationPreview");
const PublicationPreview = lazy(loadPublicationPreview);
const loadPdfPreview = () => import("./PdfPreview");
const PdfPreview = lazy(loadPdfPreview);

function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const input = document.createElement("textarea");
  input.value = text;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
  return Promise.resolve();
}

export default function Publications() {
  const [copiedPaper, setCopiedPaper] = useState("");
  const [bursts, setBursts] = useState([]);
  const [citationMap, setCitationMap] = useState({});
  const [abstractPaper, setAbstractPaper] = useState(null);
  const [posterPaper, setPosterPaper] = useState(null);

  useEffect(() => {
    let active = true;
    fetchScholarCitations().then((citations) => {
      if (active) setCitationMap(citations);
    });
    return () => { active = false; };
  }, []);

  const copyCitation = (paper, event, celebrate = true) => {
    copyText(paper.citation).then(() => {
      const burstId = `${paper.id}-${Date.now()}`;
      setCopiedPaper(paper.id);
      if (celebrate) setBursts((current) => [...current, { id: burstId, x: event.clientX, y: event.clientY }]);
      window.setTimeout(() => setCopiedPaper((current) => current === paper.id ? "" : current), 1400);
      window.setTimeout(() => setBursts((current) => current.filter((burst) => burst.id !== burstId)), 900);
    }).catch(() => {});
  };

  return (
    <section id="publications">
      <div className="publication-fireworks" aria-hidden="true">
        {bursts.map((burst) => (
          <span className="publication-firework" style={{ left: burst.x, top: burst.y }} key={burst.id}>
            {Array.from({ length: 10 }).map((_, index) => <i style={{ "--particle-angle": `${index * 36}deg` }} key={index} />)}
          </span>
        ))}
      </div>
      <div className="card-title">Publications</div>
      <CitationChart />
      <div className="publications-list">
        {publications.map((paper) => {
          const citationCount = resolveCitationCount(paper, citationMap);
          return (
          <article className="publication-card" id={paper.id} key={paper.id}>
            <img className="publication-image" src={paper.image} alt="" loading="lazy" decoding="async" />
            <div className="publication-content">
              <div className="publication-venue">
                <span className={`venue-tag ${paper.venueType}`}>{paper.venue}</span>
                {paper.ccf && <span className="venue-tag ccf">{paper.ccf}</span>}
              </div>
              <h3 className="publication-title">
                {paper.abstract ? (
                  <button className="publication-abstract-trigger" type="button" aria-haspopup="dialog" aria-label={`Preview paper: ${paper.title}`}
                    onPointerEnter={() => { void loadPublicationPreview(); }}
                    onFocus={() => { void loadPublicationPreview(); }}
                    onClick={() => setAbstractPaper(paper)}>
                    {paper.title}
                  </button>
                ) : paper.title}
              </h3>
              <div className="publication-author-row">
                <div className="publication-authors">{paper.authors.map((author, index) => author.strong ? <strong key={index}>{author.text}</strong> : <React.Fragment key={index}>{author.text}</React.Fragment>)}</div>
                <div className="publication-author-tags">
                  {Number.isFinite(citationCount) && citationCount > 0 && <span className="publication-author-tag is-citation">Cited by {citationCount}</span>}
                  {paper.authorTag && <span className={`publication-author-tag is-${paper.authorTag.type}`}>{paper.authorTag.type === "rank" && <span className="challenge-trophy" aria-hidden="true">🏆</span>}{paper.authorTag.label}</span>}
                </div>
              </div>
              <div className="publication-tags">{paper.tags.map((tag) => <span className="tag-item-show" key={tag}>{tag}</span>)}</div>
              <div className="publication-links">
                {paper.link && <a href={paper.link} target="_blank" rel="noreferrer"><AiOutlineFileText aria-hidden="true" />Paper</a>}
                {paper.code && <a href={paper.code} target="_blank" rel="noreferrer"><AiOutlineGithub aria-hidden="true" />Code</a>}
                {paper.huggingface && <a href={paper.huggingface} target="_blank" rel="noreferrer"><SiHuggingface aria-hidden="true" />Hugging Face</a>}
                <button className={`publication-cite${copiedPaper === paper.id ? " is-copied" : ""}`} type="button" onClick={(event) => copyCitation(paper, event)}>
                  {copiedPaper === paper.id ? <AiOutlineCheck aria-hidden="true" /> : <AiOutlineCopy aria-hidden="true" />}
                  {copiedPaper === paper.id ? "Copied" : "Cite"}
                </button>
                <span className="publication-citation-preview">{paper.citation}</span>
                {paper.poster && <a href={paper.poster} target="_blank" rel="noreferrer" aria-haspopup="dialog"
                  onPointerEnter={() => { void loadPdfPreview(); }} onFocus={() => { void loadPdfPreview(); }}
                  onClick={(event) => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); setPosterPaper(paper); } }}>
                  <AiOutlineFundProjectionScreen aria-hidden="true" />Poster</a>}
              </div>
            </div>
          </article>
          );
        })}
      </div>
      {posterPaper && <Suspense fallback={null}><PdfPreview kind="poster" url={posterPaper.poster} name={posterPaper.title} onClose={() => setPosterPaper(null)} /></Suspense>}
      {abstractPaper && <Suspense fallback={null}><PublicationPreview paper={abstractPaper} papers={publications} onChange={setAbstractPaper} onClose={() => setAbstractPaper(null)} onCopy={copyCitation} copied={copiedPaper} /></Suspense>}
    </section>
  );
}
