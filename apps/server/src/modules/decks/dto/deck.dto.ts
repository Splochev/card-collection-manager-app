import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class DeckNameDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class DeckImportItemDto {
  /** Card name, or a card set code such as LOB-EN001. */
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  @Min(1)
  @Max(99)
  count!: number;
}

export class DeckImportDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => DeckImportItemDto)
  items!: DeckImportItemDto[];
}

export class DeckCardCountDto {
  @IsInt()
  @Min(0)
  @Max(99)
  count!: number;
}

export class ReorderDeckDto {
  /** Card ids in their new order. */
  @IsArray()
  @ArrayMaxSize(500)
  @IsInt({ each: true })
  cardIds!: number[];
}

export class TranslateDeckDto {
  /** Only translate these cards. Defaults to every card without a translation. */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  cardIds?: number[];

  /** Replace translations that already exist. */
  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;
}

export class DeckInsightDto {
  /** Extra instructions from the player for this analysis. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;
}

export class SaveTranslationDto {
  @IsString()
  @MaxLength(5000)
  text!: string;
}
