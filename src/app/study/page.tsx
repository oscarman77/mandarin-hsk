import type { Metadata } from "next";

import { StudySession } from "@/components/study-session";

export const metadata: Metadata = {
  title: "Study · Mandarin HSK",
  description: "Review HSK 3.0 vocabulary with FSRS spaced repetition.",
};

export default function StudyPage() {
  return <StudySession />;
}
