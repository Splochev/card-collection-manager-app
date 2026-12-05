import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';
import { TranslationModule } from '../translation/translation.module';
import { UsersModule } from '../users/users.module';
import { Deck } from '../../database/entities/deck.entity';
import { DeckCard } from '../../database/entities/deck-card.entity';
import { CardTranslation } from '../../database/entities/card-translation.entity';
import { CardEntity } from '../../database/entities/card.entity';
import { CardEditions } from '../../database/entities/card-editions.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Deck,
      DeckCard,
      CardTranslation,
      CardEntity,
      CardEditions,
    ]),
    TranslationModule,
    UsersModule,
  ],
  controllers: [DecksController],
  providers: [DecksService],
})
export class DecksModule {}
