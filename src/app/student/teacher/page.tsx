"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpenText,
  Camera,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Play,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { DiagramRenderer } from "@/components/diagrams/diagram-renderer";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { GeminiLiveVoiceClient, type LiveVoiceName } from "@/lib/audio/gemini-live-client";
import type { DiagramSpec, TeachingLanguage, TutorMode } from "@/types/domain";

type OrbState = "idle" | "connecting" | "listening" | "thinking" | "speaking";

interface TeacherMessageItem {
  id: string;
  role: "student" | "teacher";
  text: string;
  formulas?: string[];
  diagramSpec?: DiagramSpec | null;
  followUpQuestion?: {
    stem: string;
    options: [string, string, string, string];
    correctOption: 1 | 2 | 3 | 4;
    explanation: string;
  } | null;
}

const LESSON_MODES = [
  { id: "strict", label: "Strict", description: "Try first, get a hint, then explain the answer back." },
  { id: "teach", label: "Teach", description: "Learn step by step, then answer one short check." },
  { id: "relax", label: "Relax", description: "Take a breather and return with one easy step." },
] as const;

const STUCK_ACTION = {
  label: "I’m stuck",
  prompt: "I’m stuck. Please show me the full solution, then ask me a new question to check my understanding.",
};

const BREAK_ACTION = {
  label: "Take a breather",
  prompt: "Help me take a short study break. I’ll tell you when I’m ready to continue.",
};

const OTHER_TUTOR_STYLES: Array<{ id: TutorMode; label: string }> = [
  { id: "explain_simply", label: "Explain Simply" },
  { id: "detailed_explanation", label: "Detailed" },
  { id: "step_by_step", label: "Step-by-Step" },
  { id: "hint", label: "Give Hint" },
  { id: "test_understanding", label: "Test Me" },
  { id: "diagram_explanation", label: "With Diagram" },
  { id: "basics", label: "From Basics" },
  { id: "quick_revision", label: "Quick Revision" },
];

const LIVE_VOICES: Array<{ id: LiveVoiceName; label: string }> = [
  { id: "Aoede", label: "Aoede (Warm, Natural)" },
  { id: "Kore", label: "Kore (Calm, Clear)" },
  { id: "Zephyr", label: "Zephyr (Bright Tutor)" },
  { id: "Leda", label: "Leda (Gentle Coach)" },
  { id: "Puck", label: "Puck (Energetic)" },
  { id: "Charon", label: "Charon (Steady)" },
];

function AITeacherContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTopic = searchParams.get("topic");
  const { profile, settings, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const reduceMotion = useReducedMotion();

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<TeacherMessageItem[]>([]);
  const [input, setInput] = useState(
    initialTopic ? `Help me study "${initialTopic}" for NEET UG.` : ""
  );
  const [mode, setMode] = useState<TutorMode>("strict");
  const [language, setLanguage] = useState<TeachingLanguage>(settings?.teachingLanguage ?? "en");
  const [voiceName, setVoiceName] = useState<LiveVoiceName>("Aoede");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [liveActive, setLiveActive] = useState(false);
  const [voicePaused, setVoicePaused] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [liveDraft, setLiveDraft] = useState<{ studentText: string; teacherText: string }>({
    studentText: "",
    teacherText: "",
  });
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<"image/jpeg" | "image/png" | "image/webp" | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [followUpSelection, setFollowUpSelection] = useState<Record<string, number>>({});

  const liveClientRef = useRef<GeminiLiveVoiceClient | null>(null);
  const convIdRef = useRef<string | undefined>(conversationId);
  const languageRef = useRef<TeachingLanguage>(language);
  const languageTouchedRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const pauseButtonRef = useRef<HTMLButtonElement | null>(null);
  const connecting = orbState === "connecting";
  const voiceDockVisible = liveActive && !connecting;
  const voiceStatus = voicePaused ? "Paused"
    : orbState === "speaking" ? (speakerMuted ? "Tutor replying" : "Speaking")
    : micMuted ? "Mic muted" : "Listening";
  const settingsLocked = liveActive || connecting || sending;
  const lessonMode = LESSON_MODES.find((item) => item.id === mode);
  const waitingForAnswer = mode === "strict" && messages.at(-1)?.role === "teacher";
  const quickAction = mode === "relax" ? BREAK_ACTION : waitingForAnswer ? STUCK_ACTION : null;

  useEffect(() => {
    convIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    if (settings?.teachingLanguage && !languageTouchedRef.current) {
      setLanguage(settings.teachingLanguage);
    }
  }, [settings?.teachingLanguage]);

  useEffect(() => {
    return () => {
      liveClientRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<{
      activeConversationId: string | null;
      messages: TeacherMessageItem[];
    }>("/api/teacher")
      .then((res) => {
        if (!active) return;
        if (res.activeConversationId) setConversationId(res.activeConversationId);
        setMessages(res.messages || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth" });
  }, [messages, liveDraft, reduceMotion]);

  useEffect(() => {
    if (voiceDockVisible) pauseButtonRef.current?.focus({ preventScroll: true });
  }, [voiceDockVisible]);

  const stopLiveSession = useCallback(() => {
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    setLiveActive(false);
    setVoicePaused(false);
    setMicMuted(false);
    setLiveDraft({ studentText: "", teacherText: "" });
    setOrbState("idle");
  }, []);

  const startLiveSession = async () => {
    if (liveActive || connecting) return;

    setError(null);
    setOrbState("connecting");

    try {
      const sessionMeta = await authFetch<{
        token: string;
        model: string;
        voiceName: LiveVoiceName;
        conversationId: string;
        language: TeachingLanguage;
        systemInstruction: string;
      }>("/api/teacher/live-session", {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          language,
          mode,
          voiceName,
        }),
      });

      setConversationId(sessionMeta.conversationId);
      convIdRef.current = sessionMeta.conversationId;

      const client = new GeminiLiveVoiceClient({
        onPhaseChange: (phase) => {
          if (phase === "closed") {
            setLiveActive(false);
            setVoicePaused(false);
            setMicMuted(false);
            setOrbState("idle");
          } else if (phase === "connecting") {
            setOrbState("connecting");
          } else if (phase === "speaking") {
            setOrbState("speaking");
          } else {
            setOrbState("listening");
          }
        },
        onTranscriptUpdate: (draft) => {
          setLiveDraft(draft);
        },
        onTurnComplete: (turn) => {
          const completed: TeacherMessageItem[] = [];
          if (turn.studentText) completed.push({ id: crypto.randomUUID(), role: "student", text: turn.studentText });
          if (turn.teacherText) completed.push({ id: crypto.randomUUID(), role: "teacher", text: turn.teacherText });
          setMessages((prev) => [...prev, ...completed]);

          const activeConv = convIdRef.current;
          if (activeConv) {
            void authFetch("/api/teacher/live-session", {
              method: "PUT",
              body: JSON.stringify({
                conversationId: activeConv,
                language: languageRef.current,
                studentText: turn.studentText,
                teacherText: turn.teacherText,
              }),
            }).catch(() => {});
          }
        },
        onError: (msg) => {
          setError(msg);
        },
      });

      liveClientRef.current = client;
      client.setAudioMuted(speakerMuted);
      setLiveActive(true);
      await client.connect({
        token: sessionMeta.token,
        model: sessionMeta.model,
        voiceName: sessionMeta.voiceName,
        systemInstruction: sessionMeta.systemInstruction,
      });
    } catch (err) {
      liveClientRef.current?.disconnect();
      liveClientRef.current = null;
      setLiveActive(false);
      setOrbState("idle");
      setError(
        err instanceof Error
          ? err.message
          : "Unable to start Gemini Live voice stream."
      );
    }
  };

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    liveClientRef.current?.setMicMuted(next);
  };

  const handleTogglePause = () => {
    const next = !voicePaused;
    liveClientRef.current?.setPaused(next);
    setVoicePaused(next);
  };

  const handleResetChat = () => {
    stopLiveSession();
    setConversationId(undefined);
    convIdRef.current = undefined;
    setMessages([]);
    setFollowUpSelection({});
    setInput("");
    setImagePreview(null);
    setImageMime(undefined);
    setError(null);
  };

  const handleToggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    liveClientRef.current?.setAudioMuted(next);
  };

  const handleSendText = async (suggestedPrompt?: string) => {
    const query = (suggestedPrompt ?? input).trim();
    if (sending || connecting || voicePaused || (!query && !imagePreview)) return;

    // If a Live WebSocket session is open and no image is attached, send right over Live stream!
    if (liveActive && liveClientRef.current && !imagePreview) {
      if (liveClientRef.current.sendTextTurn(query)) setInput("");
      return;
    }

    setError(null);
    setSending(true);
    if (!liveActive) setOrbState("thinking");

    const tempId = `local_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        role: "student",
        text: query || "Explain the uploaded question image.",
      },
    ]);
    setInput("");

    try {
      const res = await authFetch<{
        conversationId: string;
        reply: {
          reply: string;
          formulas?: string[];
          diagramSpec?: DiagramSpec;
          followUpQuestion?: TeacherMessageItem["followUpQuestion"];
        };
      }>("/api/teacher", {
        method: "POST",
        body: JSON.stringify({
          conversationId,
          message: query,
          mode,
          language,
          imageBase64: imagePreview ?? undefined,
          imageMimeType: imageMime,
        }),
      });

      setConversationId(res.conversationId);
      setImagePreview(null);
      setImageMime(undefined);

      setMessages((prev) => [
        ...prev,
        {
          id: `teacher_${Date.now()}`,
          role: "teacher",
          text: res.reply.reply,
          formulas: res.reply.formulas,
          diagramSpec: res.reply.diagramSpec ?? null,
          followUpQuestion: res.reply.followUpQuestion ?? null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((message) => message.id !== tempId));
      setInput(query);
      setError(err instanceof Error ? err.message : "AI Teacher failed to reply.");
    } finally {
      setSending(false);
      if (!liveActive) setOrbState("idle");
    }
  };

  const handleImagePick = (file: File | null) => {
    if (!file) return;
    setImageMime(file.type as "image/jpeg" | "image/png" | "image/webp");
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  if (authLoading || !profile) {
    return <LoadingScreen />;
  }

  return (
    <AppShell roleOverride="student">
      <div className={`max-w-5xl mx-auto space-y-5 ${voiceDockVisible ? "pb-20 lg:pb-14" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-bold">Personal AI Teacher</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["en", "ta", "ta-en"] as const).map((lang) => (
              <Button
                key={lang}
                size="sm"
                variant={language === lang ? "default" : "outline"}
                disabled={settingsLocked}
                onClick={() => {
                  languageTouchedRef.current = true;
                  setLanguage(lang);
                }}
              >
                {lang === "en" ? "English" : lang === "ta" ? "தமிழ்" : "Tamil-Eng"}
              </Button>
            ))}
            <Button
              size="sm"
              variant="outline"
              disabled={connecting || sending}
              onClick={handleResetChat}
              title="Start a fresh lesson"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Start over
            </Button>
          </div>
        </div>

        {/* Animated Glowing Lavender Live Voice Orb & Mode Selector */}
        <Card variant="glass" className="relative flex flex-col items-center gap-4 overflow-hidden p-4 sm:gap-6 sm:p-6 lg:flex-row">
          <div className="flex w-full min-w-0 items-center gap-3 sm:gap-5 lg:w-auto lg:shrink-0">
            <div className="relative flex size-16 shrink-0 items-center justify-center sm:size-24">
              <motion.div
                animate={reduceMotion || voicePaused ? { scale: 1, opacity: 0.45 } : {
                  scale:
                    orbState === "listening"
                      ? [1, 1.35, 1]
                      : orbState === "speaking"
                        ? [1, 1.28, 1.05, 1.3, 1]
                        : orbState === "thinking" || orbState === "connecting"
                          ? [1, 1.18, 1]
                          : [1, 1.08, 1],
                  opacity: orbState === "idle" ? [0.35, 0.55, 0.35] : [0.45, 0.85, 0.45],
                }}
                transition={{ repeat: reduceMotion || voicePaused ? 0 : Infinity, duration: orbState === "idle" ? 3.2 : 1.3 }}
                className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#6C44D9]/45 to-[#BCA6FF]/55 blur-md"
              />
              <motion.div
                animate={reduceMotion || voicePaused ? { scale: 1 } : {
                  scale:
                    orbState === "listening"
                      ? [1, 1.12, 1]
                      : orbState === "speaking"
                        ? [1, 1.07, 0.96, 1.08, 1]
                        : orbState === "thinking" || orbState === "connecting"
                          ? [1, 1.04, 1]
                          : 1,
                }}
                transition={{ repeat: reduceMotion || voicePaused || orbState === "idle" ? 0 : Infinity, duration: 1.4 }}
                className="relative flex size-14 items-center justify-center rounded-full border border-white/30 bg-gradient-to-br from-[#4B2E83] via-[#6C44D9] to-[#BCA6FF] text-white shadow-[0_0_36px_rgba(150,113,246,0.75)] sm:size-20"
              >
                <BookOpenText className="size-6 sm:size-8" strokeWidth={1.7} aria-hidden="true" />
                <Sparkles className="absolute right-1.5 top-1.5 size-3 text-white/80 sm:right-3 sm:top-3 sm:size-3.5" aria-hidden="true" />
              </motion.div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {voiceDockVisible || orbState === "idle" ? "Voice tutor" : orbState}
                </p>
                {voiceDockVisible && (
                  <Badge variant={voicePaused ? "secondary" : "success"} className="text-[10px] py-0 px-2">
                    {voicePaused ? <Pause className="size-3" /> : <Radio className="size-3 motion-safe:animate-pulse" />}
                    {voicePaused ? "Paused" : "Live"}
                  </Badge>
                )}
              </div>

              {!voiceDockVisible && <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  disabled={connecting || liveActive || sending}
                  onClick={() => void startLiveSession()}
                >
                  {orbState === "connecting" ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Connecting Live...
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" />
                      Start Live Voice
                    </>
                  )}
                </Button>

                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  onClick={handleToggleSpeaker}
                  aria-label={speakerMuted ? "Unmute tutor audio" : "Mute tutor audio"}
                >
                  {speakerMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </Button>
              </div>}

              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as LiveVoiceName)}
                disabled={settingsLocked}
                aria-label="Gemini Live voice"
                className="h-8 w-full max-w-[220px] rounded-[10px] border border-border bg-card px-2 text-[11px] text-muted"
              >
                {LIVE_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    Gemini Voice: {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="w-full flex-1 space-y-2">
            <div role="group" aria-label="Teaching mode" className="flex flex-wrap gap-2">
              {LESSON_MODES.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="sm"
                  variant={mode === item.id ? "default" : "outline"}
                  aria-pressed={mode === item.id}
                  disabled={settingsLocked}
                  onClick={() => setMode(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            {lessonMode && <p className="text-sm text-muted">{lessonMode.description}</p>}
            {liveActive && <p className="text-xs text-muted">End the call to switch modes.</p>}
            <select
              aria-label="More teaching styles"
              value={lessonMode ? "" : mode}
              disabled={settingsLocked}
              onChange={(event) => setMode(event.target.value as TutorMode)}
              className="h-8 max-w-full rounded-[10px] border border-border bg-card px-2 text-xs text-muted"
            >
              <option value="" disabled>More teaching styles</option>
              {OTHER_TUTOR_STYLES.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </div>
        </Card>

        {error && (
          <div role="alert" className="rounded-[14px] border border-error/40 bg-error/10 p-3 text-sm text-error">
            {error}
          </div>
        )}

        {/* Conversation Thread */}
        <Card glass className="p-5 space-y-4 min-h-[360px] max-h-[560px] overflow-y-auto">
          {messages.length === 0 && !liveDraft.studentText && !liveDraft.teacherText ? (
            <div className="text-center py-12 space-y-2 text-muted">
              <BookOpenText className="mx-auto size-10 text-primary/80" strokeWidth={1.6} aria-hidden="true" />
              <p className="font-medium text-foreground">
                Start with a NEET topic or problem
              </p>
              <p className="text-xs max-w-lg mx-auto">
                Type your question, upload a photo, or use Live Voice in English, Tamil, or Tamil-English.
              </p>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "student" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-[20px] p-4 space-y-2 text-sm ${
                      m.role === "student"
                        ? "bg-gradient-to-r from-[#6C44D9] to-[#9671F6] text-white"
                        : "bg-card border border-border"
                    }`}
                  >
                    <div className="leading-relaxed whitespace-pre-wrap">
                      <MathText text={m.text} />
                    </div>
                    {m.formulas && m.formulas.length > 0 && (
                      <div className="rounded-[12px] bg-secondary/35 p-2.5 text-xs space-y-1">
                        {m.formulas.map((f, i) => (
                          <div key={i}>
                            <MathText text={f} />
                          </div>
                        ))}
                      </div>
                    )}
                    {m.diagramSpec && <DiagramRenderer spec={m.diagramSpec} />}
                    {m.followUpQuestion && (
                      <div className="rounded-[14px] border border-primary/30 bg-primary/5 p-3 space-y-2 mt-2">
                        <p className="text-xs font-semibold text-primary">Quick Understanding Check</p>
                        <p className="text-xs">
                          <MathText text={m.followUpQuestion.stem} />
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {m.followUpQuestion.options.map((opt, idx) => {
                            const optNum = idx + 1;
                            const picked = followUpSelection[m.id];
                            const isCorrect = optNum === m.followUpQuestion!.correctOption;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setFollowUpSelection((prev) => ({ ...prev, [m.id]: optNum }))
                                }
                                className={`text-left rounded-lg border px-2.5 py-1.5 text-xs ${
                                  picked === optNum
                                    ? isCorrect
                                      ? "border-success bg-success/15"
                                      : "border-error bg-error/15"
                                    : "border-border bg-card"
                                }`}
                              >
                                ({optNum}) <MathText text={opt} />
                              </button>
                            );
                          })}
                        </div>
                        {followUpSelection[m.id] !== undefined && (
                          <p className="text-[11px] text-muted">
                            <MathText text={m.followUpQuestion.explanation} />
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Real-time Live Streaming Bubbles */}
              {liveDraft.studentText && (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-[20px] p-4 text-sm bg-gradient-to-r from-[#6C44D9]/80 to-[#9671F6]/80 text-white">
                    {liveDraft.studentText}
                  </div>
                </div>
              )}
              {liveDraft.teacherText && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-[20px] p-4 text-sm bg-card border border-primary/35">
                    {liveDraft.teacherText}
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={threadEndRef} />
        </Card>

        {/* Input Composer */}
        <Card glass className="p-3 space-y-2">
          {quickAction && !liveActive && !input.trim() && !imagePreview && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={sending || connecting}
              onClick={() => void handleSendText(quickAction.prompt)}
            >
              {quickAction.label}
            </Button>
          )}
          {imagePreview && (
            <div className="relative inline-block">
              <img src={imagePreview} alt="Doubt preview" className="h-20 rounded-xl border border-border" />
              <button
                type="button"
                onClick={() => setImagePreview(null)}
                className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-error text-white flex items-center justify-center"
                aria-label="Remove uploaded image"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <label className="cursor-pointer p-2.5 rounded-[12px] border border-border hover:bg-secondary/40 text-muted hover:text-foreground focus-within:outline-2 focus-within:outline-primary" title="Take photo">
              <Camera className="h-4 w-4" />
              <input
                aria-label="Take photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                disabled={sending || connecting}
                onChange={(e) => handleImagePick(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="cursor-pointer p-2.5 rounded-[12px] border border-border hover:bg-secondary/40 text-muted hover:text-foreground focus-within:outline-2 focus-within:outline-primary" title="Choose photo">
              <ImagePlus className="h-4 w-4" />
              <input
                aria-label="Choose photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={sending || connecting}
                onChange={(e) => handleImagePick(e.target.files?.[0] ?? null)}
              />
            </label>
            <Input
              value={input}
              aria-label="Question or answer"
              disabled={sending || connecting}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendText();
                }
              }}
              placeholder={
                voicePaused
                  ? "Resume voice to continue…"
                  : liveActive && orbState === "speaking"
                    ? "Wait for Listening to answer…"
                  : liveActive
                  ? "Speak or type your question or answer..."
                  : "Type a NEET question or your answer..."
              }
            />
            <Button aria-label="Send" onClick={() => void handleSendText()} disabled={sending || connecting || voicePaused || (liveActive && orbState === "speaking" && !imagePreview)}>
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>
        </Card>

        {voiceDockVisible && (
          <div
            role="group"
            aria-label="Live voice controls"
            className="no-print fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[45] mx-auto flex max-w-sm items-center gap-1.5 rounded-[20px] border border-border bg-card p-2 shadow-2xl shadow-black/25 sm:gap-2 lg:inset-x-auto lg:bottom-6 lg:right-8 lg:max-w-none"
          >
            <div className="min-w-0 flex-1 pl-1 lg:min-w-22 lg:px-2">
              <p className="font-heading text-xs font-semibold lg:text-sm">Voice tutor</p>
              <p role="status" className="text-xs text-muted">{voiceStatus}</p>
            </div>
            <Button ref={pauseButtonRef} size="sm" variant={voicePaused ? "default" : "secondary"} className="h-11 shrink-0 px-3" onClick={handleTogglePause}>
              {voicePaused ? <Play className="size-4" /> : <Pause className="size-4" />}
              {voicePaused ? "Resume" : "Pause"}
            </Button>
            <Button
              size="icon"
              variant={micMuted ? "secondary" : "ghost"}
              className="size-11 shrink-0"
              onClick={handleToggleMic}
              aria-label={micMuted ? "Unmute microphone" : "Mute microphone"}
              title={micMuted ? "Unmute microphone" : "Mute microphone"}
            >
              {micMuted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </Button>
            <Button
              size="icon"
              variant={speakerMuted ? "secondary" : "ghost"}
              className="size-11 shrink-0"
              onClick={handleToggleSpeaker}
              aria-label={speakerMuted ? "Unmute tutor audio" : "Mute tutor audio"}
              title={speakerMuted ? "Unmute tutor audio" : "Mute tutor audio"}
            >
              {speakerMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            </Button>
            <Button size="icon" variant="destructive" className="size-11 shrink-0" onClick={stopLiveSession} aria-label="End live call" title="End live call">
              <PhoneOff className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AITeacherPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading AI Teacher…" />}>
      <AITeacherContent />
    </Suspense>
  );
}
