import toneTemplates from "../../content/tone-templates.json";

export type ToneNumber = 1 | 2 | 3 | 4;

export type ToneGrade = "good" | "close" | "off" | "unclear";

/** One analysis frame of the recording. `hz` is null when no clear pitch was found. */
export interface PitchFrame {
  timeMs: number;
  hz: number | null;
  rms: number;
}

/** A trimmed, smoothed run of voiced pitch, in semitones above an arbitrary reference. */
export interface Contour {
  values: number[];
  durationMs: number;
  voicedFrames: number;
}

export interface ToneFeatures {
  startSt: number;
  endSt: number;
  minSt: number;
  maxSt: number;
  minAt: number;
  maxAt: number;
  riseSt: number;
  rangeSt: number;
  flatnessSt: number;
  durationMs: number;
  voicedFrames: number;
}

export interface ToneAssessment {
  target: ToneNumber;
  score: number;
  grade: ToneGrade;
  message: string;
  tips: string[];
  /** Normalised learner contour, `CONTOUR_POINTS` long. */
  contour: number[];
  /** Normalised canonical contour for the target tone. */
  template: number[];
  features: ToneFeatures;
}

export const CONTOUR_POINTS = 48;

const REFERENCE_HZ = 100;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function stdDev(values: number[]): number {
  if (values.length === 0) return 0;
  const avg = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - avg) ** 2)));
}

function centre(values: number[]): number[] {
  const mid = median(values);
  return values.map((value) => value - mid);
}

function resample(values: number[], size: number): number[] {
  if (values.length === 0) return Array<number>(size).fill(0);
  if (values.length === 1) return Array<number>(size).fill(values[0]);

  const out: number[] = [];
  for (let i = 0; i < size; i++) {
    const position = (i / (size - 1)) * (values.length - 1);
    const lower = Math.floor(position);
    const upper = Math.min(values.length - 1, Math.ceil(position));
    const fraction = position - lower;
    out.push(values[lower] * (1 - fraction) + values[upper] * fraction);
  }
  return out;
}

function medianFilter(values: number[], window: number): number[] {
  const half = Math.floor(window / 2);
  return values.map((_, index) => {
    const slice = values.slice(Math.max(0, index - half), Math.min(values.length, index + half + 1));
    return median(slice);
  });
}

function toSemitones(hz: number): number {
  return 12 * Math.log2(hz / REFERENCE_HZ);
}

const NATIVE_TEMPLATES = toneTemplates.templates as Record<string, number[]>;

/**
 * Pitch shape for a tone, sampled at `x` from 0 to 1. The shapes come from
 * native-syllable recordings (audio-cmn), not from an idealized diagram; the
 * absolute pitch level is removed before comparison.
 */
export function toneTemplateAt(target: ToneNumber, x: number): number {
  const template = NATIVE_TEMPLATES[String(target)];
  if (!template || template.length === 0) return 0;

  const position = Math.min(1, Math.max(0, x)) * (template.length - 1);
  const lower = Math.floor(position);
  const upper = Math.min(template.length - 1, Math.ceil(position));
  const fraction = position - lower;

  return template[lower] * (1 - fraction) + template[upper] * fraction;
}

function templateFor(target: ToneNumber): number[] {
  return Array.from({ length: CONTOUR_POINTS }, (_, index) =>
    toneTemplateAt(target, index / (CONTOUR_POINTS - 1)),
  );
}

/** MPM occasionally jumps a whole octave on a noisy frame; snap it back. */
function fixOctaveJumps(values: number[]): number[] {
  const fixed = [...values];

  for (let index = 1; index < fixed.length; index++) {
    const difference = fixed[index] - fixed[index - 1];
    if (difference > 7) fixed[index] -= 12;
    else if (difference < -7) fixed[index] += 12;
  }

  return fixed;
}

