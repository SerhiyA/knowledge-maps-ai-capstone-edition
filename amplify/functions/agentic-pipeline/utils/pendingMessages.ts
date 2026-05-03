import { getAmplifyDataClient } from '../../_shared/amplifyData';

export async function fetchPendingUserMessages(sessionId: string, afterTimestamp: string): Promise<string[]> {
  const { data: messages } = await getAmplifyDataClient().models.AgenticMessage.listAgenticMessageBySessionIdAndCreatedAt({
    sessionId,
    createdAt: { gt: afterTimestamp },
  }, {
    filter: { role: { eq: 'user' } },
  });

  return (messages || []).map((m) => m.content);
}
