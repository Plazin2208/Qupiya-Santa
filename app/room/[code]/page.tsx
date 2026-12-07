import { Suspense } from 'react';
import RoomClient from './RoomClient';

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center text-sm text-neutral-500">
          Загружаем комнату...
        </div>
      }
    >
      <RoomClient code={code} />
    </Suspense>
  );
}