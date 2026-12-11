import { PitchDetector } from "pitchy";

import type { PitchFrame } from "./analyze";

/** Bring quiet phone recordings up to a workable level before pitch tracking. */
export function normalizePeak(samples: Float32Array, target = 0.9): Float32Array {
  let peak = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = Math.abs(samples[index]);
    if (value > peak) peak = value;
  }

  if (peak === 0) return samples;

  const gain = target / peak;
  const normalized = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index++) {
    normalized[index] = samples[index] * gain;
  }

  return normalized;
}

/**
 * Optional tuning for `extractPitches`. Every field has a default, so callers
 * can keep using the original two-argument form.
 */
export interface PitchOptions {
  /** Analysis window in samples. Default 4096 (~85 ms at 48 kHz). */
  frameSize?: number;
  /** Time between frame starts in milliseconds. Default 10 ms. */
  hopMs?: number;
  /** Frames quieter than this RMS are treated as silence. Default 0.0025. */
  minRms?: number;
  /** Lowest accepted F0. Default 60 Hz. */
  minHz?: number;
  /** Highest accepted F0. Default 600 Hz. */
  maxHz?: number;
  /** Run the fallback when MPM clarity is below this. Default 0.85. */
  fallbackBelow?: number;
  /** YIN aperiodicity that counts as a confident period. Default 0.16. */
  yinThreshold?: number;
  /** Highest YIN aperiodicity accepted when no clear dip is found. Default 0.38. */
  yinMaxAperiodicity?: number;
}

const DEFAULTS: Required<PitchOptions> = {
  frameSize: 4096,
  hopMs: 10,
  minRms: 0.0025,
  minHz: 60,
  maxHz: 600,
  fallbackBelow: 0.85,
  yinThreshold: 0.16,
  yinMaxAperiodicity: 0.38,
};

/** pitchy's MPM key-maximum threshold (K in the paper). */
const MPM_KEY_CLARITY = 0.75;
/** Lowest MPM clarity we will still consider as a candidate. */
const MPM_ACCEPT_CLARITY = 0.5;
/** A pitch change larger than this between consecutive voiced frames is suspect. */
const MAX_FRAME_STEP = 3.5;
/** Forget the previous pitch after this many truly unvoiced frames (~80 ms). */
const VOICED_GAP_RESET = 8;

interface YinPitch {
  hz: number;
  /** 1 - aperiodicity, comparable in meaning to MPM clarity. */
  confidence: number;
}

/**
 * YIN (de Cheveigné & Kawahara) pitch estimate over a single frame.
 *
 * YIN's cumulative mean normalised difference is less prone to octave errors
 * than raw autocorrelation: the first period that drops below `threshold` wins,
 * so a later period multiple (the subharmonic / octave-down mistake) is ignored.
 * When no dip clears the threshold we fall back to the global minimum, but only
 * accept it when the signal is still clearly periodic. Noise has an
 * aperiodicity near 1, so it is rejected instead of being given a guessed pitch.
 */
