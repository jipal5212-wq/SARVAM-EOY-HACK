import type { Metadata } from "next";
import { SoloWorkspace } from "@/components/Solo/SoloWorkspace";

export const metadata: Metadata = {
  title: "Solo",
  description: "Practice a Codeforces problem in C++20 with GCC 14.1, timed hints, and live voice review.",
};

export default function SoloPage() {
  return <SoloWorkspace />;
}