/** Keep the longest voiced run, tolerating brief dropouts inside a syllable. */
export function framesToContour(frames: PitchFrame[]): Contour | null {
  if (frames.length === 0) return null;

  let best: number[] = [];
  let run: number[] = [];
  let gap = 0;

  const flush = () => {
    if (run.length > best.length) best = run;
    run = [];
    gap = 0;
  };

  for (let index = 0; index < frames.length; index++) {
    if (frames[index].hz != null) {
      run.push(index);
      gap = 0;
    } else if (run.length > 0) {
      gap += 1;
      if (gap > 4) flush();
    }
  }
  flush();

  if (best.length < 6) return null;

  const first = frames[best[0]];
  const last = frames[best[best.length - 1]];
  const span = Math.max(1, last.timeMs - first.timeMs);

  // Drop the onset (nasal, breath, click) and the final decay; a tone is judged
  // on the vowel nucleus, which is also what the native templates use.
  const trimStart = Math.min(80, span * 0.15);
  const trimEnd = Math.min(50, span * 0.1);

  let kept = best.filter((index) => {
    const time = frames[index].timeMs;
    return time >= first.timeMs + trimStart && time <= last.timeMs - trimEnd;
  });
  if (kept.length < 6) kept = best;

  const startFrame = frames[kept[0]];
  const endFrame = frames[kept[kept.length - 1]];
  const semitones = fixOctaveJumps(
    kept.map((index) => toSemitones(frames[index].hz as number)),
  );
  const smoothed = medianFilter(semitones, 3);

  return {
    values: smoothed,
    durationMs: Math.max(1, endFrame.timeMs - startFrame.timeMs),
    voicedFrames: kept.length,
  };
}

function computeFeatures(curve: number[], contour: Contour): ToneFeatures {
  const length = curve.length;
  const edge = Math.max(1, Math.round(length * 0.15));
  const startSt = mean(curve.slice(0, edge));
  const endSt = mean(curve.slice(length - edge));

  let minSt = Infinity;
  let maxSt = -Infinity;
  let minAt = 0;
  let maxAt = 0;

  curve.forEach((value, index) => {
    const position = length === 1 ? 0 : index / (length - 1);
    if (value < minSt) {
      minSt = value;
      minAt = position;
    }
    if (value > maxSt) {
      maxSt = value;
      maxAt = position;
    }
  });

  return {
    startSt,
    endSt,
    minSt,
    maxSt,
    minAt,
    maxAt,
    riseSt: endSt - startSt,
    rangeSt: maxSt - minSt,
    flatnessSt: stdDev(curve),
    durationMs: contour.durationMs,
    voicedFrames: contour.voicedFrames,
  };
}