function detectYin(
  frame: Float32Array,
  sampleRate: number,
  minHz: number,
  maxHz: number,
  threshold: number,
  maxAperiodicity: number,
): YinPitch | null {
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(frame.length - 2, Math.ceil(sampleRate / minHz));
  if (tauMax <= tauMin) return null;

  // Two periods of the lowest accepted pitch give a stable difference function
  // without needing the entire 4096-sample window.
  const windowSize = Math.min(frame.length - tauMax, tauMax * 2);
  if (windowSize < tauMin * 2) return null;

  // Remove the frame's DC offset so a microphone bias does not dominate the
  // difference function. A copy keeps the caller's buffer untouched.
  let mean = 0;
  for (let index = 0; index < frame.length; index++) mean += frame[index];
  mean /= frame.length;

  const centred = new Float32Array(frame.length);
  for (let index = 0; index < frame.length; index++) {
    centred[index] = frame[index] - mean;
  }

  const difference = new Float64Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let index = 0; index < windowSize; index++) {
      const delta = centred[index] - centred[index + tau];
      sum += delta * delta;
    }
    difference[tau] = sum;
  }

  // Cumulative mean normalised difference (equation 8 in the YIN paper).
  const normalised = new Float64Array(tauMax + 1);
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += difference[tau];
    normalised[tau] = running > 0 ? (difference[tau] * tau) / running : 1;
  }

  // Prefer the first dip below the threshold (the true period). Track the global
  // minimum as a fallback for noisy but still periodic voices.
  let dipTau = -1;
  let bestTau = -1;
  let bestValue = Infinity;

  for (let tau = tauMin; tau <= tauMax; tau++) {
    const value = normalised[tau];
    if (value < bestValue) {
      bestValue = value;
      bestTau = tau;
    }
  }

  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (normalised[tau] >= threshold) continue;

    let dip = tau;
    while (dip < tauMax && normalised[dip + 1] < normalised[dip]) dip += 1;
    dipTau = dip;
    break;
  }

  let chosenTau: number;
  if (dipTau !== -1) {
    chosenTau = dipTau;
  } else {
    if (bestTau === -1 || bestValue > maxAperiodicity) return null;
    chosenTau = bestTau;
  }

  const aperiodicity = normalised[chosenTau];
  if (aperiodicity > maxAperiodicity) return null;

  // Parabolic interpolation around the chosen minimum for sub-sample accuracy.
  let refinedTau = chosenTau;
  if (chosenTau > 1 && chosenTau < tauMax) {
    const left = normalised[chosenTau - 1];
    const middle = normalised[chosenTau];
    const right = normalised[chosenTau + 1];
    const denominator = left - 2 * middle + right;

    if (Math.abs(denominator) > 1e-12) {
      const shift = (left - right) / (2 * denominator);
      if (Number.isFinite(shift) && Math.abs(shift) <= 0.5) {
        refinedTau = chosenTau + shift;
      }
    }
  }

  const hz = sampleRate / refinedTau;
  if (!Number.isFinite(hz) || hz < minHz || hz > maxHz) return null;

  return { hz, confidence: Math.max(0, Math.min(1, 1 - aperiodicity)) };
}

interface PitchCandidate {
  hz: number;
  confidence: number;
}

function semitoneDistance(a: number, b: number): number {
  return Math.abs(12 * Math.log2(a / b));
}

/**
 * Combine the two detectors. MPM is the primary vote, but when the two results
 * are an octave apart, the candidate closest to the previous frame wins; a
 * voice cannot jump an octave between 10 ms frames. Without a previous frame,
 * a close call stays with MPM, which does not fall into subharmonics as easily
 * as a raw autocorrelation minimum. YIN replaces MPM only when it is clearly
 * more confident or MPM is unusable.
 */
function chooseCandidate(
  mpm: PitchCandidate | null,
  yin: PitchCandidate | null,
  expectedHz: number | null,
): PitchCandidate | null {
  if (!mpm) {
    if (yin && expectedHz != null && semitoneDistance(yin.hz, expectedHz) > MAX_FRAME_STEP) {
      return null;
    }
    return yin;
  }
  if (!yin) {
    if (expectedHz != null && semitoneDistance(mpm.hz, expectedHz) > MAX_FRAME_STEP) {
      return null;
    }
    return mpm;
  }

  if (expectedHz != null) {
    const mpmStep = semitoneDistance(mpm.hz, expectedHz);
    const yinStep = semitoneDistance(yin.hz, expectedHz);
    const mpmClose = mpmStep <= MAX_FRAME_STEP;
    const yinClose = yinStep <= MAX_FRAME_STEP;

    if (mpmClose !== yinClose) return mpmClose ? mpm : yin;
    if (mpmClose && yinClose) {
      return yin.confidence > mpm.confidence ? yin : mpm;
    }
    // Both candidates disagree with the previous frame by more than a plausible
    // frame-to-frame step, so neither is trustworthy. Leaving this frame
    // unvoiced is safer than jumping to a subharmonic and pulling the following
    // frames with it.
    return null;
  }

  if (semitoneDistance(mpm.hz, yin.hz) <= 2) {
    return yin.confidence > mpm.confidence ? yin : mpm;
  }

  return yin.confidence > mpm.confidence + 0.1 ? yin : mpm;
}

/**
 * MPM sometimes reports a clean frame one octave away from its neighbours.
 * Compare against the local median (a human voice cannot change octave in a few
 * tens of milliseconds) and snap isolated frames back.
 */
