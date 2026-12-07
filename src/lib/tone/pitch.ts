import { PitchDetector } from "pitchy";

import type { PitchFrame } from "./analyze";

/**
 * 2048 samples is ~43 ms at 48 kHz and gives MPM enough periods for a low male
 * voice. The detector is stateful, so build one per recording.
 */
const FRAME_SIZE = 2048;
const HOP_MS = 10;
const MIN_RMS = 0.008;
const MIN_HZ = 60;
const MAX_HZ = 500;
const MIN_CLARITY = 0.85;

/**
 * Track F0 over a mono recording. Frames without a confident pitch are kept with
 * `hz: null` so the caller can tell silence from a gap inside a syllable.
 */
export function extractPitches(samples: Float32Array, sampleRate: number): PitchFrame[] {
  const detector = PitchDetector.forFloat32Array(FRAME_SIZE);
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
      if (
        detected >= MIN_HZ &&
        detected <= MAX_HZ &&
        clarity >= MIN_CLARITY
      ) {
        hz = detected;
      }
    }

    frames.push({ timeMs: (start / sampleRate) * 1000, hz, rms });
  }

  return frames;
}
