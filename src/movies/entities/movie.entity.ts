import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('movies')
export class Movie {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'swapi_uid',
    type: 'varchar',
    length: 64,
    unique: true,
    nullable: true,
  })
  swapiUid: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ name: 'episode_id', type: 'int', nullable: true })
  episodeId: number | null;

  @Column({ name: 'opening_crawl', type: 'text', nullable: true })
  openingCrawl: string | null;

  @Column({ type: 'varchar', length: 255 })
  director: string;

  @Column({ type: 'varchar', length: 255 })
  producer: string;

  @Column({ name: 'release_date', type: 'date' })
  releaseDate: string;

  @Column({
    name: 'swapi_url',
    type: 'varchar',
    length: 512,
    nullable: true,
  })
  swapiUrl: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
