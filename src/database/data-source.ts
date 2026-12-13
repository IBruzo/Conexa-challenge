import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Movie } from '../movies/entities/movie.entity.js';
import { User } from '../users/entities/user.entity.js';
import { InitialSchema1700000000000 } from './migrations/1700000000000-InitialSchema.js';
import { UniqueMovieTitleReleaseDate1700000000001 } from './migrations/1700000000001-UniqueMovieTitleReleaseDate.js';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url:
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@localhost:5432/conexa_movies',
  ssl:
    process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: true }
      : false,
  entities: [User, Movie],
  migrations: [
    InitialSchema1700000000000,
    UniqueMovieTitleReleaseDate1700000000001,
  ],
  synchronize: false,
});
