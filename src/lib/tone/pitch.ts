import { YIN } from "pitchfinder";

import type { PitchFrame } from "./analyze";

/** YIN only uses half of the buffer, so 4096 gives it a 2048-sample window (~43 ms at 48 kHz). */
const FRAME_SIZE = 4096;
const HOP_MS = 10;
const MIN_RMS = 0.008;
const MIN_HZ = 60;
const MAX_HZ = 500;

/**
 * Track F0 over a mono recording. Frames without a confident pitch are kept with
 * `hz: null` so the caller can tell silence from a gap inside a syllable.
 */
export function extractPitches(samples: Float32Array, sampleRate: number): PitchFrame[] {
  const detect = YIN({ sampleRate, threshold: 0.15, probabilityThreshold: 0.1 });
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
      const detected = detect(frame);
      if (detected != null && detected >= MIN_HZ && detected <= MAX_HZ) {
        hz = detected;
      }
    }

    frames.push({ timeMs: (start / sampleRate) * 1000, hz, rms });
  }

  return frames;
}
