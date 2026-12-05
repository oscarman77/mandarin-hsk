"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  analyseContour,
  framesToContour,
  toneTemplateAt,
  type ToneAssessment,
  type ToneNumber,
} from "@/lib/tone/analyze";
import { extractPitches } from "@/lib/tone/pitch";

type Phase = "idle" | "recording" | "analysing" | "result";

const TONES: { tone: ToneNumber; char: string; pinyin: string; hint: string }[] = [
  { tone: 1, char: "妈", pinyin: "mā", hint: "high and level" },
  { tone: 2, char: "麻", pinyin: "má", hint: "rising" },
  { tone: 3, char: "马", pinyin: "mǎ", hint: "dip, then rise" },
  { tone: 4, char: "骂", pinyin: "mà", hint: "sharp fall" },
];

const MAX_RECORDING_MS = 2400;
const SAMPLE_RATE = 48_000;

function synthesize(target: ToneNumber): Float32Array {
  const durationSeconds = 1.1;
  const length = Math.floor(durationSeconds * SAMPLE_RATE);
  const samples = new Float32Array(length);
  const baseHz = 155;
  let phase = 0;

  for (let index = 0; index < length; index++) {
    const t = index / length;
    const semitones = toneTemplateAt(target, t);
    const hz = baseHz * 2 ** (semitones / 12);
    phase += (2 * Math.PI * hz) / SAMPLE_RATE;

    const envelope = Math.min(1, t / 0.06, (1 - t) / 0.12);
    samples[index] = envelope * (0.32 * Math.sin(phase) + 0.1 * Math.sin(phase * 2));
  }

  return samples;
}

