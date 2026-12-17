import { UP_EMBASSIES, UP_LINKS } from "@shared/upGame";

export default function UpEmbassies() {
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">Planetary Embassies</p>
        <h1 className="up-h1">Places that join as members</h1>
        <p className="up-lead">
          A Planetary Embassy is a place of transformation, in a city or in nature, that represents the interests of all life, including other
          species and future generations. The place itself joins United Planet. After hosting an UP Game, an Embassy can steward a Quest locally,
          form a Council and host more games.
        </p>
        <div className="up-grid up-grid-3">
          {UP_EMBASSIES.map((e) => (
            <article key={e.slug} className="up-card up-card-accent">
              <h2 className="up-h3">{e.name}</h2>
              <p className="up-muted up-small" style={{ margin: "0 0 8px" }}>{e.place}</p>
              <p className="up-p">{e.line}</p>
              <p className="up-small" style={{ margin: 0 }}>{e.status}</p>
            </article>
          ))}
        </div>
        <div className="up-callout" style={{ marginTop: 24 }}>
          <p className="up-p" style={{ margin: 0 }}>Hold a place that could host games? United Planet would like to hear from you.</p>
          <a className="up-btn up-btn-ghost" href={`mailto:${UP_LINKS.email}?subject=${encodeURIComponent("A Planetary Embassy")}`}>
            Write to United Planet
          </a>
        </div>
      </div>
    </section>
  );
}
