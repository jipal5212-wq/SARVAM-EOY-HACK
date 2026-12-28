import type { Metadata } from "next";
import { ContestRoom } from "@/components/Contests/ContestRoom";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Contest ${code.toUpperCase()}`,
    robots: { index: false, follow: false },
  };
}

export default async function ContestRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <ContestRoom code={code.toUpperCase()} />;
}
