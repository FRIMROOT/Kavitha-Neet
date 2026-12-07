"use client";

import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from "@google/genai";

export type LiveVoiceName =
  | "Aoede"
  | "Kore"
  | "Puck"
  | "Charon"
  | "Fenrir"
  | "Leda"
  | "Orus"
  | "Zephyr";

export type LiveOrbPhase = "connecting" | "listening" | "speaking" | "closed";

export interface GeminiLiveCallbacks {
  onPhaseChange: (phase: LiveOrbPhase) => void;
  onTranscriptUpdate: (draft: { studentText: string; teacherText: string }) => void;
  onTurnComplete: (turn: { studentText: string; teacherText: string }) => void;
  onError: (message: string) => void;
}

// Keep speaker reverberation out of the first microphone frames of the next answer.
const SPEAKER_TAIL_MS = 250;

function downsampleTo16k(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / 16000;
  const targetLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(input.length - 1, low + 1);
    const frac = srcIdx - low;
    const sample = input[low] * (1 - frac) + input[high] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function parsePcmRate(mimeType?: string): number {
  const match = mimeType?.match(/rate=(\d+)/i);
  return match ? Number(match[1]) : 24000;
}

export class GeminiLiveVoiceClient {
  private session: Session | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private micMuted = false;
  private audioMuted = false;
  private paused = false;
  private closed = false;
  private studentDraft = "";
  private teacherDraft = "";
  private typedStudentDraft = false;
  private tutorTurnInProgress = false;
  private turnComplete = false;
  private micResumeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly callbacks: GeminiLiveCallbacks) {}

  async connect(params: {
    token: string;
    model: string;
    voiceName: LiveVoiceName;
    systemInstruction: string;
  }) {
    this.callbacks.onPhaseChange("connecting");

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (this.closed) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.micStream = stream;
    this.updateMicTracks();

    const inputCtx = new AudioContext({ sampleRate: 16000 });
    const outputCtx = new AudioContext({ sampleRate: 24000 });
    this.inputCtx = inputCtx;
    this.outputCtx = outputCtx;
    await Promise.all([inputCtx.resume(), outputCtx.resume()]);
    if (this.closed) return;

    const ai = new GoogleGenAI({ apiKey: params.token, apiVersion: "v1alpha" });

    const session = await ai.live.connect({
      model: params.model,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName,
            },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: params.systemInstruction,
      },
      callbacks: {
        onmessage: (msg) => this.handleServerMessage(msg),
        onerror: (err) => {
          const reason = err?.message || "Gemini Live WebSocket error.";
          this.callbacks.onError(reason);
        },
        onclose: () => {
          if (!this.closed) {
            this.disconnect();
          }
        },
      },
    });

    if (this.closed) {
      session.close();
      return;
    }

    this.session = session;
    this.startMicPipeline();
    this.callbacks.onPhaseChange("listening");
  }

  private startMicPipeline() {
    if (!this.inputCtx || !this.micStream || !this.session) return;

    const source = this.inputCtx.createMediaStreamSource(this.micStream);
    const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);

    processor.onaudioprocess = (event) => {
      if (!this.canCaptureAudio() || !this.session || !this.inputCtx) return;
      const rawFloat = event.inputBuffer.getChannelData(0);
      const pcm16 = downsampleTo16k(rawFloat, this.inputCtx.sampleRate);
      const base64 = bytesToBase64(new Uint8Array(pcm16.buffer));
      try {
        this.session.sendRealtimeInput({
          audio: {
            data: base64,
            mimeType: "audio/pcm;rate=16000",
          },
        });
      } catch {
        // Session closing
      }
    };

    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);
    this.sourceNode = source;
    this.processor = processor;
  }

  private handleServerMessage(msg: LiveServerMessage) {
    const sc = msg.serverContent;
    if (this.closed || !sc) return;

    if (sc.interrupted) {
      this.stopPlaybackQueue();
    }

    const studentChunk = this.typedStudentDraft ? undefined : sc.inputTranscription?.text;
    const tutorChunk = sc.outputTranscription?.text;
    if (studentChunk) {
      this.studentDraft = `${this.studentDraft} ${studentChunk}`.trim();
    }

    if (tutorChunk) {
      this.teacherDraft += tutorChunk;
    }

    const parts = sc.modelTurn?.parts ?? [];
    if (!this.tutorTurnInProgress && (tutorChunk || parts.some((part) => part.inlineData?.data))) {
      this.tutorTurnInProgress = true;
      this.turnComplete = false;
      this.cancelMicResume();
      this.updateMicTracks();
      this.callbacks.onPhaseChange("speaking");
    }
    for (const part of parts) {
      if (part.inlineData?.data && !this.audioMuted) {
        this.enqueuePcmPlayback(part.inlineData.data, parsePcmRate(part.inlineData.mimeType));
      }
    }
    if (studentChunk || tutorChunk) {
      this.callbacks.onTranscriptUpdate({ studentText: this.studentDraft, teacherText: this.teacherDraft });
    }

    if (sc.turnComplete || sc.interrupted) {
      this.tutorTurnInProgress = false;
      this.turnComplete = true;
      this.updateMicTracks();
      this.finishTurnAfterPlayback();
    }
  }

  private finishTurnAfterPlayback() {
    if (this.closed || !this.turnComplete || this.activeSources.size || this.micResumeTimer !== null) return;
    this.micResumeTimer = setTimeout(() => {
      this.micResumeTimer = null;
      this.flushTranscript();
      this.turnComplete = false;
      this.updateMicTracks();
      this.callbacks.onPhaseChange("listening");
    }, SPEAKER_TAIL_MS);
  }

  private cancelMicResume() {
    if (this.micResumeTimer !== null) clearTimeout(this.micResumeTimer);
    this.micResumeTimer = null;
  }

  private flushTranscript() {
    const studentText = this.studentDraft.trim();
    const teacherText = this.teacherDraft.trim();
    this.studentDraft = "";
    this.teacherDraft = "";
    this.typedStudentDraft = false;
    this.callbacks.onTranscriptUpdate({ studentText: "", teacherText: "" });
    if (studentText || teacherText) this.callbacks.onTurnComplete({ studentText, teacherText });
  }

  private enqueuePcmPlayback(base64Data: string, sampleRate: number) {
    if (!this.outputCtx || this.closed) return;
    if (this.outputCtx.state === "suspended" && !this.paused) {
      void this.outputCtx.resume().catch(() => {});
    }

    const pcm16 = base64ToInt16(base64Data);
    const buffer = this.outputCtx.createBuffer(1, pcm16.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) {
      channel[i] = pcm16[i] / 32768;
    }

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const startAt = Math.max(this.outputCtx.currentTime, this.nextPlayTime);
    source.start(startAt);
    this.nextPlayTime = startAt + buffer.duration;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
      this.finishTurnAfterPlayback();
    };
  }

  private stopPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped buffer
      }
    }
    this.activeSources.clear();
    this.nextPlayTime = 0;
  }

  setMicMuted(muted: boolean) {
    this.micMuted = muted;
    this.updateMicTracks();
  }

  private updateMicTracks() {
    this.micStream?.getAudioTracks().forEach((track) => {
      track.enabled = this.canCaptureAudio();
    });
  }

  private canCaptureAudio() {
    return !this.closed && !this.paused && !this.micMuted && !this.tutorTurnInProgress && !this.turnComplete;
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.updateMicTracks();
    if (this.outputCtx) {
      // Keep buffered tutor audio in place so it can continue from the same point.
      const transition = paused ? this.outputCtx.suspend() : this.outputCtx.resume();
      void transition.catch(() => {});
    }
  }

  setAudioMuted(muted: boolean) {
    this.audioMuted = muted;
    if (muted) {
      this.stopPlaybackQueue();
      this.finishTurnAfterPlayback();
    }
  }

  sendTextTurn(text: string) {
    if (!this.session || this.closed || this.paused || this.tutorTurnInProgress || this.turnComplete) return false;
    this.session.sendClientContent({ turns: text, turnComplete: true });
    this.studentDraft = text;
    this.typedStudentDraft = true;
    this.callbacks.onTranscriptUpdate({ studentText: this.studentDraft, teacherText: this.teacherDraft });
    return true;
  }

  disconnect() {
    if (this.closed) return;
    this.closed = true;
    this.cancelMicResume();
    this.flushTranscript();
    this.stopPlaybackQueue();

    try {
      this.processor?.disconnect();
      this.sourceNode?.disconnect();
      this.micStream?.getTracks().forEach((t) => t.stop());
      this.session?.close();
      void this.inputCtx?.close();
      void this.outputCtx?.close();
    } catch {
      // Cleanup safely
    }

    this.processor = null;
    this.sourceNode = null;
    this.micStream = null;
    this.session = null;
    this.inputCtx = null;
    this.outputCtx = null;
    this.callbacks.onPhaseChange("closed");
  }
}
