import type { Metadata } from "next";
import { ContestsHub } from "@/components/Contests/ContestsHub";

export const metadata: Metadata = {
  title: "Make Contest",
  description: "Host or join a private Codeforces contest with a synced clock and up to ten contestants.",
};

export default function ContestsPage() {
  return <ContestsHub />;
}
