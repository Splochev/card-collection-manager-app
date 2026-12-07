import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { IDeckInsight } from '@card-collection-manager-app/shared';
import { User } from './user.entity';

@Entity('decks')
export class Deck {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ nullable: false })
  name!: string;

  @Column({ nullable: false })
  userId!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  /** AI analysis of the deck (strategy, combos, synergies). */
  @Column({ type: 'jsonb', nullable: true })
  insight!: IDeckInsight | null;

  @Column({ type: 'timestamptz', nullable: true })
  insightGeneratedAt!: Date | null;

  /** Cards and counts the analysis was made for, to tell when it is stale. */
  @Column({ type: 'varchar', nullable: true })
  insightSignature!: string | null;

  /** The player's extra instructions for the last analysis. */
  @Column({ type: 'text', nullable: true })
  insightInstructions!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
