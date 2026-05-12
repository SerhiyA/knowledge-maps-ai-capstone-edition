import { describe, it, expect, vi, beforeEach } from 'vitest';

const writeMessageMock = vi.fn();
vi.mock('../../../_shared/utils/agenticMessages', () => ({
  writeMessage: (...args: any[]) => writeMessageMock(...args),
}));

import { writeStartupProgress } from '../startupProgress';

describe('writeStartupProgress', () => {
  beforeEach(() => writeMessageMock.mockReset());

  it('writes a single "Starting analysis" message when no sources are attached', async () => {
    await writeStartupProgress('sess-1', { hasAssets: false });
    expect(writeMessageMock).toHaveBeenCalledTimes(1);
    expect(writeMessageMock).toHaveBeenCalledWith(
      'sess-1',
      'assistant',
      'Starting analysis...',
      'Pipeline',
    );
  });

  it('also writes an "Indexing your sources" message when assets are attached', async () => {
    await writeStartupProgress('sess-2', { hasAssets: true });
    expect(writeMessageMock).toHaveBeenCalledTimes(2);
    expect(writeMessageMock.mock.calls[0]).toEqual([
      'sess-2',
      'assistant',
      'Starting analysis...',
      'Pipeline',
    ]);
    expect(writeMessageMock.mock.calls[1][0]).toBe('sess-2');
    expect(writeMessageMock.mock.calls[1][1]).toBe('assistant');
    expect(writeMessageMock.mock.calls[1][2]).toMatch(/indexing your sources/i);
    expect(writeMessageMock.mock.calls[1][3]).toBe('Pipeline');
  });

  it('emits messages in order (Starting before Indexing) so the chat reads chronologically', async () => {
    let order = 0;
    const callOrder: Array<{ content: string; at: number }> = [];
    writeMessageMock.mockImplementation(async (_s: string, _r: string, content: string) => {
      callOrder.push({ content, at: ++order });
    });

    await writeStartupProgress('sess-3', { hasAssets: true });
    expect(callOrder[0].content).toBe('Starting analysis...');
    expect(callOrder[1].content).toMatch(/indexing your sources/i);
    expect(callOrder[0].at).toBeLessThan(callOrder[1].at);
  });
});
