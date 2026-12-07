"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Layers, RotateCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { NEET_SYLLABUS, SUBJECT_LIST } from "@/config/syllabus";
import type { MistakeRecord, SanitizedQuestion } from "@/types/domain";

interface MistakeCardItem extends MistakeRecord {
  question: SanitizedQuestion | null;
}

interface FlashcardItem {
  id: string;
  deck: "mistakes" | "formulas";
  mistakeId?: string;
  subject: string;
  chapterName: string;
  front: string;
  back: string;
  hint?: string;
}

export default function FlashcardsPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();

  const [mistakes, setMistakes] = useState<MistakeCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deck, setDeck] = useState<"all" | "mistakes" | "formulas">("all");
  const [subject, setSubject] = useState<string>("All");
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCards = useCallback(async () => {
    try {
      const res = await authFetch<{ mistakes: MistakeCardItem[] }>("/api/student/mistakes");
      setMistakes(res.mistakes || []);
    } catch {
      setMistakes([]);
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<{ mistakes: MistakeCardItem[] }>("/api/student/mistakes")
      .then((res) => {
        if (active) setMistakes(res.mistakes || []);
      })
      .catch(() => {
        if (active) setMistakes([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  const cards = useMemo<FlashcardItem[]>(() => {
    const mistakeCards: FlashcardItem[] = mistakes
      .filter((m) => m.status !== "mastered")
      .map((m) => {
        const ansOpt = m.question?.options.find((o) => o.index === m.correctOption);
        return {
          id: `m_${m.id}`,
          deck: "mistakes",
          mistakeId: m.id,
          subject: m.subject,
          chapterName: m.chapterName,
          front: m.question?.stem || `Review topic: ${m.topic}`,
          back: `${ansOpt ? `Correct Answer (${m.correctOption}): ${ansOpt.text}\n\n` : ""}${m.explanation}`,
          hint: `Topic: ${m.topic}`,
        };
      });

    const formulaCards: FlashcardItem[] = [];
    for (const ch of NEET_SYLLABUS) {
      if (ch.keyFormulas?.length) {
        formulaCards.push({
          id: `f_${ch.id}`,
          deck: "formulas",
          subject: ch.subject,
          chapterName: ch.name,
          front: `Key Equations & High-Yield Topics for ${ch.name} (${ch.subject} Class ${ch.classLevel})`,
          back: ch.keyFormulas.join("   •   "),
          hint: `Core topics: ${ch.topics.join(", ")}`,
        });
      } else {
        formulaCards.push({
          id: `f_${ch.id}`,
          deck: "formulas",
          subject: ch.subject,
          chapterName: ch.name,
          front: `Recall core NCERT concepts for ${ch.name} (${ch.subject} Class ${ch.classLevel})`,
          back: ch.topics.join(" • "),
          hint: `${ch.topics.length} syllabus topics`,
        });
      }
    }

    const combined =
      deck === "mistakes"
        ? mistakeCards
        : deck === "formulas"
          ? formulaCards
          : [...mistakeCards, ...formulaCards];

    return combined.filter((c) => subject === "All" || c.subject === subject);
  }, [mistakes, deck, subject]);

  const safeIdx = cards.length > 0 ? Math.min(index, cards.length - 1) : 0;
  const activeCard = cards[safeIdx] ?? null;

  const handleReviewOutcome = async (known: boolean) => {
    if (!activeCard) return;
    setStatusMsg(null);
    if (activeCard.mistakeId) {
      const target = mistakes.find((m) => m.id === activeCard.mistakeId);
      if (target) {
        setBusy(true);
        try {
          const pickedOption = known
            ? target.correctOption
            : target.correctOption === 1
              ? 2
              : 1;
          const res = await authFetch<{ nextIntervalDays: number }>("/api/student/mistakes", {
            method: "POST",
            body: JSON.stringify({
              mistakeId: target.id,
              selectedOption: pickedOption,
            }),
          });
          setStatusMsg(
            known
              ? `Marked recalled! Next review scheduled in ${res.nextIntervalDays} day(s).`
              : "Reset to 1-day spaced review queue."
          );
          await loadCards();
        } catch (err) {
          setStatusMsg(err instanceof Error ? err.message : "Unable to update revision schedule.");
        } finally {
          setBusy(false);
        }
      }
    }
    setFlipped(false);
    setIndex((i) => (cards.length > 0 ? (i + 1) % cards.length : 0));
  };

  return (
    <AppShell roleOverride="student">
      <div className="max-w-4xl mx-auto space-y-6">
        <PageHeader
          badge="Active Recall Flashcards"
          title="NEET Flashcards & Formula Deck"
          description="Flip through mistake-derived recall cards and high-yield NCERT formulas across Physics, Chemistry, Botany, and Zoology."
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: "All Cards" },
              { id: "mistakes", label: "Mistake Recall" },
              { id: "formulas", label: "NCERT Formulas & Concepts" },
            ].map((d) => (
              <Button
                key={d.id}
                size="sm"
                variant={deck === d.id ? "default" : "outline"}
                onClick={() => {
                  setDeck(d.id as typeof deck);
                  setIndex(0);
                  setFlipped(false);
                }}
              >
                {d.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["All", ...SUBJECT_LIST] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={subject === s ? "secondary" : "ghost"}
                onClick={() => {
                  setSubject(s);
                  setIndex(0);
                  setFlipped(false);
                }}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>

        {loading ? (
          <BentoSkeleton rows={1} />
        ) : !activeCard ? (
          <Card className="p-10 text-center space-y-2">
            <Layers className="h-8 w-8 text-primary mx-auto" />
            <p className="font-semibold">No flashcards match this filter yet.</p>
            <p className="text-xs text-muted">
              Switch to &quot;All Cards&quot; or complete quizzes and mock exams to generate mistake cards.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-muted font-mono-tabular">
              <span>
                Card {safeIdx + 1} of {cards.length}
              </span>
              <span>{flipped ? "Back (Answer / Formula)" : "Front (Prompt)"}</span>
            </div>

            <Card
              variant="neu"
              role="button"
              tabIndex={0}
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setFlipped((f) => !f);
                }
              }}
              aria-label="Flip flashcard"
              className="p-8 min-h-[260px] flex flex-col justify-between cursor-pointer select-none hover:border-primary/45 transition-all"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{activeCard.subject}</Badge>
                  <Badge variant="secondary">{activeCard.chapterName}</Badge>
                </div>
                <Badge variant={activeCard.deck === "mistakes" ? "warning" : "default"}>
                  {activeCard.deck === "mistakes" ? "Mistake Card" : "Syllabus Card"}
                </Badge>
              </div>

              <div className="my-6 text-center space-y-3">
                <div className="font-paper text-lg leading-relaxed">
                  <MathText text={flipped ? activeCard.back : activeCard.front} />
                </div>
                {activeCard.hint && !flipped && (
                  <p className="text-xs text-muted">{activeCard.hint}</p>
                )}
              </div>

              <div className="flex items-center justify-center gap-1.5 text-xs text-primary font-medium">
                <RotateCw className="h-3.5 w-3.5" />
                <span>Tap card or press Space to flip</span>
              </div>
            </Card>

            {statusMsg && (
              <div className="rounded-[14px] bg-success/10 border border-success/30 px-4 py-2.5 text-xs text-success flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={cards.length <= 1}
                onClick={() => {
                  setFlipped(false);
                  setIndex((i) => (i - 1 + cards.length) % cards.length);
                }}
              >
                Previous
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleReviewOutcome(false)}
                >
                  Still Learning
                </Button>
                <Button
                  variant="success"
                  disabled={busy}
                  onClick={() => void handleReviewOutcome(true)}
                >
                  <Sparkles className="h-4 w-4" />
                  Recalled
                </Button>
              </div>

              <Button
                variant="outline"
                disabled={cards.length <= 1}
                onClick={() => {
                  setFlipped(false);
                  setIndex((i) => (i + 1) % cards.length);
                }}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
