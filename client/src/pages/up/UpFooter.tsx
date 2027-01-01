import { Link } from "wouter";
import { UP_LINKS } from "@shared/upGame";
import { upImg } from "./upUi";
import { Word } from "./UpWords";

export default function UpFooter() {
  return (
    <footer className="up-footer">
      <div className="up-wrap up-stack">
        <div className="up-row">
          <img className="up-footer-logo" src={upImg("united-planet-logo-reverse.png", 240)} alt="United Planet" width={113} height={72} />
          <nav className="up-footer-links" aria-label="United Planet elsewhere">
            <Link href="/quests">Quests</Link>
            <Link href="/games">2027 games</Link>
            <Link href="/how-it-works">How it works</Link>
            <Link href="/embassies">Embassies</Link>
            <a href={UP_LINKS.game}>up.game</a>
            <a href={UP_LINKS.nation}>unitedplan.et</a>
            <a href={`mailto:${UP_LINKS.email}`}>{UP_LINKS.email}</a>
          </nav>
        </div>
        <p className="up-small"><Word k="page.footer.note" /></p>
        <p className="up-small">
          <Word k="page.footer.gift" fill={{ "ReGen Civics": <a href="https://regencivics.earth">ReGen Civics</a> }} />
        </p>
      </div>
    </footer>
  );
}
