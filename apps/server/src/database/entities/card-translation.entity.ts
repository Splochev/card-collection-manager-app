import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './user.entity';
import { CardEntity } from './card.entity';

/**
 * A user's translation of a card's text. The first version is produced by
 * the AI translator (`isAiGenerated = true`); once the user edits it, it is
 * saved as their own text.
 */
@Entity('card-translations')
@Unique(['userId', 'cardId', 'language'])
export class CardTranslation {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ nullable: false })
  userId!: number;

  @Column({ nullable: false })
  cardId!: number;

  @Column({ nullable: false, default: 'bg' })
  language!: string;

  @Column({ type: 'text', nullable: false })
  text!: string;

  @Column({ default: false })
  isAiGenerated!: boolean;

  @UpdateDateColumn()
  updatedAt!: Date;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @ManyToOne(() => CardEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cardId' })
  card!: CardEntity;
}
