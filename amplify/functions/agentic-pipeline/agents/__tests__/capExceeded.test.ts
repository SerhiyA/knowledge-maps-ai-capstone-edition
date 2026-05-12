import { describe, it, expect, vi } from 'vitest';

const writeMessageMock = vi.fn(
  async (_sessionId: string, _role: string, _content: string, _agent?: string) => {},
);
vi.mock('../../../_shared/utils/agenticMessages', () => ({
  writeMessage: (sessionId: string, role: string, content: string, agent?: string) =>
    writeMessageMock(sessionId, role, content, agent),
}));

import { capExceededNode } from '../capExceeded';

describe('capExceededNode', () => {
  it('on PATCH: writes an "accepting current map" message and does NOT set error', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-1',
      validationResult: { verdict: 'PATCH', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeFalsy();
    expect(writeMessageMock).toHaveBeenCalledTimes(1);
    const [sessionId, role, content, agent] = writeMessageMock.mock.calls[0];
    expect(sessionId).toBe('sess-1');
    expect(role).toBe('assistant');
    expect(content).toMatch(/accept|current map|best result/i);
    expect(agent).toBe('Pipeline');
  });

  it('on REJECT_STRUCTURAL: writes a "did not converge" message and sets error so finalizeSession surfaces it', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-2',
      validationResult: { verdict: 'REJECT_STRUCTURAL', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeTruthy();
    expect(writeMessageMock).toHaveBeenCalledTimes(1);
    expect(writeMessageMock.mock.calls[0][2]).toMatch(/did not converge|stopped|failed/i);
  });

  it('on REJECT_QUALITY: same error treatment as REJECT_STRUCTURAL', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-3',
      validationResult: { verdict: 'REJECT_QUALITY', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeTruthy();
  });
});
