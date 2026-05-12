// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const uploadDataMock = vi.fn();
vi.mock('aws-amplify/storage', () => ({
  uploadData: (...args: any[]) => uploadDataMock(...args),
  getUrl: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('aws-amplify/data', () => ({ generateClient: () => ({ models: {} }) }));

import { CourseService } from '../Course.service';

function fakeFile(name: string): File {
  return new File(['x'], name, { type: 'application/pdf' });
}

describe('CourseService.uploadAssets', () => {
  beforeEach(() => {
    uploadDataMock.mockReset();
  });

  it('uploads all files concurrently (does not wait for one to finish before starting the next)', async () => {
    let inFlight = 0;
    let peak = 0;
    const resolvers: Array<() => void> = [];

    uploadDataMock.mockImplementation(({ path }: { path: string }) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      return {
        result: new Promise((resolve) => {
          resolvers.push(() => {
            inFlight -= 1;
            resolve({ path });
          });
        }),
      };
    });

    const service = new CourseService({} as any);
    const files = [fakeFile('a.pdf'), fakeFile('b.pdf'), fakeFile('c.pdf')];
    const pending = service.uploadAssets('course-1', files);

    // Yield once so the kick-off promises all run their synchronous body.
    await Promise.resolve();
    await Promise.resolve();

    expect(peak).toBe(3);
    expect(uploadDataMock).toHaveBeenCalledTimes(3);

    resolvers.forEach((r) => r());
    const paths = await pending;
    expect(paths.sort()).toEqual(['course-assets/course-1/a.pdf', 'course-assets/course-1/b.pdf', 'course-assets/course-1/c.pdf']);
  });

  it('invokes onProgress with the completed count after each upload', async () => {
    const order: string[] = [];
    const resolvers: Record<string, (v: any) => void> = {};

    uploadDataMock.mockImplementation(({ path }: { path: string }) => ({
      result: new Promise((resolve) => {
        resolvers[path] = resolve;
      }),
    }));

    const service = new CourseService({} as any);
    const onProgress = vi.fn((completed: number, total: number) => {
      order.push(`${completed}/${total}`);
    });

    const pending = service.uploadAssets('c1', [fakeFile('one.pdf'), fakeFile('two.pdf')], { onProgress });

    await Promise.resolve();
    await Promise.resolve();

    resolvers['course-assets/c1/two.pdf']({ path: 'course-assets/c1/two.pdf' });
    await Promise.resolve();
    resolvers['course-assets/c1/one.pdf']({ path: 'course-assets/c1/one.pdf' });
    await pending;

    expect(order).toEqual(['1/2', '2/2']);
  });
});