export function ToneLab() {
  const [target, setTarget] = useState<ToneNumber>(1);
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<ToneAssessment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const targetRef = useRef<ToneNumber>(target);

  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const active = TONES.find((item) => item.tone === target) ?? TONES[0];
  const busy = phase === "recording" || phase === "analysing";

  const ensureAudioContext = useCallback((): AudioContext => {
    let context = audioContextRef.current;
    if (!context || context.state === "closed") {
      context = new AudioContext();
      audioContextRef.current = context;
    }
    return context;
  }, []);

  const finishRecording = useCallback(
    async (mimeType: string) => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setPhase("analysing");

      try {
        const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
        chunksRef.current = [];
        const buffer = await blob.arrayBuffer();
        const context = ensureAudioContext();
        const audio = await context.decodeAudioData(buffer);
        const frames = extractPitches(audio.getChannelData(0), audio.sampleRate);
        const contour = framesToContour(frames);

        if (!contour) {
          setError("I could not hear a steady pitch. Hold the syllable for about half a second and try again.");
          setPhase("idle");
          return;
        }

        setResult(analyseContour(contour, targetRef.current));
        setPhase("result");
      } catch {
        setError("That recording could not be analysed. Try again.");
        setPhase("idle");
      }
    },
    [ensureAudioContext],
  );

  const startRecording = useCallback(async () => {
    setError(null);
    setResult(null);

    try {
      const context = ensureAudioContext();
      await context.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishRecording(recorder.mimeType);
      };

      recorder.start();
      setPhase("recording");
      timerRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, MAX_RECORDING_MS);
    } catch (cause) {
      const blocked = cause instanceof DOMException && cause.name === "NotAllowedError";
      setError(
        blocked
          ? "Microphone access was blocked. Allow the mic for this site and try again."
          : "I could not start the microphone.",
      );
      setPhase("idle");
    }
  }, [ensureAudioContext, finishRecording]);

  const stopRecording = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
  }, []);

  const runSyntheticSample = useCallback(() => {
    setError(null);
    setResult(null);
    setPhase("analysing");

    window.setTimeout(() => {
      const frames = extractPitches(synthesize(targetRef.current), SAMPLE_RATE);
      const contour = framesToContour(frames);

      if (!contour) {
        setError("The synthetic sample could not be analysed.");
        setPhase("idle");
        return;
      }

      setResult(analyseContour(contour, targetRef.current));
      setPhase("result");
    }, 20);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        if (recorder.state === "recording") recorder.stop();
      }
      void audioContextRef.current?.close();
    };
  }, []);

  function selectTone(tone: ToneNumber) {
    setTarget(tone);
    setResult(null);
    setError(null);
    setPhase("idle");
  }

  const recordLabel =
    phase === "recording"
      ? "Stop"
      : phase === "analysing"
        ? "Listening…"
        : phase === "result"
          ? "Record again"
          : `Record ${active.pinyin}`;

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-10 sm:py-14">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="text-sm text-zinc-500 transition-colors hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          ← Mandarin HSK
        </Link>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          spike
        </span>
      </div>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight">Tone lab</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Say one syllable, see your pitch, and get feedback on the tone. Audio never leaves this device.
      </p>

      <div className="mt-8 grid grid-cols-4 gap-2" role="group" aria-label="Target tone">
        {TONES.map((item) => {
          const selected = item.tone === target;
          return (
            <button
              key={item.tone}
              type="button"
              onClick={() => selectTone(item.tone)}
              disabled={busy}
              aria-pressed={selected}
              className={`rounded-xl border px-2 py-3 text-center transition-colors disabled:opacity-60 ${
                selected
                  ? "border-indigo-500 bg-indigo-50 text-indigo-950 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-100"
                  : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
              }`}
            >
              <span className="block text-2xl leading-none">{item.char}</span>
              <span className="mt-2 block text-sm font-medium">{item.pinyin}</span>
              <span className="mt-0.5 block text-[11px] opacity-60">tone {item.tone}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-4xl font-semibold tracking-tight">{active.pinyin}</div>
            <div className="mt-1 text-sm text-zinc-500">{active.hint}</div>
          </div>
          <div className="text-5xl leading-none text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            {active.char}
          </div>
        </div>

        <button
          type="button"
          onClick={phase === "recording" ? stopRecording : startRecording}
          disabled={phase === "analysing"}
          className={`mt-5 w-full rounded-xl px-4 py-3 text-sm font-medium text-white transition-colors disabled:cursor-wait ${
            phase === "recording"
              ? "bg-rose-600 hover:bg-rose-500"
              : "bg-indigo-600 hover:bg-indigo-500"
          }`}
        >
          {recordLabel}
        </button>

        <button
          type="button"
          onClick={runSyntheticSample}
          disabled={busy}
          className="mt-2 w-full rounded-xl px-4 py-2 text-xs text-zinc-500 transition-colors hover:text-zinc-900 disabled:opacity-50 dark:hover:text-zinc-100"
        >
          No mic? Run a synthetic sample through the analyser
        </button>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      <div aria-live="polite">
        {result && phase === "result" ? <ResultPanel result={result} /> : null}
      </div>
    </main>
  );
}

function ResultPanel({ result }: { result: ToneAssessment }) {
  const gradeStyles =
    result.grade === "good"
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
      : result.grade === "close"
        ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
        : result.grade === "off"
          ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";

  const toneColor =
    result.grade === "good"
      ? "text-emerald-600 dark:text-emerald-400"
      : result.grade === "close"
        ? "text-amber-600 dark:text-amber-400"
        : "text-rose-600 dark:text-rose-400";

  return (
    <section className="mt-6 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex items-center gap-4">
        <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full ${gradeStyles}`}>
          <span className="text-lg font-semibold leading-none">
            {result.grade === "unclear" ? "?" : result.score}
          </span>
          {result.grade !== "unclear" ? <span className="mt-0.5 text-[10px] opacity-70">/ 100</span> : null}
        </div>
        <div>
          <p className="font-medium leading-snug">{result.message}</p>
          {result.tips.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5 text-sm text-zinc-600 dark:text-zinc-400">
              {result.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <ContourPlot assessment={result} />

      <div className="mt-2 flex items-center gap-4 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-indigo-500" /> you
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0 border-t border-dashed border-zinc-400" style={{ width: 16 }} /> ideal
        </span>
        <span className={`ml-auto font-medium ${toneColor}`}>tone {result.target}</span>
      </div>

      <p className="mt-3 text-xs text-zinc-500">
        {Math.round(result.features.durationMs)} ms of voice · {result.features.voicedFrames} frames ·{" "}
        {result.features.riseSt >= 0 ? "+" : ""}
        {result.features.riseSt.toFixed(1)} st start → end
      </p>
    </section>
  );
}

function ContourPlot({ assessment }: { assessment: ToneAssessment }) {
  const { contour, template } = assessment;
  const values = [...contour, ...template];
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const padding = Math.max(0.8, (highest - lowest) * 0.12);
  const min = lowest - padding;
  const max = highest + padding;

  const width = 360;
  const height = 170;
  const left = 20;
  const right = 12;
  const top = 18;
  const bottom = 20;

  const pointX = (index: number) => left + (index / (contour.length - 1)) * (width - left - right);
  const pointY = (value: number) => top + (1 - (value - min) / (max - min)) * (height - top - bottom);
  const path = (points: number[]) =>
    points.map((value, index) => `${index === 0 ? "M" : "L"}${pointX(index).toFixed(1)} ${pointY(value).toFixed(1)}`).join(" ");

  const zeroInRange = min <= 0 && max >= 0;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="mt-4 w-full"
      role="img"
      aria-label={`Your pitch contour compared with the ideal tone ${assessment.target} contour`}
    >
      {zeroInRange ? (
        <line
          x1={left}
          x2={width - right}
          y1={pointY(0)}
          y2={pointY(0)}
          className="stroke-zinc-200 dark:stroke-zinc-800"
          strokeWidth={1}
        />
      ) : null}

      <path
        d={path(template)}
        fill="none"
        strokeWidth={1.5}
        strokeDasharray="5 4"
        className="stroke-zinc-400 dark:stroke-zinc-500"
      />
      <path
        d={path(contour)}
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-indigo-500"
      />

      <text x={left} y={10} fontSize={9} className="fill-zinc-400">
        higher
      </text>
      <text x={left} y={height - 6} fontSize={9} className="fill-zinc-400">
        lower
      </text>
    </svg>
  );
}
