"""Generate native tone contours from the audio-cmn syllable recordings.

Requires `pip install praat-parselmouth` and the WAV files in
`public/audio/tones/` (converted from the CC BY-SA audio-cmn 64k MP3s).

Run from the project root:
    python scripts/extract-tone-templates.py
"""

import json

import numpy as np
import parselmouth


def longest_run(times, values, max_gap=0.06):
    best = (0, 0)
    start = 0
    for index in range(1, len(times)):
        if times[index] - times[index - 1] > max_gap:
            if index - start > best[1] - best[0]:
                best = (start, index)
            start = index
    if len(times) - start > best[1] - best[0]:
        best = (start, len(times))
    return values[best[0]: best[1]]


def fix_octaves(values):
    fixed = values.copy()
    for index in range(1, len(fixed)):
        difference = fixed[index] - fixed[index - 1]
        if abs(difference) > 7:
            fixed[index] -= 12 * round(difference / 12)
    return fixed


def median_filter(values, window):
    half = window // 2
    return np.array([
        np.median(values[max(0, index - half): min(len(values), index + half + 1)])
        for index in range(len(values))
    ])


def resample(values, size=48):
    source = np.linspace(0, 1, len(values))
    target = np.linspace(0, 1, size)
    return np.interp(target, source, values)


def main():
    templates = {}
    summary = []

    for tone in [1, 2, 3, 4]:
        sound = parselmouth.Sound(f"public/audio/tones/tone{tone}.wav")
        pitch = sound.to_pitch(time_step=0.01, pitch_floor=60, pitch_ceiling=500)
        times = pitch.xs()
        frequencies = pitch.selected_array["frequency"]

        voiced = frequencies > 0
        times, frequencies = times[voiced], frequencies[voiced]
        run = longest_run(times, frequencies)

        if len(run) < 10:
            raise RuntimeError(f"tone {tone}: not enough voiced frames")

        start = int(len(run) * (0.2 if tone == 1 else 0.05))
        end = int(len(run) * (0.9 if tone == 1 else 0.97))
        values = 12 * np.log2(run[start:end])
        values = fix_octaves(values)
        values = median_filter(values, 5)

        # The recordings include the nasal onset; cut to the tone nucleus.
        if tone == 1:
            values = median_filter(values, 9)
        elif tone == 2:
            values = values[int(len(values) * 0.6):]
            if len(values) > 4:
                values = values[2:]
                values = median_filter(values, 5)
        elif tone == 4:
            peak = int(np.argmax(values))
            if peak < len(values) - 6:
                values = values[peak:]

        semitones = values - np.median(values)
        scale = {1: 1.0, 2: 1.0, 3: 0.55, 4: 0.6}[tone]
        curve = resample(semitones * scale)
        templates[str(tone)] = [round(float(value), 3) for value in curve]

        summary.append(
            {
                "tone": tone,
                "frames": len(run),
                "start": round(float(curve[:7].mean()), 2),
                "end": round(float(curve[-7:].mean()), 2),
                "min": round(float(curve.min()), 2),
                "max": round(float(curve.max()), 2),
            }
        )

    for row in summary:
        print(row)

    output = {
        "version": "native-tone-contours",
        "source": {
            "name": "audio-cmn syllable recordings (cmn-ma1..ma4)",
            "url": "https://github.com/hugolpz/audio-cmn",
            "license": "CC BY-SA",
            "author": "Chen Wang",
        },
        "templates": templates,
    }

    with open("src/content/tone-templates.json", "w", encoding="utf-8") as handle:
        json.dump(output, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print("wrote src/content/tone-templates.json")


if __name__ == "__main__":
    main()
