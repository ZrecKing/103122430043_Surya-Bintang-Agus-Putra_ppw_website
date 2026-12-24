import { IsString, MaxLength, MinLength } from 'class-validator';

export class ParseProductDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  text: string;
}
