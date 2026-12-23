/**
 * /apply/alliance before signing in: the smaller sibling of ApplySignedOut.
 * The list of what the form needs is missingForSubmit's own, so the page can
 * never ask for something the form doesn't, or leave something out.
 */
import { Link } from "wouter";
import { ArrowRight, Handshake } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { ApplyWelcome, WelcomeSection, WELCOME_CTA, WELCOME_LINK } from "@/components/apply/ApplyWelcome";
import { missingForSubmit } from "@shared/allianceApplication";

const NEEDED = missingForSubmit({}).map((s) => s.charAt(0).toUpperCase() + s.slice(1));

export function AllianceSignedOut({ signInHref }: { signInHref: string }) {
  const circleOnBreak = trpc.interopSessions.schedule.useQuery().data?.paused === true;

  return (
    <ApplyWelcome
      pill={
        <p className="inline-flex items-center gap-2 rounded-full border border-[#7dd87d]/45 bg-[#0d2818]/80 px-3.5 py-1.5 text-sm font-medium text-white">
          <Handshake className="h-4 w-4 shrink-0 text-[#7dd87d]" aria-hidden="true" />
          For organizations
        </p>
      }
      title="Become an Alliance Partner"
      lead="Alliance Partners support land projects with services, tools, knowledge or relationships."
      action={
        <a href={signInHref} className={WELCOME_CTA}>
          Sign in to apply
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </a>
      }
      note={<p>Your answers save as you type, so you can come back and finish later.</p>}
    >
      <WelcomeSection id="alliance-asks" title="What the application asks">
        <ul className="list-disc space-y-1.5 pl-5 marker:text-[#7dd87d]">
          {NEEDED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-3">Your website, your tools and what you'd like to build with the Alliance are optional.</p>
      </WelcomeSection>

      <WelcomeSection id="alliance-after" title="What happens after you apply">
        <p>
          We read each application as it comes in and email you when yours is reviewed. Approved partners join the
          Interoperability Circle, the working group for the people building what sits under the land projects.
        </p>
        {circleOnBreak && (
          <p className="mt-3">The Circle is on a break right now. Everyone signed up will hear first when it's back.</p>
        )}
        <Link href="/ally" className={WELCOME_LINK}>
          About the Alliance
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </WelcomeSection>
    </ApplyWelcome>
  );
}
