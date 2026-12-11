import { z } from 'zod';

export const swapiFilmPropertiesSchema = z.object({
  title: z.string().min(1),
  episode_id: z.number().int(),
  opening_crawl: z.string(),
  director: z.string().min(1),
  producer: z.string().min(1),
  release_date: z.string().min(1),
  url: z.string().url(),
});

export const swapiFilmItemSchema = z.object({
  uid: z.string().min(1),
  description: z.string().optional(),
  properties: swapiFilmPropertiesSchema,
});

export const swapiFilmsResponseSchema = z.object({
  message: z.string(),
  result: z.array(swapiFilmItemSchema),
});

export type SwapiFilmItem = z.infer<typeof swapiFilmItemSchema>;

export interface SwapiMoviePayload {
  swapiUid: string;
  title: string;
  episodeId: number;
  openingCrawl: string;
  director: string;
  producer: string;
  releaseDate: string;
  swapiUrl: string;
}
