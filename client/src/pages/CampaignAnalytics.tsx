/**
 * Campaign Analytics: visits, devices, traffic sources and conversion for a
 * campaign's stewards. The numbers live in CampaignAnalyticsPanel; the
 * server (campaigns.getAnalytics) decides who may see them.
 *
 * Its cards are white with dark green text, like the panel's, and a
 * signed-out steward gets a way to sign in and come back here (bundle 1,
 * section 16.3).
 */

import { useAuth } from "@/_core/hooks/useAuth";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { useParams, Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft } from "lucide-react";
import { TaoSpinner } from "@/components/TaoSpinner";
import { SEO } from "@/components/SEO";
import { BackButton } from "@/components/BackButton";
import { CampaignAnalyticsPanel } from "@/components/CampaignAnalyticsPanel";
import { decodeBasicEntities } from "@shared/htmlText";
import { projectPathForCampaignFocus } from "@shared/projectKey";

export default function CampaignAnalytics() {
  const { id } = useParams<{ id: string }>();
  const campaignId = parseInt(id || "0");
  const { user, loading: authLoading } = useAuth();
  const [location] = useLocation();

  const campaignQuery = honest(trpc.campaigns.getById.useQuery(
    { id: campaignId },
    { enabled: campaignId > 0 }
  ));
  const { data: campaign, isLoading: campaignLoading } = campaignQuery;

  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-[#f8f5f0] flex items-center justify-center p-4">
        <BackButton />
        <Card className="max-w-md w-full bg-white text-[#1a472a] light-form-island">
          <CardHeader>
            <CardTitle className="text-[#1a472a]">Sign in first</CardTitle>
            <CardDescription>
              Sign in to see this campaign's numbers. Only its stewards can see them.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button asChild className="w-full min-h-11 bg-[#4a7c59] hover:bg-[#1a472a] text-white">
              <a href={`/sign-in?returnTo=${encodeURIComponent(location)}`}>Sign in</a>
            </Button>
            <Link href="/campaigns">
              <Button variant="outline" className="w-full min-h-11 border-[#4a7c59] text-[#1a472a]">
                Back to campaigns
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (authLoading || campaignLoading) {
    return <TaoSpinner fullPage size={72} />;
  }

  if (campaignQuery.unanswered) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8f5f0]">
        <DidNotLoad query={campaignQuery}>This campaign didn't load.</DidNotLoad>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="min-h-screen bg-[#f8f5f0] flex items-center justify-center p-4">
        <Card className="max-w-md w-full bg-white text-[#1a472a] light-form-island">
          <CardHeader>
            <CardTitle className="text-[#1a472a]">We couldn't find that campaign.</CardTitle>
          </CardHeader>
          <CardContent>
            <Link href="/campaigns">
              <Button className="w-full bg-[#4a7c59] text-white hover:bg-[#1a472a]">
                Browse campaigns
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const title = decodeBasicEntities(campaign.title);

  return (
    <div className="min-h-screen bg-[#f8f5f0]">
      <SEO
        title={`Analytics: ${title}`}
        description={`Visits and conversions for ${title}`}
        noIndex
      />

      {/* Header */}
      <div className="bg-[#1a472a] text-white py-6">
        <div className="container">
          <Link href={`${projectPathForCampaignFocus(campaign)}#steward-tools`}>
            <Button variant="ghost" className="text-white hover:bg-white/10 mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to the project page
            </Button>
          </Link>
          <h1 className="text-2xl md:text-3xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
            Campaign analytics
          </h1>
          <p className="text-white/80 mt-1 break-words">{title}</p>
        </div>
      </div>

      <div className="container py-8">
        <CampaignAnalyticsPanel campaignId={campaignId} />
      </div>
    </div>
  );
}
