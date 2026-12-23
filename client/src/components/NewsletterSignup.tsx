/**
 * Newsletter Signup Component
 * Compact CTA button that links to /connect for newsletter signup
 * Heading and description are provided by the parent component
 *
 * Also exports NewsletterSignupInline for embeddable direct-subscribe widget (C12).
 */

import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, ArrowRight, CheckCircle, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { isNewsletterSubscribed, markNewsletterSubscribed } from "@/utils/newsletter";
import { analytics } from "@/lib/analytics";
import { waitOr } from "@/lib/requestErrors";

export default function NewsletterSignup() {
  return (
    <div className="text-center">
      {/* CTA Button - Links to /connect */}
      <Link href="/connect">
        <Button
          className="rounded-xl bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] font-bold px-8 py-6 h-auto text-lg transition-all hover:scale-105"
          style={{ fontFamily: 'var(--font-accent)' }}
        >
          <Mail className="w-5 h-5 mr-2" />
          Subscribe
          <ArrowRight className="w-5 h-5 ml-2" />
        </Button>
      </Link>

      {/* Privacy note */}
      <p className="text-white/70 text-sm mt-6">
        We respect your inbox. Unsubscribe anytime. No spam, just regeneration.
      </p>
    </div>
  );
}

/**
 * NewsletterSignupInline
 * Embeddable inline email subscribe widget that calls the tRPC newsletter.subscribe endpoint.
 */
export function NewsletterSignupInline({ className = "" }: { className?: string }) {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(() => isNewsletterSubscribed());

  const subscribeMutation = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => {
      markNewsletterSubscribed();
      analytics.newsletterSignup();
      setSubscribed(true);
    },
    onError: () => {}, // said under the form, so main.tsx shows no toast as well
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    subscribeMutation.mutate({ email: trimmed, source: "footer" });
  }

  if (subscribed) {
    return (
      <div className={`flex items-center gap-2 text-[#7dd87d] text-sm ${className}`} style={{ fontFamily: "var(--font-body)" }}>
        <CheckCircle className="w-4 h-4 flex-shrink-0" />
        <span>You are subscribed to the ReGen Civics digest.</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={`relative flex flex-wrap items-center gap-2 min-w-0 ${className}`}>
      <div className="relative min-w-0 w-full">
        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/60" />
        <Input
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="your@email.com"
          aria-label="Email address for the ReGen Civics newsletter"
          required
          className="pl-9 bg-white/10 border-white/45 text-white placeholder:text-white/70 focus:border-[#7dd87d]/50 text-sm w-full min-w-0"
          style={{ fontFamily: "var(--font-body)" }}
        />
      </div>
      <Button
        type="submit"
        disabled={subscribeMutation.isPending || !email.trim()}
        size="sm"
        className="bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] font-bold rounded-full px-4 flex-shrink-0"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {subscribeMutation.isPending ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          "Subscribe"
        )}
      </Button>
      {subscribeMutation.isError && (
        <p role="alert" className="w-full text-red-200 text-xs">{waitOr(subscribeMutation.error, "Something went wrong. Try again.")}</p>
      )}
    </form>
  );
}
