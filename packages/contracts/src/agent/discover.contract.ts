import { z } from 'zod'

export const DiscoverSortSchema = z.enum(['newest', 'popular'])

export const DiscoverAgentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  headline: z.string(),
  description: z.string(),
  imageKey: z.string().nullable(),
  creatorName: z.string(),
  isOwn: z.boolean(),
  isFavorite: z.boolean(),
  favoriteCount: z.number().int().nonnegative(),
  adoptionCount: z.number().int().nonnegative(),
  ownedAgentId: z.string().nullable(),
  publishedAtMs: z.number().int().nonnegative(),
})

export const DiscoverAgentDetailSchema = DiscoverAgentSchema.extend({
  storyBackground: z.string(),
  openingMessage: z.string(),
})

export const DiscoverListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  sort: DiscoverSortSchema.default('newest'),
  favorites: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  cursor: z.string().min(1).max(4000).optional(),
})

export const DiscoverListResponseSchema = z.object({
  items: z.array(DiscoverAgentSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative(),
})

export const DiscoverFavoriteRequestSchema = z.object({ favorite: z.boolean() })

export const DiscoverFavoriteResponseSchema = z.object({
  agentId: z.string().min(1),
  isFavorite: z.boolean(),
  favoriteCount: z.number().int().nonnegative(),
})

export const DiscoverStartResponseSchema = z.object({
  agentId: z.string().min(1),
  created: z.boolean(),
})

export type DiscoverSort = z.infer<typeof DiscoverSortSchema>
export type DiscoverAgent = z.infer<typeof DiscoverAgentSchema>
export type DiscoverAgentDetail = z.infer<typeof DiscoverAgentDetailSchema>
export type DiscoverListQuery = z.infer<typeof DiscoverListQuerySchema>
export type DiscoverListResponse = z.infer<typeof DiscoverListResponseSchema>
export type DiscoverFavoriteRequest = z.infer<typeof DiscoverFavoriteRequestSchema>
export type DiscoverFavoriteResponse = z.infer<typeof DiscoverFavoriteResponseSchema>
export type DiscoverStartResponse = z.infer<typeof DiscoverStartResponseSchema>
