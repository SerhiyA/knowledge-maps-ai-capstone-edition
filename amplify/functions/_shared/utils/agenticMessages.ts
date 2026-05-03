import { getAmplifyDataClient } from '../amplifyData';

export type AgenticMessageRole = 'user' | 'assistant' | 'system';
export type AgenticSessionStatus = 'RUNNING' | 'WAITING_FOR_INPUT' | 'COMPLETED' | 'ERROR';

export async function writeMessage(
  sessionId: string,
  role: AgenticMessageRole,
  content: string,
  agentName?: string,
  isInterrupt = false,
): Promise<void> {
  const now = new Date().toISOString();
  await getAmplifyDataClient().models.AgenticMessage.create({
    sessionId,
    role,
    content,
    agentName: agentName ?? null,
    isInterrupt,
    createdAt: now,
    updatedAt: now,
  });
}

export interface UpdateSessionStatusExtra {
  statusMessage?: string;
  resultMapJson?: string;
  resultValidationJson?: string;
  vectorStoreId?: string;
}

export async function updateSessionStatus(
  sessionId: string,
  status: AgenticSessionStatus,
  extra?: UpdateSessionStatusExtra,
): Promise<void> {
  await getAmplifyDataClient().models.AgenticSession.update({
    id: sessionId,
    status,
    ...extra,
  });
}
