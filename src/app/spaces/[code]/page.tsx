import type { Metadata } from "next";
import { SpaceRoom } from "@/components/Spaces/SpaceRoom";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Space ${code.toUpperCase()}`,
    robots: { index: false, follow: false },
  };
}

export default async function SpaceRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <SpaceRoom code={code.toUpperCase()} />;
}
