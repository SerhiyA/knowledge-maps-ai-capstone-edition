// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { AgenticPipelineService } from '.././AgenticPipeline.service';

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
      parentConceptKey: null,
      compositeMapId: 'cm1',
    });
  });
});
