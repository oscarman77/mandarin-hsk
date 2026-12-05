import type { Metadata } from "next";

import { ToneLab } from "@/components/tone-lab";

export const metadata: Metadata = {
  title: "Tone lab · Mandarin HSK",
  description: "Record one syllable and compare its pitch contour with the ideal Mandarin tone.",
};

export default function TonePage() {
  return <ToneLab />;
}
