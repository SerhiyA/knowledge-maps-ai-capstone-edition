// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { AgenticPipelineService } from '.././AgenticPipeline.service';

describe('AgenticPipelineService.startMapGeneration (ragMode)', () => {
  it('forwards ragMode: GRAPH when provided', async () => {
    const startAgenticPipeline = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { startAgenticPipeline } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.startMapGeneration({
      sessionId: 's1',
      topic: 'ML Fundamentals',
      courseId: 'c1',
      ragMode: 'GRAPH',
    });

    expect(startAgenticPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ ragMode: 'GRAPH' }),
    );
  });

  it('forwards ragMode: VECTOR when provided', async () => {
    const startAgenticPipeline = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { startAgenticPipeline } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.startMapGeneration({
      sessionId: 's1',
      topic: 'ML Fundamentals',
      courseId: 'c1',
      ragMode: 'VECTOR',
    });

    expect(startAgenticPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ ragMode: 'VECTOR' }),
    );
  });

  it('defaults ragMode to null when not provided', async () => {
    const startAgenticPipeline = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { startAgenticPipeline } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.startMapGeneration({
      sessionId: 's1',
      topic: 'ML Fundamentals',
      courseId: 'c1',
    });

    expect(startAgenticPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ ragMode: null }),
    );
  });
});

describe('AgenticPipelineService.reviseMap', () => {
  it('calls reviseAgenticMap mutation with the input args', async () => {
    const reviseAgenticMap = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { reviseAgenticMap } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.reviseMap({
      sessionId: 's1',
      courseId: 'c1',
      instruction: 'add a node X',
      parentConceptKey: null,
      compositeMapId: 'cm1',
    });

    expect(reviseAgenticMap).toHaveBeenCalledWith({
      sessionId: 's1',
      courseId: 'c1',
      instruction: 'add a node X',
      mapId: null,
      parentConceptKey: null,
      compositeMapId: 'cm1',
    });
  });

  it('forwards mapId when provided (saved-map revision)', async () => {
    const reviseAgenticMap = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { reviseAgenticMap } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.reviseMap({
      sessionId: 's1',
      courseId: 'c1',
      instruction: 'rename root',
      mapId: 'map-123',
    });

    expect(reviseAgenticMap).toHaveBeenCalledWith(expect.objectContaining({
      mapId: 'map-123',
    }));
  });
});

describe('AgenticPipelineService.createSession', () => {
  it('writes parentConceptKey and compositeMapId to the new session row', async () => {
    const create = vi.fn(async () => ({ data: { id: 'new-session' } }));
    const fakeClient = { models: { AgenticSession: { create } } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.createSession({
      threadId: 't1',
      userId: 'u1',
      courseId: 'c1',
      parentConceptKey: 'algorithms',
      compositeMapId: 'cm-9',
    });

    expect(create).toHaveBeenCalledTimes(1);
    const arg = (create.mock.calls as any)[0][0];
    expect(arg.parentConceptKey).toBe('algorithms');
    expect(arg.compositeMapId).toBe('cm-9');
    expect(arg.courseId).toBe('c1');
  });

  it('writes parentConceptKey=null and compositeMapId=null for a root-map session', async () => {
    const create = vi.fn(async () => ({ data: { id: 'new-session' } }));
    const fakeClient = { models: { AgenticSession: { create } } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.createSession({
      threadId: 't1',
      userId: 'u1',
      courseId: 'c1',
    });

    const arg = (create.mock.calls as any)[0][0];
    expect(arg.parentConceptKey).toBeNull();
    expect(arg.compositeMapId).toBeNull();
  });
});

describe('AgenticPipelineService.findActiveSessionForCourse', () => {
  it('returns null when no sessions exist', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({ data: [], nextToken: null }));
    const fakeClient = {
      models: { AgenticSession: { listAgenticSessionByCourseId } },
    } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result).toBeNull();
  });

  describe('parentConceptKey filtering (data-loss guard)', () => {
    it('on root-map context, ignores sessions that have a parentConceptKey set', async () => {
      const listAgenticSessionByCourseId = vi.fn(async () => ({
        data: [
          { id: 's-child', status: 'COMPLETED', consumed: false, parentConceptKey: 'algorithms', createdAt: '2026-05-09T12:00:00Z', resultMapJson: '{}', resultValidationJson: null, vectorStoreId: null },
          { id: 's-root',  status: 'COMPLETED', consumed: false, parentConceptKey: null,         createdAt: '2026-05-09T10:00:00Z', resultMapJson: '{}', resultValidationJson: null, vectorStoreId: null },
        ],
        nextToken: null,
      }));
      const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
      const service = new AgenticPipelineService(fakeClient);

      const result = await service.findActiveSessionForCourse('c1');

      expect(result?.sessionId).toBe('s-root');
    });

    it('on child-map context, only returns a session with a matching parentConceptKey', async () => {
      const listAgenticSessionByCourseId = vi.fn(async () => ({
        data: [
          { id: 's-other-child', status: 'RUNNING', consumed: false, parentConceptKey: 'data-structures', createdAt: '2026-05-09T12:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
          { id: 's-target',      status: 'RUNNING', consumed: false, parentConceptKey: 'algorithms',      createdAt: '2026-05-09T11:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
          { id: 's-root',        status: 'RUNNING', consumed: false, parentConceptKey: null,              createdAt: '2026-05-09T10:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
        ],
        nextToken: null,
      }));
      const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
      const service = new AgenticPipelineService(fakeClient);

      const result = await service.findActiveSessionForCourse('c1', 'algorithms');

      expect(result?.sessionId).toBe('s-target');
    });

    it('on child-map context, returns null when no session matches the parentConceptKey', async () => {
      const listAgenticSessionByCourseId = vi.fn(async () => ({
        data: [
          { id: 's-root', status: 'RUNNING', consumed: false, parentConceptKey: null, createdAt: '2026-05-09T10:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
        ],
        nextToken: null,
      }));
      const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
      const service = new AgenticPipelineService(fakeClient);

      const result = await service.findActiveSessionForCourse('c1', 'algorithms');

      expect(result).toBeNull();
    });
  });

  it('returns null when only ERROR or consumed sessions exist', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({
      data: [
        { id: 's1', status: 'COMPLETED', consumed: true, createdAt: '2026-05-09T10:00:00Z' },
        { id: 's2', status: 'ERROR', createdAt: '2026-05-09T11:00:00Z' },
      ],
      nextToken: null,
    }));
    const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result).toBeNull();
  });

  it('returns the most recent RUNNING session when multiple sessions exist', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({
      data: [
        { id: 's-old', status: 'RUNNING', createdAt: '2026-05-09T10:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
        { id: 's-new', status: 'RUNNING', createdAt: '2026-05-09T12:00:00Z', resultMapJson: '{}', resultValidationJson: null, vectorStoreId: 'vs_xyz' },
        { id: 's-completed', status: 'COMPLETED', consumed: true, createdAt: '2026-05-09T13:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
      ],
      nextToken: null,
    }));
    const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result).toEqual({
      sessionId: 's-new',
      status: 'running',
      resultMapJson: '{}',
      resultValidationJson: null,
      vectorStoreId: 'vs_xyz',
    });
  });

  it('returns a WAITING_FOR_INPUT session', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({
      data: [
        { id: 's1', status: 'WAITING_FOR_INPUT', createdAt: '2026-05-09T10:00:00Z', resultMapJson: null, resultValidationJson: null, vectorStoreId: null },
      ],
      nextToken: null,
    }));
    const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result?.sessionId).toBe('s1');
    expect(result?.status).toBe('waiting_for_input');
  });

  it('returns a COMPLETED session when consumed is false (pending user action)', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({
      data: [
        { id: 's1', status: 'COMPLETED', consumed: false, createdAt: '2026-05-09T10:00:00Z', resultMapJson: '{}', resultValidationJson: null, vectorStoreId: null },
      ],
      nextToken: null,
    }));
    const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result?.sessionId).toBe('s1');
    expect(result?.status).toBe('completed');
  });

  it('skips a COMPLETED session that has been consumed', async () => {
    const listAgenticSessionByCourseId = vi.fn(async () => ({
      data: [
        { id: 's1', status: 'COMPLETED', consumed: true, createdAt: '2026-05-09T10:00:00Z' },
      ],
      nextToken: null,
    }));
    const fakeClient = { models: { AgenticSession: { listAgenticSessionByCourseId } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.findActiveSessionForCourse('c1');
    expect(result).toBeNull();
  });
});

