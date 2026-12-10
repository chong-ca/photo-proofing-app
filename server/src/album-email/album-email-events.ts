import type { Album, Prisma } from '../generated/prisma/client.js';

const EVENT_TTL = 12 * 60 * 60_000;

type GuestEvent =
  | { kind: 'REOPENED'; referenceAt: Date }
  | { kind: 'REPLY'; replyId: string; chooserId: string };

export async function enqueueAlbumEmail(
  tx: Prisma.TransactionClient,
  album: Pick<Album, 'id' | 'title'>,
  event: GuestEvent,
  now: Date,
): Promise<void> {
  const subscriptions = await tx.albumEmailSubscription.findMany({
    where: {
      albumId: album.id,
      confirmedAt: { not: null },
      ...(event.kind === 'REPLY' ? { chooserId: event.chooserId } : {}),
    },
    select: { id: true },
  });
  if (!subscriptions.length) return;
  const eventKey = event.kind === 'REPLY' ? event.replyId : event.referenceAt.toISOString();
  await tx.albumEmailJob.createMany({
    data: subscriptions.map(({ id }) => ({
      subscriptionId: id,
      albumTitle: album.title,
      kind: event.kind,
      dedupeKey: `${id}:${event.kind}:${eventKey}`,
      ...(event.kind === 'REPLY' ? { replyId: event.replyId } : { referenceAt: event.referenceAt }),
      createdAt: now,
      nextAttemptAt: now,
      expiresAt: new Date(now.getTime() + EVENT_TTL),
    })),
    skipDuplicates: true,
  });
}
