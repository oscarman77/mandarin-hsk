"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ToneReference } from "@/components/tone-reference";
import {
  analyseContour,
  framesToContour,
  toneTemplateAt,
  type ToneAssessment,
  type ToneNumber,
} from "@/lib/tone/analyze";
import { extractPitches, normalizePeak } from "@/lib/tone/pitch";

type Phase = "idle" | "recording" | "analysing" | "result";

const TONES: { tone: ToneNumber; char: string; pinyin: string; hint: string }[] = [
  { tone: 1, char: "妈", pinyin: "mā", hint: "high and level" },
  { tone: 2, char: "麻", pinyin: "má", hint: "rising" },
  { tone: 3, char: "马", pinyin: "mǎ", hint: "dip, then rise" },
  { tone: 4, char: "骂", pinyin: "mà", hint: "sharp fall" },
];

const MAX_RECORDING_MS = 3000;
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
  const [level, setLevel] = useState(0);

  const targetRef = useRef<ToneNumber>(target);

  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sinkRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const recordingRef = useRef(false);

  const active = TONES.find((item) => item.tone === target) ?? TONES[0];
  const busy = phase === "recording" || phase === "analysing";

  function ensureAudioContext(): AudioContext {
    let context = audioContextRef.current;
    if (!context || context.state === "closed") {
      context = new AudioContext();
      audioContextRef.current = context;
    }
    return context;
  }

  function cleanupCapture() {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    processorRef.current?.disconnect();
    processorRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    sinkRef.current?.disconnect();
    sinkRef.current = null;
    analyserRef.current?.disconnect();
    analyserRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setLevel(0);
  }

  function stopRecording() {
    if (!recordingRef.current) return;
    recordingRef.current = false;

    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const context = audioContextRef.current;
    const collected = chunksRef.current;
    chunksRef.current = [];

    cleanupCapture();

    const total = collected.reduce((sum, chunk) => sum + chunk.length, 0);
    if (!context || total < context.sampleRate * 0.2) {
      setError("I could not hear enough voice. Hold the vowel for about a third of a second and try again.");
      setPhase("idle");
      return;
    }

    const samples = new Float32Array(total);
    let offset = 0;
    for (const chunk of collected) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }

    setPhase("analysing");

    window.setTimeout(() => {
      try {
        const frames = extractPitches(normalizePeak(samples), context.sampleRate);
        const contour = framesToContour(frames);

        if (!contour) {
          setError("I could not hear a steady pitch. Hold the vowel for about a third of a second and try again.");
          setPhase("idle");
          return;
        }

        setResult(analyseContour(contour, targetRef.current));
        setPhase("result");
      } catch {
        setError("That recording could not be analysed. Try again.");
        setPhase("idle");
      }
    }, 20);
  }

  async function startRecording() {
    setError(null);
    setResult(null);

    try {
      const context = ensureAudioContext();
      await context.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const source = context.createMediaStreamSource(stream);
      sourceRef.current = source;

      const processor = context.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      let heardVoice = false;
      let silenceMs = 0;
      let stopScheduled = false;

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        chunksRef.current.push(new Float32Array(input));

        let energy = 0;
        for (let index = 0; index < input.length; index++) {
          energy += input[index] * input[index];
        }
        const rms = Math.sqrt(energy / input.length);
        const chunkMs = (input.length / context.sampleRate) * 1000;

        if (rms > 0.012) {
          heardVoice = true;
          silenceMs = 0;
        } else if (heardVoice) {
          silenceMs += chunkMs;
          if (silenceMs > 450 && !stopScheduled) {
            stopScheduled = true;
            window.setTimeout(stopRecording, 0);
          }
        }
      };

      const sink = context.createGain();
      sink.gain.value = 0;
      sinkRef.current = sink;

      source.connect(processor);
      processor.connect(sink);
      sink.connect(context.destination);

      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyserRef.current = analyser;
      source.connect(analyser);

      const meterData = new Float32Array(analyser.fftSize);
      let lastDraw = 0;
      const tick = (now: number) => {
        if (now - lastDraw > 50) {
          analyser.getFloatTimeDomainData(meterData);
          let energy = 0;
          for (let index = 0; index < meterData.length; index++) {
            energy += meterData[index] * meterData[index];
          }
          setLevel(Math.min(1, Math.sqrt(energy / meterData.length) * 8));
          lastDraw = now;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      recordingRef.current = true;
      setPhase("recording");
      timerRef.current = window.setTimeout(stopRecording, MAX_RECORDING_MS);
    } catch (cause) {
      cleanupCapture();
      const blocked = cause instanceof DOMException && cause.name === "NotAllowedError";
      setError(
        blocked
          ? "Microphone access was blocked. Allow the mic for this site and try again."
          : "I could not start the microphone.",
      );
      setPhase("idle");
    }
  }

  function runSyntheticSample() {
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
  }

  useEffect(() => {
    return () => {
      recordingRef.current = false;
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      processorRef.current?.disconnect();
      sourceRef.current?.disconnect();
      sinkRef.current?.disconnect();
      analyserRef.current?.disconnect();
      streamRef.current?.getTracks().forEach((track) => track.stop());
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
    <main className="mx-auto w-full max-w-xl flex-1 px-5 py-10 sm:py-14">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-ink-soft transition-colors hover:text-cinnabar">
          ← Mandarin HSK
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/characters"
            className="text-sm text-ink-soft transition-colors hover:text-cinnabar"
          >
            Characters
          </Link>
          <span className="eyebrow text-[10px]">tone lab</span>
        </div>
      </div>

      <div className="mt-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none tracking-tight text-ink">Tone lab</h1>
          <p className="mt-2 font-cjk text-sm text-muted">四声练习</p>
        </div>
        <p className="max-w-[13rem] text-right text-xs leading-relaxed text-ink-soft">
          Record one syllable. Audio never leaves this device.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-4 gap-2" role="group" aria-label="Target tone">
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
                  ? "border-cinnabar bg-cinnabar/8 text-ink"
                  : "panel hover:border-gold-soft"
              }`}
            >
              <span className="block font-cjk text-2xl leading-none">{item.char}</span>
              <span className="mt-2 block font-display text-sm text-gold">{item.pinyin}</span>
              <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-muted">
                tone {item.tone}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <ToneReference />
      </div>

      <div className="panel mt-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-display text-4xl leading-none text-ink">{active.pinyin}</div>
            <div className="mt-2 text-sm text-ink-soft">{active.hint}</div>
          </div>
          <div className="font-cjk text-5xl leading-none text-ink/10" aria-hidden="true">
            {active.char}
          </div>
        </div>

        <button
          type="button"
          onClick={phase === "recording" ? stopRecording : startRecording}
          disabled={phase === "analysing"}
          className={`mt-5 w-full rounded-full px-4 py-3 text-sm font-medium text-paper transition-colors disabled:cursor-wait ${
            phase === "recording"
              ? "bg-[#8b3327] hover:bg-cinnabar"
              : "bg-cinnabar hover:bg-[#8b3327]"
          }`}
        >
          {recordLabel}
        </button>

        {phase === "recording" ? (
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-cinnabar transition-[width] duration-75"
                style={{ width: `${Math.round(level * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-[10px] text-muted">
              Input level — say the syllable once
            </p>
          </div>
        ) : null}

        <button
          type="button"
          onClick={runSyntheticSample}
          disabled={busy}
          className="mt-2 w-full rounded-full px-4 py-2 text-xs text-muted transition-colors hover:text-cinnabar disabled:opacity-50"
        >
          No mic? Run a synthetic sample through the analyser
        </button>
      </div>

      {error ? (
        <p className="panel mt-4 border-cinnabar/30 px-4 py-3 text-sm text-[#8f3528]">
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
      ? "bg-jade/12 text-jade"
      : result.grade === "close"
        ? "bg-gold/12 text-[#84601f]"
        : result.grade === "off"
          ? "bg-cinnabar/12 text-[#8f3528]"
          : "bg-ink/5 text-muted";

  return (
    <section className="panel mt-6 p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <div
          className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full ${gradeStyles}`}
        >
          <span className="font-display text-xl font-semibold leading-none">
            {result.grade === "unclear" ? "?" : result.score}
          </span>
          {result.grade !== "unclear" ? (
            <span className="mt-0.5 text-[10px] opacity-70">/ 100</span>
          ) : null}
        </div>
        <div>
          <p className="font-medium leading-snug text-ink">{result.message}</p>
          {result.tips.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5 text-sm text-ink-soft">
              {result.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <ContourPlot assessment={result} />

      <div className="mt-2 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded bg-cinnabar" /> you
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-2 w-4 rounded-sm"
            style={{ background: "rgba(194, 160, 97, 0.28)" }}
          />{" "}
          native range
        </span>
        <span className="ml-auto font-medium text-ink-soft">tone {result.target}</span>
      </div>

      <p className="mt-3 text-xs text-muted">
        {Math.round(result.features.durationMs)} ms of voice · {result.features.voicedFrames} frames ·{" "}
        {result.features.riseSt >= 0 ? "+" : ""}
        {result.features.riseSt.toFixed(1)} st start → end ·{" "}
        {result.features.rangeSt.toFixed(1)} st range
      </p>
    </section>
  );
}

function ContourPlot({ assessment }: { assessment: ToneAssessment }) {
  const { contour, template } = assessment;
  const values = [...contour, ...template];
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const padding = Math.max(1.2, (highest - lowest) * 0.15);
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
    points
      .map(
        (value, index) =>
          `${index === 0 ? "M" : "L"}${pointX(index).toFixed(1)} ${pointY(value).toFixed(1)}`,
      )
      .join(" ");

  const zeroInRange = min <= 0 && max >= 0;
  const halfWidth = 0.7;
  const bandTop = template.map(
    (value, index) => `${pointX(index).toFixed(1)} ${pointY(value + halfWidth).toFixed(1)}`,
  );
  const bandBottom = template
    .map((value, index) => `${pointX(index).toFixed(1)} ${pointY(value - halfWidth).toFixed(1)}`)
    .reverse();
  const bandPath = `M ${bandTop.join(" L ")} L ${bandBottom.join(" L ")} Z`;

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
          className="stroke-line"
          strokeWidth={1}
        />
      ) : null}

      <path d={bandPath} fill="rgba(194, 160, 97, 0.16)" />
      <path
        d={path(contour)}
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-cinnabar"
      />

      <text x={left} y={10} fontSize={9} className="fill-muted">
        higher
      </text>
      <text x={left} y={height - 6} fontSize={9} className="fill-muted">
        lower
      </text>
    </svg>
  );
}