describe('AgenticPipelineService.markSessionConsumed', () => {
  it('updates the session with consumed=true and a fresh updatedAt', async () => {
    const update = vi.fn(async () => ({ data: { id: 's1' } }));
    const fakeClient = { models: { AgenticSession: { update } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    await service.markSessionConsumed('s1');
    expect(update).toHaveBeenCalledTimes(1);
    const call = (update.mock.calls as any)[0][0];
    expect(call.id).toBe('s1');
    expect(call.consumed).toBe(true);
    expect(typeof call.updatedAt).toBe('string');
  });
});

describe('AgenticPipelineService.getSession', () => {
  it('returns session shape with downcased status', async () => {
    const get = vi.fn(async () => ({
      data: {
        id: 's1',
        status: 'RUNNING',
        resultMapJson: '{}',
        resultValidationJson: null,
        vectorStoreId: 'vs',
      },
    }));
    const fakeClient = { models: { AgenticSession: { get } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.getSession('s1');
    expect(result).toEqual({
      sessionId: 's1',
      status: 'running',
      resultMapJson: '{}',
      resultValidationJson: null,
      vectorStoreId: 'vs',
    });
  });

  it('returns null when session not found', async () => {
    const get = vi.fn(async () => ({ data: null }));
    const fakeClient = { models: { AgenticSession: { get } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.getSession('missing');
    expect(result).toBeNull();
  });
});

describe('AgenticPipelineService.listSessionMessages', () => {
  it('returns messages sorted by createdAt ascending', async () => {
    const listAgenticMessageBySessionIdAndCreatedAt = vi.fn(async () => ({
      data: [
        { id: 'm2', createdAt: '2026-05-09T11:00:00Z', role: 'assistant', content: 'b' },
        { id: 'm1', createdAt: '2026-05-09T10:00:00Z', role: 'user', content: 'a' },
      ],
    }));
    const fakeClient = { models: { AgenticMessage: { listAgenticMessageBySessionIdAndCreatedAt } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.listSessionMessages('s1');
    expect(result.map((m: any) => m.id)).toEqual(['m1', 'm2']);
  });

  it('returns empty array when no messages exist', async () => {
    const listAgenticMessageBySessionIdAndCreatedAt = vi.fn(async () => ({ data: [] }));
    const fakeClient = { models: { AgenticMessage: { listAgenticMessageBySessionIdAndCreatedAt } } } as any;
    const service = new AgenticPipelineService(fakeClient);
    const result = await service.listSessionMessages('s1');
    expect(result).toEqual([]);
  });
});
