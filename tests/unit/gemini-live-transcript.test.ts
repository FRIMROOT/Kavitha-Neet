import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveServerMessage } from "@google/genai";
import { GeminiLiveVoiceClient } from "@/lib/audio/gemini-live-client";

function liveFixture() {
  const onTurnComplete = vi.fn();
  const onPhaseChange = vi.fn();
  const onTranscriptUpdate = vi.fn();
  const client = new GeminiLiveVoiceClient({ onTurnComplete, onPhaseChange, onTranscriptUpdate, onError: vi.fn() });
  const track = { enabled: true, stop: vi.fn() };
  const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: () => {} };
  const output = {
    state: "running",
    currentTime: 0,
    destination: {},
    createBuffer: () => ({ duration: 1, getChannelData: () => new Float32Array(1) }),
    createBufferSource: () => source,
    close: async () => {},
  };
  const internals = client as unknown as {
    micStream: { getAudioTracks: () => typeof track[]; getTracks: () => typeof track[] };
    outputCtx: typeof output;
    session: { sendClientContent: (message: unknown) => void; close: () => void };
    handleServerMessage: (msg: LiveServerMessage) => void;
  };
  internals.micStream = { getAudioTracks: () => [track], getTracks: () => [track] };
  internals.outputCtx = output;
  const sendClientContent = vi.fn();
  internals.session = { sendClientContent, close: vi.fn() };
  return {
    client, track, source, onTurnComplete, onPhaseChange, onTranscriptUpdate, sendClientContent,
    receive: (serverContent: LiveServerMessage["serverContent"]) =>
      internals.handleServerMessage(Object.assign(new LiveServerMessage(), { serverContent })),
  };
}

afterEach(() => vi.useRealTimers());

describe("Gemini Live voice attribution", () => {
  it("holds the microphone through tutor playback and keeps a late CO₂ answer separate", () => {
    vi.useFakeTimers();
    const live = liveFixture();
    live.receive({
      outputTranscription: { text: "Water molecules split aagumbothu oxygen gas release aagum." },
      modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm;rate=24000" } }] },
    });
    expect(live.track.enabled).toBe(false);
    expect(live.onPhaseChange).toHaveBeenLastCalledWith("speaking");
    live.receive({ turnComplete: true });
    live.receive({ inputTranscription: { text: "CO₂" } });
    vi.advanceTimersByTime(1000);
    expect(live.track.enabled).toBe(false);
    expect(live.onTurnComplete).not.toHaveBeenCalled();
    live.source.onended();
    vi.advanceTimersByTime(249);
    expect(live.track.enabled).toBe(false);
    vi.advanceTimersByTime(1);
    expect(live.track.enabled).toBe(true);
    expect(live.onPhaseChange).toHaveBeenLastCalledWith("listening");
    expect(live.onTurnComplete).toHaveBeenCalledExactlyOnceWith({
      studentText: "CO₂",
      teacherText: "Water molecules split aagumbothu oxygen gas release aagum.",
    });
  });

  it("does not invent a student message when only the tutor spoke", () => {
    vi.useFakeTimers();
    const live = liveFixture();
    live.receive({ outputTranscription: { text: "What gas is released?" }, turnComplete: true });
    vi.advanceTimersByTime(250);
    expect(live.onTurnComplete).toHaveBeenCalledExactlyOnceWith({
      studentText: "",
      teacherText: "What gas is released?",
    });
  });

  it("keeps typed answers verbatim when an input transcript arrives later", () => {
    vi.useFakeTimers();
    const live = liveFixture();
    expect(live.client.sendTextTurn("CO₂")).toBe(true);
    live.receive({ inputTranscription: { text: "water molecules split" } });
    live.receive({ outputTranscription: { text: "Try again. Which gas comes from water?" }, turnComplete: true });
    expect(live.client.sendTextTurn("O₂")).toBe(false);
    vi.advanceTimersByTime(250);
    expect(live.onTurnComplete).toHaveBeenCalledExactlyOnceWith({
      studentText: "CO₂",
      teacherText: "Try again. Which gas comes from water?",
    });
    expect(live.sendClientContent).toHaveBeenCalledTimes(1);
  });
});
