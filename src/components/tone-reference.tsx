"use client";

import { useCallback, useEffect, useRef } from "react";

import { toneTemplateAt, type ToneNumber } from "@/lib/tone/analyze";

const TONES: { tone: ToneNumber; char: string; pinyin: string }[] = [
  { tone: 1, char: "妈", pinyin: "mā" },
  { tone: 2, char: "麻", pinyin: "má" },
  { tone: 3, char: "马", pinyin: "mǎ" },
  { tone: 4, char: "骂", pinyin: "mà" },
];

const FALLBACK_SECONDS = 0.9;
const FALLBACK_BASE_HZ = 165;
const FALLBACK_POINTS = 48;

interface GuidedTone {
  oscillator: OscillatorNode;
  gain: GainNode;
}

/** The speech API is missing in a few embedded browsers. */
function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  if (typeof SpeechSynthesisUtterance === "undefined") return null;
  return window.speechSynthesis ?? null;
}

export function ToneReference() {
  const audioContextRef = useRef<AudioContext | null>(null);
  const guidedToneRef = useRef<GuidedTone | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopNativeAudio = useCallback(() => {
    const audio = nativeAudioRef.current;
    if (!audio) return;
    nativeAudioRef.current = null;
    audio.pause();
    audio.currentTime = 0;
  }, []);

  const stopGuidedTone = useCallback(() => {
    const guided = guidedToneRef.current;
    if (!guided) return;
    guidedToneRef.current = null;
    guided.oscillator.onended = null;
    try {
      guided.oscillator.stop();
    } catch {
      // It had already stopped.
    }
    guided.oscillator.disconnect();
    guided.gain.disconnect();
  }, []);

  /** Pitch guide for when neither native audio nor speech is available. */
  const playGuidedTone = useCallback((tone: ToneNumber) => {
    if (typeof window === "undefined") return;
    const AudioContextClass =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    let context = audioContextRef.current;
    if (!context || context.state === "closed") {
      context = new AudioContextClass();
      audioContextRef.current = context;
    }
    void context.resume().catch(() => {});

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";

    const curve = new Float32Array(FALLBACK_POINTS);
    for (let index = 0; index < FALLBACK_POINTS; index++) {
      const t = index / (FALLBACK_POINTS - 1);
      curve[index] = FALLBACK_BASE_HZ * 2 ** (toneTemplateAt(tone, t) / 12);
    }
    oscillator.frequency.setValueCurveAtTime(curve, now, FALLBACK_SECONDS);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.06);
    gain.gain.setValueAtTime(0.16, now + FALLBACK_SECONDS - 0.22);
    gain.gain.linearRampToValueAtTime(0, now + FALLBACK_SECONDS);

    oscillator.connect(gain);
    gain.connect(context.destination);

    const guided: GuidedTone = { oscillator, gain };
    guidedToneRef.current = guided;

    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
      if (guidedToneRef.current === guided) guidedToneRef.current = null;
    };

    oscillator.start(now);
    oscillator.stop(now + FALLBACK_SECONDS + 0.02);
  }, []);

  /** Speech synthesis is the second choice after the native recordings. */
  const playSyntheticReference = useCallback(
    (item: (typeof TONES)[number]) => {
      const synth = getSpeechSynthesis();
      if (synth) {
        try {
          synth.cancel();
          const utterance = new SpeechSynthesisUtterance(item.char);
          utterance.lang = "zh-CN";
          utterance.rate = 0.75;
          utterance.pitch = 1;

          const voice = synth
            .getVoices()
            .find((candidate) => candidate.lang.replace("_", "-").toLowerCase().startsWith("zh"));
          if (voice) utterance.voice = voice;

          utterance.onerror = (event) => {
            if (event.error === "canceled" || event.error === "interrupted") return;
            playGuidedTone(item.tone);
          };

          utteranceRef.current = utterance;
          synth.speak(utterance);
          return;
        } catch {
          // Fall through to the pitch guide.
        }
      }

      playGuidedTone(item.tone);
    },
    [playGuidedTone],
  );

  const playTone = useCallback(
    (item: (typeof TONES)[number]) => {
      stopGuidedTone();
      stopNativeAudio();
      getSpeechSynthesis()?.cancel();

      const audio = new Audio(`/audio/tones/tone${item.tone}.wav`);
      nativeAudioRef.current = audio;

      let fellBack = false;
      const fallback = () => {
        if (fellBack) return;
        fellBack = true;
        if (nativeAudioRef.current === audio) nativeAudioRef.current = null;
        playSyntheticReference(item);
      };

      audio.onerror = fallback;
      audio.onended = () => {
        if (nativeAudioRef.current === audio) nativeAudioRef.current = null;
      };

      const playback = audio.play();
      if (playback) playback.catch(fallback);
    },
    [playSyntheticReference, stopGuidedTone, stopNativeAudio],
  );

  useEffect(() => {
    return () => {
      utteranceRef.current = null;
      getSpeechSynthesis()?.cancel();
      stopGuidedTone();
      stopNativeAudio();
      const context = audioContextRef.current;
      audioContextRef.current = null;
      if (context && context.state !== "closed") {
        void context.close().catch(() => {});
      }
    };
  }, [stopGuidedTone, stopNativeAudio]);

  return (
    <section
      aria-label="Tone reference"
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <p className="eyebrow shrink-0 text-[10px]">Hear the tones</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Play the four tones">
        {TONES.map((item) => (
          <button
            key={item.tone}
            type="button"
            onClick={() => playTone(item)}
            aria-label={`Play tone ${item.tone}: ${item.char} ${item.pinyin}`}
            className="chip gap-1.5 px-3 py-1.5 text-ink transition-colors hover:border-gold hover:text-cinnabar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cinnabar active:scale-[0.97]"
          >
            <span className="font-cjk text-base leading-none">{item.char}</span>
            <span className="font-display text-xs leading-none text-gold">{item.pinyin}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
