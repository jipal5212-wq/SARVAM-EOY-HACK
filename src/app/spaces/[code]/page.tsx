import { SpaceRoom } from "@/components/Spaces/SpaceRoom";

export default async function SpaceRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <SpaceRoom code={code.toUpperCase()} />;
}
