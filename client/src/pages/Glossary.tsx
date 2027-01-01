/**
 * Glossary Page - Searchable reference for all key terms
 * Helps first-time visitors understand specialized terminology
 */
import { useState, useMemo } from "react";
import { Search, BookOpen, ExternalLink, Plus, X, Send } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { BackButton } from "@/components/BackButton";
import { SeedOfLifeIcon } from "@/components/SeedOfLifeIcon";
import { AnimatedSection } from "@/components/AnimatedSection";
import { Link } from "wouter";
import { PageTransition } from "@/components/PageTransition";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { COOP } from "@shared/fund";
import { GLOSSARY_TERMS, type GlossaryEntry } from "@shared/glossaryTerms";

// Sort alphabetically
const sortedEntries = [...GLOSSARY_TERMS].sort((a, b) => a.term.localeCompare(b.term));

// Get unique categories
const categories = Array.from(new Set(GLOSSARY_TERMS.map((e) => e.category)));

export default function Glossary() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();
  const [showPropose, setShowPropose] = useState(false);
  const [proposeTerm, setProposeTerm] = useState("");
  const [proposeDefinition, setProposeDefinition] = useState("");
  const utils = trpc.useUtils();
  const proposeMutation = trpc.glossary.propose.useMutation({
    onSuccess: () => {
      setProposeTerm(""); setProposeDefinition(""); setShowPropose(false);
      utils.glossary.list.invalidate();
    },
  });

  const { data: dbTerms } = trpc.glossary.list.useQuery();

  // Merge static entries with DB-approved terms (DB terms take precedence if same term name)
  const allEntries = useMemo(() => {
    const dbSet = new Set((dbTerms || []).map(t => t.term.toLowerCase()));
    const staticFiltered = sortedEntries.filter(e => !dbSet.has(e.term.toLowerCase()));
    const dbMapped: GlossaryEntry[] = (dbTerms || []).map(t => ({
      term: t.term,
      definition: t.definition,
      category: "Community Terms",
      relatedLink: t.sourceThreadUrl || undefined,
      relatedLabel: t.sourceThreadUrl ? "Source thread" : undefined,
    }));
    return [...dbMapped, ...staticFiltered].sort((a, b) => a.term.localeCompare(b.term));
  }, [dbTerms]);

  const allCategories = useMemo(() => Array.from(new Set(allEntries.map(e => e.category))), [allEntries]);

  const filtered = useMemo(() => {
    return allEntries.filter((entry) => {
      const matchesSearch =
        !search ||
        entry.term.toLowerCase().includes(search.toLowerCase()) ||
        entry.definition.toLowerCase().includes(search.toLowerCase());
      const matchesCategory = !activeCategory || entry.category === activeCategory;
      return matchesSearch && matchesCategory;
    });
  }, [search, activeCategory, allEntries]);

  return (
    <PageTransition>
      <div className="min-h-screen">
        <SEO
          title="Glossary | ReGen Civics"
          description="Definitions for key terms used in the ReGen Civics ecosystem, including HEIST framework, crowd-pooling, ecosystemic development, and more."
          url="/glossary"
        />
        <BackButton />

        {/* Hero */}
        <section className="py-16 md:py-24 px-4 text-center">
          <div className="max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#7dd87d]/10 text-[#7dd87d] text-sm mb-6" style={{ fontFamily: "var(--font-accent)" }}>
              <BookOpen className="w-4 h-4" />
              <span>Reference Guide</span>
            </div>
            <h1 className="text-3xl md:text-5xl font-bold text-white mb-4" style={{ fontFamily: "var(--font-display)" }}>
              ReGen Glossary
            </h1>
            <p className="text-white/60 text-base md:text-lg max-w-xl mx-auto mb-8 safe-prose">
              Definitions for the key terms, frameworks, and concepts used throughout the ReGen Civics ecosystem.
            </p>

            {/* Search + Propose */}
            <div className="relative max-w-md mx-auto mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/70" />
              <Input
                type="text"
                placeholder="Search terms..."
                aria-label="Search glossary terms"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10 bg-white/10 border-white/45 text-white placeholder:text-white/70 focus:border-[#7dd87d]/50"
              />
            </div>
            {isAuthenticated ? (
              <Button onClick={() => setShowPropose(!showPropose)} variant="outline" className="text-[#7dd87d] border-[#7dd87d]/30 hover:bg-[#7dd87d]/10 rounded-full text-sm">
                {showPropose ? <X className="w-4 h-4 mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
                {showPropose ? "Close" : "Propose a Term"}
              </Button>
            ) : (
              <a href={getLoginUrl()} className="inline-flex items-center gap-1 min-h-6 pointer-coarse:min-h-11 text-[#9de89d] hover:text-white text-sm transition-colors">
                Sign in to propose a term
              </a>
            )}
            {showPropose && (
              <div className="max-w-md mx-auto mt-4 bg-white/10 border border-white/20 rounded-2xl p-4 space-y-3 text-left">
                <input value={proposeTerm} onChange={e => setProposeTerm(e.target.value)} placeholder="Term (e.g. 'Bioregion')" className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-3 py-2 text-base md:text-sm placeholder:text-white/70 outline-none focus:ring-1 focus:ring-[#7dd87d]/50" maxLength={200} />
                <textarea value={proposeDefinition} onChange={e => setProposeDefinition(e.target.value)} placeholder="Definition..." className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-3 py-2 text-base md:text-sm placeholder:text-white/70 outline-none focus:ring-1 focus:ring-[#7dd87d]/50 min-h-[80px] resize-y" maxLength={5000} />
                <Button onClick={() => { if (proposeTerm.trim() && proposeDefinition.trim()) proposeMutation.mutate({ term: proposeTerm.trim(), definition: proposeDefinition.trim() }); }} disabled={!proposeTerm.trim() || !proposeDefinition.trim() || proposeMutation.isPending} className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold rounded-full px-5 text-sm">
                  <Send className="w-3 h-3 mr-1" /> {proposeMutation.isPending ? "Submitting..." : "Submit"}
                </Button>
              </div>
            )}

            {/* Category filters */}
            <div className="flex flex-wrap justify-center gap-2 mt-6">
              <button
                onClick={() => setActiveCategory(null)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                  !activeCategory
                    ? "bg-[#7dd87d] text-[#1a472a]"
                    : "bg-white/5 text-white/75 hover:bg-white/10 hover:text-white/90"
                }`}
              >
                All ({allEntries.length})
              </button>
              {allCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(activeCategory === cat ? null : cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                    activeCategory === cat
                      ? "bg-[#7dd87d] text-[#1a472a]"
                      : "bg-white/5 text-white/75 hover:bg-white/10 hover:text-white/90"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Entries */}
        <section className="pb-16 md:pb-24 px-4">
          <div className="max-w-3xl mx-auto space-y-3">
            {filtered.length === 0 && (
              <div className="text-center py-12">
                <SeedOfLifeIcon className="w-12 h-12 text-white/60 mx-auto mb-4" size={48} />
                <p className="text-white/60 text-sm">No terms match your search.</p>
              </div>
            )}
            {filtered.map((entry, i) => (
              <AnimatedSection key={entry.term} delay={Math.min(i * 0.03, 0.3)}>
                <div className="p-5 rounded-xl bg-white/5 border border-white/10 hover:border-[#7dd87d]/20 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      {/* h2: each term is a top-level section of the glossary,
                          and nothing sits between it and the page h1. */}
                      <h2 className="text-white font-bold text-base mb-1" style={{ fontFamily: "var(--font-display)" }}>
                        {entry.term}
                      </h2>
                      <span className="text-[#7dd87d] text-[10px] uppercase tracking-wider font-bold">
                        {entry.category}
                      </span>
                    </div>
                  </div>
                  <p className="text-white/70 text-sm leading-relaxed mt-2 safe-prose">
                    {entry.definition}
                  </p>
                  {entry.relatedLink && (
                    <Link
                      href={entry.relatedLink}
                      className="inline-flex items-center gap-1 mt-3 min-h-6 pointer-coarse:min-h-11 text-[#9de89d] text-xs hover:underline"
                    >
                      {entry.relatedLabel || "Learn more"} <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              </AnimatedSection>
            ))}
            <p className="pt-6 text-white/60 text-xs leading-relaxed safe-prose">{COOP.notAnOffer}</p>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
