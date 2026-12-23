import { Link } from "wouter";

export default function UpNotFound() {
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">Not found</p>
        <h1 className="up-h1">This page isn't in the archive</h1>
        <p className="up-lead">The link may be old, or the page may have moved.</p>
        <div className="up-row">
          <Link href="/" className="up-btn">Go to the start</Link>
          <Link href="/quests" className="up-btn up-btn-ghost">See the Quests</Link>
        </div>
      </div>
    </section>
  );
}
