import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Deck } from './deck.entity';
import { CardEntity } from './card.entity';

/**
 * One row per unique card in a deck. `count` holds how many copies
 * of the card the deck contains (a deck may have up to 3 copies of a card).
 */
@Entity('deck-cards')
@Unique(['deckId', 'cardId'])
export class DeckCard {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ nullable: false })
  deckId!: number;

  @Column({ nullable: false })
  cardId!: number;

  @Column({ default: 1, nullable: false })
  count!: number;

  /** Order of the card in the deck (set by drag and drop). */
  @Column({ default: 0, nullable: false })
  position!: number;

  @ManyToOne(() => Deck, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deckId' })
  deck!: Deck;

  @ManyToOne(() => CardEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cardId' })
  card!: CardEntity;
}
