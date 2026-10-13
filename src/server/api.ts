// ============================================================================
// Server API Router & Endpoint Handlers (Clean Architecture & Empty State Safe)
// ============================================================================

import { db, DBGuild, DBUser } from './db';
import { MapRegion, VIPTier } from '../metagame/types';

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

function success<T>(data: T): ApiResponse<T> {
  return { success: true, data, timestamp: new Date().toISOString() };
}

function failure<T>(error: string): ApiResponse<T> {
  return { success: false, error, timestamp: new Date().toISOString() };
}

export const api = {
  // --- Guild Endpoints ---
  async listGuilds(): Promise<ApiResponse<DBGuild[]>> {
    const list = db.listGuilds();
    return success(list);
  },

  async getGuildById(id: string): Promise<ApiResponse<DBGuild | null>> {
    const g = db.getGuild(id);
    return success(g || null);
  },

  async createGuild(params: { name: string; tag: string; leaderId: string; vipTier?: VIPTier }): Promise<ApiResponse<DBGuild>> {
    if (!params.name || params.name.trim().length < 3) {
      return failure('Guild name must be at least 3 characters.');
    }
    if (!params.tag || params.tag.trim().length < 2 || params.tag.trim().length > 5) {
      return failure('Guild tag must be between 2 and 5 characters.');
    }
    const created = db.createGuild(params);
    return success(created);
  },

  // --- Map & Region Endpoints ---
  async getRegions(): Promise<ApiResponse<MapRegion[]>> {
    return success(db.getRegions());
  },

  async getRegionById(id: string): Promise<ApiResponse<MapRegion | null>> {
    const reg = db.regions.get(id);
    return success(reg || null);
  },

  // --- Users & Profiles ---
  async getUser(id: string): Promise<ApiResponse<DBUser | null>> {
    const u = db.getUser(id);
    return success(u || null);
  },

  async createUser(userData: Partial<DBUser>): Promise<ApiResponse<DBUser>> {
    const u = db.createUser(userData);
    return success(u);
  },

  // --- Reset Database Endpoint ---
  async resetDatabase(): Promise<ApiResponse<{ cleared: boolean }>> {
    db.clearAll();
    return success({ cleared: true });
  },
};
