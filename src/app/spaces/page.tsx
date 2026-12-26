import type { Metadata } from "next";
import { SpacesHub } from "@/components/Spaces/SpacesHub";

export const metadata: Metadata = {
  title: "Spaces",
  description: "Create or join a live Codeforces practice room for up to five friends.",
};

export default function SpacesPage() {
  return <SpacesHub />;
}
