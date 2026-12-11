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
 * 4096 samples is ~85 ms at 48 kHz. That is long enough for MPM to lock onto a
 * low male voice (more periods) while still tracking a single syllable. The
 * detector is stateful, so build one per recording.
 */
const FRAME_SIZE = 4096;
const HOP_MS = 10;
const MIN_RMS = 0.0025;
const MIN_HZ = 60;
const MAX_HZ = 600;
const MIN_CLARITY = 0.75;

/**
 * Track F0 over a mono recording. Frames without a confident pitch are kept with
 * `hz: null` so the caller can tell silence from a gap inside a syllable.
 */
export function extractPitches(samples: Float32Array, sampleRate: number): PitchFrame[] {  const detector = PitchDetector.forFloat32Array(FRAME_SIZE);
  detector.clarityThreshold = MIN_CLARITY;
  detector.minVolumeAbsolute = MIN_RMS;

  const hop = Math.max(1, Math.round((sampleRate * HOP_MS) / 1000));
  const frames: PitchFrame[] = [];

  for (let start = 0; start + FRAME_SIZE <= samples.length; start += hop) {
    const frame = samples.subarray(start, start + FRAME_SIZE);

    let energy = 0;
    for (let index = 0; index < frame.length; index++) {
      energy += frame[index] * frame[index];
    }
    const rms = Math.sqrt(energy / frame.length);

    let hz: number | null = null;
    if (rms >= MIN_RMS) {
      const [detected, clarity] = detector.findPitch(frame, sampleRate);
      if (detected >= MIN_HZ && detected <= MAX_HZ && clarity >= MIN_CLARITY) {
        hz = detected;
      }
    }

    frames.push({ timeMs: (start / sampleRate) * 1000, hz, rms });
  }

  return frames;
}
