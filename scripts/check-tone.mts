import {
  analyseContour,
  framesToContour,
  toneTemplateAt,
  type Contour,
  type ToneNumber,
} from "../src/lib/tone/analyze";
import { extractPitches } from "../src/lib/tone/pitch";

const SHAPES: Record<string, (x: number) => number> = {
  flat: () => 0,
  rising: (x) => -1 + 2 * x,
  dipping: (x) => (x < 0.45 ? -2 * (x / 0.45) : -2 + 2.6 * ((x - 0.45) / 0.55)),
  falling: (x) => 1.6 - 3.2 * x,
};

function makeContour(shape: (x: number) => number, points = 40): Contour {
  const values = Array.from({ length: points }, (_, index) => {
    const x = index / (points - 1);
    return shape(x) + Math.sin(index * 1.9) * 0.12;
  });
  return { values, durationMs: 620, voicedFrames: 55 };
}

const targets: ToneNumber[] = [1, 2, 3, 4];
console.log("shape".padEnd(11) + targets.map((tone) => `tone ${tone}`.padEnd(8)).join(""));

for (const [name, shape] of Object.entries(SHAPES)) {
  const row = targets.map((tone) => String(analyseContour(makeContour(shape), tone).score).padEnd(8));
  console.log(name.padEnd(11) + row.join(""));
}

const short = analyseContour({ values: [0, 0, 0], durationMs: 60, voicedFrames: 4 }, 1);
console.log("\nshort clip:", short.grade, "—", short.message);

// Full chain: synthesise audio, track F0, trim, assess.
function synth(
  target: ToneNumber,
  {
    sampleRate = 48_000,
    baseHz = 155,
    amplitude = 0.32,
    noise = 0,
  }: { sampleRate?: number; baseHz?: number; amplitude?: number; noise?: number } = {},
): Float32Array {
  const length = Math.floor(1.1 * sampleRate);
  const samples = new Float32Array(length);
  let phase = 0;

  for (let index = 0; index < length; index++) {
    const t = index / length;
    const hz = baseHz * 2 ** (toneTemplateAt(target, t) / 12);
    phase += (2 * Math.PI * hz) / sampleRate;
    const envelope = Math.min(1, t / 0.06, (1 - t) / 0.12);
    const noiseValue = noise > 0 ? (Math.random() * 2 - 1) * noise : 0;
    samples[index] =
      envelope * (amplitude * Math.sin(phase) + amplitude * 0.3 * Math.sin(phase * 2)) +
      noiseValue;
  }
  return samples;
}

console.log("\nsynthetic audio through MPM (pitchy):");
for (const tone of targets) {
  const frames = extractPitches(synth(tone), 48_000);
  const contour = framesToContour(frames);
  if (!contour) {
    console.log(`tone ${tone}: no contour`);
    continue;
  }
  const result = analyseContour(contour, tone);
  console.log(
    `tone ${tone}: score ${result.score} (${result.grade}), ${Math.round(contour.durationMs)} ms, ${contour.voicedFrames} frames, ${result.features.rangeSt.toFixed(1)} st range — ${result.message}`,
  );
}

console.log("\nquiet low voice (105 Hz, low level, noise):");
for (const tone of targets) {
  const frames = extractPitches(
    synth(tone, { baseHz: 105, amplitude: 0.05, noise: 0.008 }),
    48_000,
  );
  const contour = framesToContour(frames);
  if (!contour) {
    console.log(`tone ${tone}: no contour`);
    continue;
  }
  const result = analyseContour(contour, tone);
  console.log(
    `tone ${tone}: score ${result.score} (${result.grade}), ${Math.round(contour.durationMs)} ms, ${contour.voicedFrames} frames, ${result.features.rangeSt.toFixed(1)} st range — ${result.message}`,
  );
}
