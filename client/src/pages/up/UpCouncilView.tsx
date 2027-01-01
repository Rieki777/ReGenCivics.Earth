import type { ReactNode } from "react";
import { Link } from "wouter";
import { afterThe, getUpLeague, UP_COUNCIL_ROLES, type UpQuest } from "@shared/upGame";
import { councilCountLine, UP_COUNCIL_KIND_LABEL, type UpCouncilKind } from "@shared/upCouncil";
import { UP_COUNCIL_WAYS } from "@shared/upPageWords";
import { ElementLabel } from "./upMarks";
import { CouncilCircle } from "./UpCouncilArt";
import { Word } from "./UpWords";

export type CouncilMember = {
  id: number;
  name: string;
  kind: UpCouncilKind;
  councilRole: string | null;
  line: string | null;
  organisation: string | null;
  isFounding: boolean;
};

const roleName = (key: string | null) => UP_COUNCIL_ROLES.find((r) => r.key === key)?.name ?? null;

function MemberCard({ member }: { member: CouncilMember }) {
  const role = roleName(member.councilRole);
  const what = member.kind === "member" ? (role ?? "Council Member") : UP_COUNCIL_KIND_LABEL[member.kind];
  return (
    <li className={`up-card up-member${member.kind === "member" ? "" : " up-member-lead"}`}>
      <p className="up-member-what">{what}{member.kind !== "member" && role ? `, ${role}` : ""}</p>
      <h3 className="up-h3">{member.organisation && member.kind === "partner" ? member.organisation : member.name}</h3>
      {member.organisation && (
        <p className="up-small up-muted up-member-org">{member.kind === "partner" ? `with ${member.name}` : member.organisation}</p>
      )}
      {member.line && <p className="up-p up-member-line">{member.line}</p>}
    </li>
  );
}

/**
 * The top of one Council's page: what a Council is, who is on it, and how
 * someone joins. The server renders it before any JavaScript has loaded, as
 * the page's first paint (server/_core/up-first-paint.tsx), and UpCouncil.tsx
 * renders it again with the people. So it may not import anything that needs a
 * browser: no tRPC, no auth, no upUi. `members` is null until they have loaded,
 * which is all the server ever draws, and nothing under them shows until then,
 * so nothing moves when they arrive. `failed` stands where the count goes when
 * they didn't load, which is not the same as having none. `children` is the
 * rest of the page.
 */
export function UpCouncilView({ quest, members, failed, children }: { quest: UpQuest; members: readonly CouncilMember[] | null; failed?: ReactNode; children?: ReactNode }) {
  const league = getUpLeague(quest.league)!;
  const here = members ?? [];
  return (
    <>
      <section className="up-hero">
        <div className="up-wrap up-split">
          <div>
            <p className="up-eyebrow">
              <Link href={`/quests/${quest.slug}`} className="up-heading-link">
                <ElementLabel league={league.key}>{quest.name}</ElementLabel>
              </Link>
            </p>
            <h1 className="up-h1" id="up-c-title">The {afterThe(quest.name)} Council</h1>
            <p className="up-lead"><Word k="page.council.lead" /></p>
            {failed ?? <p className="up-council-count" aria-live="polite">{members ? councilCountLine(here.length) : "Opening the Council."}</p>}
          </div>
          <CouncilCircle names={here.map((m) => m.name)} />
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-c-members">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-c-members"><Word k="page.council.membersTitle" /></h2>
          {here.length > 0 ? (
            <ul className="up-member-list">
              {here.map((m) => <MemberCard key={m.id} member={m} />)}
            </ul>
          ) : (
            <p className="up-p up-muted">Each name appears here once that person has said yes.</p>
          )}
          {!members && !failed && <div className="up-loading-rest" aria-hidden="true" />}
        </div>
      </section>

      {(members || failed) && (
        <section className="up-section" aria-labelledby="up-c-how">
          <div className="up-wrap">
            <h2 className="up-h2" id="up-c-how"><Word k="page.council.joinTitle" /></h2>
            <ul className="up-grid up-grid-4 up-plain-list">
              {UP_COUNCIL_WAYS.map((way) => (
                <li key={way.title} className="up-card">
                  <h3 className="up-h3"><Word k={way.title} /></h3>
                  <p className="up-p"><Word k={way.words} /></p>
                </li>
              ))}
            </ul>
            <p className="up-p up-council-open">
              <Word k="page.council.open" fill={{ "join this Quest's missions": <Link href={`/quests/${quest.slug}`}>join this Quest's missions</Link> }} />
            </p>
          </div>
        </section>
      )}

      {children}
    </>
  );
}