function fixOctaveErrors(frames: PitchFrame[], minHz: number, maxHz: number): void {
  const radius = 10;

  for (let index = 0; index < frames.length; index++) {
    const hz = frames[index].hz;
    if (hz == null) continue;

    const neighbours: number[] = [];
    for (
      let other = Math.max(0, index - radius);
      other <= Math.min(frames.length - 1, index + radius);
      other++
    ) {
      if (other === index) continue;
      const neighbour = frames[other].hz;
      if (neighbour != null) neighbours.push(Math.log2(neighbour));
    }

    if (neighbours.length < 3) continue;
    neighbours.sort((a, b) => a - b);
    const median = neighbours[Math.floor(neighbours.length / 2)];
    const medianHz = 2 ** median;

    // A subharmonic can land on 2x, 3x or 4x the true period. Snap to the
    // nearest such multiple only when the result really matches the neighbours;
    // otherwise leave the frame alone.
    let corrected: number | null = null;
    for (const factor of [1 / 4, 1 / 3, 1 / 2, 2, 3, 4]) {
      const candidate = hz * factor;
      if (candidate < minHz || candidate > maxHz) continue;
      if (semitoneDistance(candidate, medianHz) <= 2) {
        corrected = candidate;
        break;
      }
    }

    if (corrected != null) frames[index].hz = corrected;
  }
}

/**
 * Track F0 over a mono recording. Frames without a confident pitch are kept with
 * `hz: null` so the caller can tell silence from a gap inside a syllable.
 *
 * MPM (via pitchy) is the primary detector. When it rejects a frame or reports
 * low clarity, a YIN fallback looks for periodicity on its own. This keeps
 * quiet, breathy, or noisy microphone input usable without inventing a pitch
 * for silence or noise.
 */
export function extractPitches(
  samples: Float32Array,
  sampleRate: number,
  options: PitchOptions = {},
): PitchFrame[] {
  const frameSize = Math.max(32, Math.round(options.frameSize ?? DEFAULTS.frameSize));
  const hopMs = options.hopMs ?? DEFAULTS.hopMs;
  const minRms = options.minRms ?? DEFAULTS.minRms;
  const minHz = options.minHz ?? DEFAULTS.minHz;
  const maxHz = options.maxHz ?? DEFAULTS.maxHz;
  const fallbackBelow = options.fallbackBelow ?? DEFAULTS.fallbackBelow;
  const yinThreshold = options.yinThreshold ?? DEFAULTS.yinThreshold;
  const yinMaxAperiodicity = options.yinMaxAperiodicity ?? DEFAULTS.yinMaxAperiodicity;

  const detector = PitchDetector.forFloat32Array(frameSize);
  detector.clarityThreshold = MPM_KEY_CLARITY;
  detector.minVolumeAbsolute = minRms;

  const hop = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
  const frames: PitchFrame[] = [];

  // A relative floor keeps the fade-out tail and microphone hiss from being
  // treated as voice even after normalizePeak has raised the whole recording.
  let peak = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = Math.abs(samples[index]);
    if (value > peak) peak = value;
  }
  const rmsGate = Math.max(minRms, peak * 0.01);

  let expectedHz: number | null = null;
  let silentRun = 0;

  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    const frame = samples.subarray(start, start + frameSize);

    let energy = 0;
    for (let index = 0; index < frame.length; index++) {
      energy += frame[index] * frame[index];
    }
    const rms = Math.sqrt(energy / frame.length);

    let chosen: PitchCandidate | null = null;

    if (rms >= rmsGate) {
      const [detected, clarity] = detector.findPitch(frame, sampleRate);
      const mpm: PitchCandidate | null =
        detected >= minHz && detected <= maxHz && clarity >= MPM_ACCEPT_CLARITY
          ? { hz: detected, confidence: clarity }
          : null;

      let yin: PitchCandidate | null = null;
      if (mpm == null || clarity < fallbackBelow) {
        const fallback = detectYin(
          frame,
          sampleRate,
          minHz,
          maxHz,
          yinThreshold,
          yinMaxAperiodicity,
        );
        if (fallback) {
          yin = { hz: fallback.hz, confidence: fallback.confidence };
        }
      }

      chosen = chooseCandidate(mpm, yin, expectedHz);
    }

    if (chosen) {
      expectedHz = chosen.hz;
      silentRun = 0;
    } else if (rms < rmsGate) {
      // Only real silence forgets the last pitch. A noisy frame that merely
      // failed the periodicity test must not reset the tracker, or the next
      // wrong octave becomes the new reference.
      silentRun += 1;
      if (silentRun > VOICED_GAP_RESET) expectedHz = null;
    } else {
      silentRun = 0;
    }

    frames.push({ timeMs: (start / sampleRate) * 1000, hz: chosen?.hz ?? null, rms });
  }

  fixOctaveErrors(frames, minHz, maxHz);

  return frames;
}
