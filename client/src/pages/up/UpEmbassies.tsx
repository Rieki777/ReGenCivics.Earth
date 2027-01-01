import { UP_EMBASSIES, UP_LINKS } from "@shared/upGame";
import { embassyInWords, embassyKey } from "@shared/upWords";
import { Marked, useUpWords, Word } from "./UpWords";

export default function UpEmbassies() {
  const words = useUpWords();
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow"><Word k="page.embassies.eyebrow" /></p>
        <h1 className="up-h1"><Word k="page.embassies.title" /></h1>
        <p className="up-lead"><Word k="page.embassies.lead" /></p>
        <div className="up-grid up-grid-3">
          {UP_EMBASSIES.map((e) => embassyInWords(e, words)).map((e) => (
            <article key={e.slug} className="up-card up-card-accent">
              <h2 className="up-h3">{e.name}</h2>
              <p className="up-muted up-small" style={{ margin: "0 0 8px" }}>{e.place}</p>
              <p className="up-p"><Marked k={embassyKey(e.slug, "line")}>{e.line}</Marked></p>
              <p className="up-small" style={{ margin: 0 }}><Marked k={embassyKey(e.slug, "status")}>{e.status}</Marked></p>
            </article>
          ))}
        </div>
        <div className="up-callout" style={{ marginTop: 24 }}>
          <p className="up-p" style={{ margin: 0 }}><Word k="page.embassies.ask" /></p>
          <a className="up-btn up-btn-ghost" href={`mailto:${UP_LINKS.email}?subject=${encodeURIComponent("A Planetary Embassy")}`}>
            <Word k="page.embassies.button" />
          </a>
        </div>
      </div>
    </section>
  );
}
