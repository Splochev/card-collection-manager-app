import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  ICardSearchResult,
  IDeck,
  IDeckImportResult,
  IDeckSummary,
  IRequest,
} from '@card-collection-manager-app/shared';
import { JwtAuthGuard } from '../../guards/logto-jwt.guard';
import { UsersService } from '../users/users.service';
import { DecksService } from './decks.service';
import {
  DeckCardCountDto,
  DeckImportDto,
  DeckInsightDto,
  DeckNameDto,
  ReorderDeckDto,
  SaveTranslationDto,
  TranslateDeckDto,
} from './dto/deck.dto';

@UseGuards(JwtAuthGuard)
@Controller('decks')
export class DecksController {
  constructor(
    private readonly decksService: DecksService,
    private readonly usersService: UsersService,
  ) {}

  @Get()
  async listDecks(@Req() req: IRequest): Promise<IDeckSummary[]> {
    const user = await this.usersService.getUser(req);
    return this.decksService.listDecks(user.id);
  }

  @Post()
  async createDeck(
    @Req() req: IRequest,
    @Body() body: DeckNameDto,
  ): Promise<IDeckSummary> {
    const user = await this.usersService.getUser(req);
    return this.decksService.createDeck(user.id, body.name);
  }

  // Declared before ':deckId' so "card-search" is not parsed as a deck id.
  @Get('card-search')
  async searchCards(@Query('q') q = ''): Promise<ICardSearchResult[]> {
    return this.decksService.searchCards(q);
  }

  @Put('translations/:cardId')
  async saveTranslation(
    @Req() req: IRequest,
    @Param('cardId', ParseIntPipe) cardId: number,
    @Body() body: SaveTranslationDto,
  ): Promise<void> {
    const user = await this.usersService.getUser(req);
    await this.decksService.saveTranslation(user.id, cardId, body.text);
  }

  @Get(':deckId')
  async getDeck(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
  ): Promise<IDeck> {
    const user = await this.usersService.getUser(req);
    return this.decksService.getDeck(user.id, deckId);
  }

  @Patch(':deckId')
  async renameDeck(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Body() body: DeckNameDto,
  ): Promise<void> {
    const user = await this.usersService.getUser(req);
    await this.decksService.renameDeck(user.id, deckId, body.name);
  }

  @Delete(':deckId')
  async deleteDeck(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
  ): Promise<void> {
    const user = await this.usersService.getUser(req);
    await this.decksService.deleteDeck(user.id, deckId);
  }

  @Post(':deckId/cards')
  async importCards(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Body() body: DeckImportDto,
  ): Promise<IDeckImportResult> {
    const user = await this.usersService.getUser(req);
    return this.decksService.importCards(user.id, deckId, body.items);
  }

  @Put(':deckId/cards/:cardId')
  async setCardCount(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Param('cardId', ParseIntPipe) cardId: number,
    @Body() body: DeckCardCountDto,
  ): Promise<void> {
    const user = await this.usersService.getUser(req);
    await this.decksService.setCardCount(user.id, deckId, cardId, body.count);
  }

  @Put(':deckId/order')
  async reorderCards(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Body() body: ReorderDeckDto,
  ): Promise<void> {
    const user = await this.usersService.getUser(req);
    await this.decksService.reorderCards(user.id, deckId, body.cardIds);
  }

  @Post(':deckId/translate')
  async translateDeck(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Body() body: TranslateDeckDto,
  ): Promise<IDeck> {
    const user = await this.usersService.getUser(req);
    return this.decksService.translateDeck(user.id, deckId, body);
  }

  @Post(':deckId/insight')
  async generateInsight(
    @Req() req: IRequest,
    @Param('deckId', ParseIntPipe) deckId: number,
    @Body() body: DeckInsightDto,
  ): Promise<IDeck> {
    const user = await this.usersService.getUser(req);
    return this.decksService.generateInsight(
      user.id,
      deckId,
      body.instructions,
    );
  }
}
