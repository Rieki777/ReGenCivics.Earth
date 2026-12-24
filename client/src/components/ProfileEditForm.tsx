/**
 * ProfileEditForm  -  Path-aware profile edit form shown on /profile.
 * Fields vary based on the user's chosen path.
 */
import { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { SmartImagePicker } from "@/components/SmartImagePicker";
import { ownInterests } from "@shared/focusAreas";
import { decodeBasicEntities } from "@shared/htmlText";

type Path = "investor" | "land_project" | "ally" | "player";

// Shared classNames for Input / Textarea fields inside the dark glass-panel background
const glassInput = "text-white placeholder:text-white/70 bg-white/8 border-white/50 focus-visible:border-[#7dd87d]/50";
const glassTextarea = "text-white placeholder:text-white/70 bg-white/8 border-white/50 focus-visible:border-[#7dd87d]/50 resize-none";

const PATH_LABELS: Record<Path, string> = {
  investor: "Investor",
  land_project: "Land Project",
  ally: "Alliance Partner",
  player: "Player",
};

export function ProfileEditForm() {
  const utils = trpc.useUtils();
  const { data: profile, isLoading } = trpc.userProfiles.getMe.useQuery();

  const [form, setForm] = useState({
    displayName: "",
    // Structured soul questions (stored as JSON in bio)
    role: "",
    soul: "",
    desires: "",
    gifts: "",
    legacyBio: "",  // fallback for pre-structured bio plain text
    location: "",
    avatarUrl: "",
    bannerUrl: "",
    website: "",
    investmentRange: "",
    projectName: "",
    projectUrl: "",
    organizationName: "",
    questInterests: "",
  });
  /** The form as it was last read from the server. */
  const loaded = useRef(form);
  /** The form as it was when Save was pressed. */
  const sentForm = useRef(form);

  useEffect(() => {
    if (!profile) return;
    let parsed: { role?: string; soul?: string; desires?: string; gifts?: string } | null = null;
    try { parsed = JSON.parse(profile.bio ?? ""); } catch { /* plain text bio */ }
    // Stored as a web page would write it: "Beans & peas" came back with "&amp;".
    const written = (words: string | null | undefined) => decodeBasicEntities(words ?? "");
    const saved = {
      displayName: written(profile.displayName),
      role: written(parsed?.role),
      soul: written(parsed?.soul),
      desires: written(parsed?.desires),
      gifts: written(parsed?.gifts),
      legacyBio: parsed ? "" : written(profile.bio),
      location: written(profile.location),
      avatarUrl: profile.avatarUrl ?? "",
      bannerUrl: profile.bannerUrl ?? "",
      website: (profile as any).website ?? "",
      investmentRange: written(profile.investmentRange),
      projectName: written(profile.projectName),
      projectUrl: profile.projectUrl ?? "",
      organizationName: written(profile.organizationName),
      // Their own words. The picks have buttons below, and the server keeps them.
      questInterests: written(ownInterests(profile.questInterests)),
    };
    // The page reads the profile again on its own: after a minute in another
    // tab, and when focus areas are saved below. A field somebody is changing
    // keeps their words, and the others follow. Taking the fresh copy whole
    // left a long answer empty on coming back (2026-12-23).
    const was = loaded.current;
    loaded.current = saved;
    setForm((now) => {
      const next = { ...saved };
      for (const field of Object.keys(saved) as Array<keyof typeof saved>) {
        if (now[field] !== was[field]) next[field] = now[field];
      }
      return next;
    });
  }, [profile]);

  const update = trpc.userProfiles.updateProfile.useMutation({
    onSuccess: () => {
      // What was sent is what is saved now, so the next read may replace it.
      loaded.current = sentForm.current;
      toast.success("Profile updated");
      utils.userProfiles.getMe.invalidate();
      utils.playerProfiles.me.invalidate();
      utils.playerProfiles.getFocusAreas.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to save profile");
    },
  });

  const path = profile?.path as Path | undefined | null;

  function set(field: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Only what they changed: emptying a field empties it, and saving here
    // can't undo what another part of the page saved since.
    const changed = (field: keyof typeof form) => (form[field] === loaded.current[field] ? undefined : form[field]);
    const bioChanged = (["role", "soul", "desires", "gifts", "legacyBio"] as const).some((field) => changed(field) !== undefined);
    const bioValue = (form.role || form.soul || form.desires || form.gifts)
      ? JSON.stringify({ role: form.role, soul: form.soul, desires: form.desires, gifts: form.gifts })
      : form.legacyBio;
    const changes = {
      displayName: changed("displayName") || undefined,
      bio: bioChanged ? bioValue : undefined,
      location: changed("location"),
      avatarUrl: changed("avatarUrl"),
      bannerUrl: changed("bannerUrl"),
      website: changed("website"),
      investmentRange: changed("investmentRange"),
      projectName: changed("projectName"),
      projectUrl: changed("projectUrl"),
      organizationName: changed("organizationName"),
      questInterests: changed("questInterests"),
    };
    if (!form.displayName.trim()) {
      toast.error("Your name can't be empty.");
      return;
    }
    if (Object.values(changes).every((value) => value === undefined)) {
      toast("Nothing has changed yet, so there is nothing to save.");
      return;
    }
    sentForm.current = form;
    update.mutate(changes);
  }

  if (isLoading) return null;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {path && (
        <div className="text-sm text-white/70 mb-1">
          Your path: <span className="text-white/80 font-medium">{PATH_LABELS[path]}</span>
        </div>
      )}

      {/* Common fields */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="displayName" className="text-white">Display Name</Label>
          <Input
            id="displayName"
            value={form.displayName}
            onChange={(e) => set("displayName", e.target.value)}
            placeholder="Your name"
            maxLength={255}
            className={glassInput}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="location" className="text-white">Location</Label>
          <Input
            id="location"
            value={form.location}
            onChange={(e) => set("location", e.target.value)}
            placeholder="City, Country"
            maxLength={255}
            className={glassInput}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="website" className="text-white">Website</Label>
        <Input
          id="website"
          value={form.website}
          onChange={(e) => set("website", e.target.value)}
          placeholder="https://yoursite.earth"
          maxLength={500}
          type="url"
          className={glassInput}
        />
      </div>

      {/* Structured soul questions, stored as JSON in bio field */}
      <div className="space-y-3">
        <p className="text-white/70 text-sm font-medium">About You</p>
        {form.legacyBio ? (
          <div className="space-y-1.5">
            <Label htmlFor="legacyBio" className="text-white/60 text-xs">Bio</Label>
            <Textarea
              id="legacyBio"
              value={form.legacyBio}
              onChange={(e) => set("legacyBio", e.target.value)}
              placeholder="Tell the community about yourself"
              rows={3}
              className={glassTextarea}
            />
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="role" className="text-white/60 text-xs">Your role in this renaissance</Label>
              <Input
                id="role"
                value={form.role}
                onChange={(e) => set("role", e.target.value)}
                placeholder="Land steward, investor, builder, artist..."
                maxLength={255}
                className={glassInput}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="soul" className="text-white/60 text-xs">Your soul's mission</Label>
              <Textarea
                id="soul"
                value={form.soul}
                onChange={(e) => set("soul", e.target.value)}
                placeholder="The deeper calling that brought you here..."
                rows={2}
                className={glassTextarea}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="desires" className="text-white/60 text-xs">What are you seeking?</Label>
              <Textarea
                id="desires"
                value={form.desires}
                onChange={(e) => set("desires", e.target.value)}
                placeholder="What would make this worth your time and energy?"
                rows={2}
                className={glassTextarea}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gifts" className="text-white/60 text-xs">Gifts you bring</Label>
              <Textarea
                id="gifts"
                value={form.gifts}
                onChange={(e) => set("gifts", e.target.value)}
                placeholder="Skills, resources, wisdom, connections..."
                rows={2}
                className={glassTextarea}
              />
            </div>
          </>
        )}
      </div>

      <SmartImagePicker
        value={form.avatarUrl}
        onChange={(url) => set("avatarUrl", url)}
        context="profile"
        label="Profile Photo"
        theme="dark"
        shape="circle"
      />

      <SmartImagePicker
        value={form.bannerUrl || ""}
        onChange={(url) => set("bannerUrl", url)}
        context="profile"
        label="Profile Banner"
        theme="dark"
        shape="square"
      />

      {/* Investor-specific */}
      {path === "investor" && (
        <div className="space-y-1.5">
          <Label htmlFor="investmentRange" className="text-white/70">Investment Range</Label>
          <Input
            id="investmentRange"
            value={form.investmentRange}
            onChange={(e) => set("investmentRange", e.target.value)}
            placeholder="e.g. $50k – $250k"
            maxLength={255}
            className={glassInput}
          />
        </div>
      )}

      {/* Land Project-specific */}
      {path === "land_project" && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="projectName" className="text-white/70">Project Name</Label>
            <Input
              id="projectName"
              value={form.projectName}
              onChange={(e) => set("projectName", e.target.value)}
              placeholder="Your project name"
              maxLength={255}
              className={glassInput}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="projectUrl" className="text-white/70">Project URL</Label>
            <Input
              id="projectUrl"
              value={form.projectUrl}
              onChange={(e) => set("projectUrl", e.target.value)}
              placeholder="https://..."
              maxLength={500}
              type="url"
              className={glassInput}
            />
          </div>
        </div>
      )}

      {/* Alliance Partner-specific */}
      {path === "ally" && (
        <div className="space-y-1.5">
          <Label htmlFor="organizationName" className="text-white/70">Organization Name</Label>
          <Input
            id="organizationName"
            value={form.organizationName}
            onChange={(e) => set("organizationName", e.target.value)}
            placeholder="Your organization"
            maxLength={255}
            className={glassInput}
          />
        </div>
      )}

      {/* Player-specific */}
      {path === "player" && (
        <div className="space-y-1.5">
          <Label htmlFor="questInterests" className="text-white/70">Quest Interests</Label>
          <Textarea
            id="questInterests"
            value={form.questInterests}
            onChange={(e) => set("questInterests", e.target.value)}
            placeholder="What kinds of quests interest you? (e.g. ecology, governance, art, tech)"
            rows={2}
            className={glassTextarea}
          />
        </div>
      )}

      <Button type="submit" disabled={update.isPending} className="w-full sm:w-auto">
        {update.isPending ? "Saving…" : "Save Profile"}
      </Button>
    </form>
  );
}
