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

  it('writes a CourseAsset DB row for each uploaded file so citation lookups never miss a recently uploaded source', async () => {
    uploadDataMock.mockImplementation(({ path }: { path: string }) => ({
      result: Promise.resolve({ path }),
    }));

    const createdRows: any[] = [];
    const listCalls: any[] = [];
    const client = {
      models: {
        CourseAsset: {
          listCourseAssetByCourseIdAndName: vi.fn(async (q: any) => {
            listCalls.push(q);
            return { data: [] }; // pretend no existing row for any name
          }),
          create: vi.fn(async (row: any) => {
            createdRows.push(row);
            return { data: { ...row, id: `asset-${createdRows.length}` } };
          }),
        },
      },
    };

    const service = new CourseService(client as any);
    await service.uploadAssets('course-42', [fakeFile('one.pdf'), fakeFile('two.pdf')]);

    expect(createdRows).toHaveLength(2);
    expect(createdRows.map((r) => r.name).sort()).toEqual(['one.pdf', 'two.pdf']);
    expect(createdRows.every((r) => r.courseId === 'course-42' && r.url.startsWith('course-assets/course-42/'))).toBe(true);
  });

  it('skips creating a CourseAsset row if one already exists for the same (courseId, name)', async () => {
    uploadDataMock.mockImplementation(({ path }: { path: string }) => ({
      result: Promise.resolve({ path }),
    }));

    const createCalls: any[] = [];
    const client = {
      models: {
        CourseAsset: {
          listCourseAssetByCourseIdAndName: vi.fn(async () => ({
            data: [{ id: 'existing', name: 'one.pdf', url: 'course-assets/c1/one.pdf' }],
          })),
          create: vi.fn(async (row: any) => {
            createCalls.push(row);
            return { data: { ...row, id: 'never' } };
          }),
        },
      },
    };

    const service = new CourseService(client as any);
    await service.uploadAssets('c1', [fakeFile('one.pdf')]);

    expect(createCalls).toHaveLength(0);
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
