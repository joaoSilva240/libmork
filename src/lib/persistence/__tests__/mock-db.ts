import { vi } from "vitest";
import type { Db } from "mongodb";

export interface MockFindCursor<T = unknown> {
  sort: ReturnType<typeof vi.fn>;
  skip: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  toArray: ReturnType<typeof vi.fn<() => Promise<T[]>>>;
}

export interface MockCollection<T = unknown> {
  findOne: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
  insertOne: ReturnType<typeof vi.fn>;
  findOneAndUpdate: ReturnType<typeof vi.fn>;
  updateMany: ReturnType<typeof vi.fn>;
  deleteOne: ReturnType<typeof vi.fn>;
  deleteMany: ReturnType<typeof vi.fn>;
  createIndexes: ReturnType<typeof vi.fn>;
  _cursor: MockFindCursor<T>;
}

export function createMockCursor<T = unknown>(initialRows: T[] = []): MockFindCursor<T> {
  const cursor: MockFindCursor<T> = {
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
    toArray: vi.fn<() => Promise<T[]>>().mockResolvedValue(initialRows),
  };

  cursor.sort.mockReturnValue(cursor);
  cursor.skip.mockReturnValue(cursor);
  cursor.limit.mockReturnValue(cursor);

  return cursor;
}

export function createMockCollection<T = unknown>(): MockCollection<T> {
  const cursor = createMockCursor<T>();
  return {
    findOne: vi.fn().mockResolvedValue(null),
    find: vi.fn().mockReturnValue(cursor),
    insertOne: vi.fn().mockResolvedValue({ acknowledged: true, insertedId: "mock-id" }),
    findOneAndUpdate: vi.fn().mockResolvedValue(null),
    updateMany: vi
      .fn()
      .mockResolvedValue({ acknowledged: true, matchedCount: 0, modifiedCount: 0 }),
    deleteOne: vi.fn().mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    deleteMany: vi.fn().mockResolvedValue({ acknowledged: true, deletedCount: 0 }),
    createIndexes: vi.fn().mockResolvedValue([]),
    _cursor: cursor,
  };
}

export function createMockDb() {
  const collections = new Map<string, MockCollection>();

  const getMockCollection = <T = unknown>(name: string): MockCollection<T> => {
    let col = collections.get(name);
    if (!col) {
      col = createMockCollection<T>();
      collections.set(name, col);
    }
    return col as MockCollection<T>;
  };

  const collectionSpy = vi.fn((name: string) => getMockCollection(name));
  const commandSpy = vi.fn().mockResolvedValue({ ok: 1 });

  const db = {
    collection: collectionSpy,
    command: commandSpy,
  } as unknown as Db;

  return {
    db,
    collections,
    collectionSpy,
    commandSpy,
    getMockCollection,
  };
}
