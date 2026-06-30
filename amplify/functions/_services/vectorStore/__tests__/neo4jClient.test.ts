import { describe, it, expect, vi, beforeEach } from 'vitest';

const runMock = vi.fn();
const sessionMock = { run: runMock, close: vi.fn() };
const driverMock = { session: vi.fn(() => sessionMock), close: vi.fn() };
vi.mock('neo4j-driver', () => ({
  default: { driver: vi.fn(() => driverMock), auth: { basic: vi.fn((u, p) => ({ u, p })) } },
}));

describe('neo4jClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEO4J_URI = 'neo4j+s://test';
    process.env.NEO4J_USERNAME = 'neo4j';
    process.env.NEO4J_PASSWORD = 'pw';
  });

  it('runWrite executes cypher in a session and closes it', async () => {
    runMock.mockResolvedValue({ records: [] });
    const { runWrite } = await import('../implementations/neo4jClient');
    await runWrite('CREATE (n)', { a: 1 });
    expect(runMock).toHaveBeenCalledWith('CREATE (n)', { a: 1 });
    expect(sessionMock.close).toHaveBeenCalled();
  });
});