function feedbackFor(
  target: ToneNumber,
  features: ToneFeatures,
  score: number,
): { message: string; tips: string[] } {
  const tips: string[] = [];

  switch (target) {
    case 1: {
      if (Math.abs(features.riseSt) < 0.9 && features.rangeSt < 1.5) {
        return { message: "Steady and level — that is tone 1.", tips: ["Keep this shape and speed."] };
      }
      if (features.riseSt > 0.9) {
        tips.push("Start and finish at the same height.");
        return { message: "Your pitch rose through the syllable; tone 1 stays level.", tips };
      }
      if (features.riseSt < -0.9) {
        tips.push("Hold the high pitch — do not let it drop at the end.");
        return { message: "Your pitch fell through the syllable; tone 1 stays level.", tips };
      }
      tips.push("Aim for less than one semitone of movement.");
      return { message: "Close — but tone 1 should be flatter.", tips };
    }

    case 2: {
      if (features.riseSt < -0.4) {
        tips.push("Think of a question: start low and climb.");
        return { message: "Your pitch fell, which sounds like tone 4. Tone 2 rises.", tips };
      }
      if (features.riseSt < 0.5) {
        tips.push("Start around your middle pitch and finish clearly higher.");
        return { message: "Your contour was flat; tone 2 needs a clear rise.", tips };
      }
      if (features.maxAt < 0.55) {
        tips.push("Do not peak early — keep climbing to the final part of the syllable.");
        return { message: "You rose too early, then levelled off.", tips };
      }
      if (score < 78) {
        tips.push("Make the climb a little stronger and smoother.");
        return { message: "Rising, but the climb could be stronger.", tips };
      }
      return { message: "Clear rise — that is tone 2.", tips: ["Keep the climb smooth to the end."] };
    }

    case 3: {
      const dip = features.startSt - features.minSt;
      const riseAfterDip = features.endSt - features.minSt;

      if (features.minAt > 0.8) {
        tips.push("The low point should come around the middle, not at the very end.");
        return { message: "The dip came too late in the syllable.", tips };
      }
      if (dip < 0.6) {
        tips.push("Let the pitch fall well below your starting height first.");
        return { message: "No real dip — tone 3 falls low in the middle before rising.", tips };
      }
      if (riseAfterDip < 0.7) {
        tips.push("After the low point, bring the pitch back up.");
        return { message: "You dipped but did not come back up.", tips };
      }
      if (score < 78) {
        tips.push("Drop a little deeper, then rise a little higher.");
        return { message: "Good dip — make the rise a little clearer.", tips };
      }
      return { message: "Dip and rise — that is tone 3.", tips: ["In fast speech this often flattens; keep the full shape when practising."] };
    }

    case 4: {
      if (features.riseSt > 0.4) {
        tips.push("Start high and fall; do not climb.");
        return { message: "Your pitch rose; tone 4 falls from high to low.", tips };
      }
      if (features.riseSt > -0.8) {
        tips.push("Make the drop steeper and start from a higher pitch.");
        return { message: "Too flat — tone 4 needs a sharp fall.", tips };
      }
      if (features.maxAt > 0.55) {
        tips.push("Begin at your highest point so the fall has room.");
        return { message: "You started too low, so the fall had nowhere to go.", tips };
      }
      if (score < 78) {
        tips.push("Aim for a straight, confident drop.");
        return { message: "Falling, but it could be sharper.", tips };
      }
      return { message: "Sharp fall — that is tone 4.", tips: ["Keep the fall straight rather than curved."] };
    }
  }
}

/**
 * Shape similarity alone is generous to a syllable with the wrong direction,
 * so scale it down when the target's defining movement is missing.
 */
function directionPenalty(target: ToneNumber, features: ToneFeatures): number {
  switch (target) {
    case 1:
      if (Math.abs(features.riseSt) > 1) return 0.6;
      return features.rangeSt > 2 ? 0.75 : 1;
    case 2:
      if (features.riseSt < 0) return 0.45;
      return features.riseSt < 0.3 ? 0.55 : 1;
    case 3: {
      const dip = features.startSt - features.minSt;
      const riseAfterDip = features.endSt - features.minSt;
      let penalty = 1;
      if (dip < 0.5) penalty *= 0.55;
      if (riseAfterDip < 0.6) penalty *= 0.7;
      return penalty;
    }
    case 4:
      if (features.riseSt > 0) return 0.45;
      return features.riseSt > -0.6 ? 0.55 : 1;
  }
}

export function analyseContour(contour: Contour, target: ToneNumber): ToneAssessment {
  const curve = resample(centre(contour.values), CONTOUR_POINTS);
  const template = resample(centre(templateFor(target)), CONTOUR_POINTS);
  const features = computeFeatures(curve, contour);

  if (contour.voicedFrames < 10 || contour.durationMs < 160) {
    return {
      target,
      score: 0,
      grade: "unclear",
      message: "I could not hear enough voice. Hold the vowel for about a third of a second and try again.",
      tips: [],
      contour: curve,
      template,
      features,
    };
  }

  if (features.rangeSt > 16) {
    return {
      target,
      score: 0,
      grade: "unclear",
      message: "The pitch jumped around too much to score. Try one steady syllable, away from background noise.",
      tips: [],
      contour: curve,
      template,
      features,
    };
  }

  const rmse = Math.sqrt(
    curve.reduce((sum, value, index) => sum + (value - template[index]) ** 2, 0) / curve.length,
  );
  const similarity = Math.exp(-rmse / 2.2);
  const score = Math.max(
    0,
    Math.min(100, Math.round(100 * similarity * directionPenalty(target, features))),
  );

  const { message, tips } = feedbackFor(target, features, score);
  const grade: ToneGrade = score >= 78 ? "good" : score >= 55 ? "close" : "off";

  return { target, score, grade, message, tips, contour: curve, template, features };
}
