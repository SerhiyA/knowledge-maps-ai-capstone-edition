import type { IVectorStoreService, CreateStoreInput, VectorStoreQueryInput, VectorStoreQueryResult } from '../types';

export class GraphRagVectorStoreService implements IVectorStoreService {
  async createStore(_input: CreateStoreInput): Promise<string> {
    throw new Error('not implemented');
  }
  async deleteStore(_storeId: string): Promise<void> {}
  async query<T = string>(_input: VectorStoreQueryInput<T>): Promise<VectorStoreQueryResult<T>> {
    throw new Error('not implemented');
  }
}
