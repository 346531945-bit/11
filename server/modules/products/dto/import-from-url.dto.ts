import { IsBoolean, IsOptional, IsUrl } from 'class-validator';
import { Transform } from 'class-transformer';

export class ImportFromUrlDto {
  @IsUrl({}, { message: 'zipUrl 必须是合法的 URL' })
  zipUrl!: string;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = obj[key];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return Boolean(raw);
  })
  @IsBoolean()
  autoExtract?: boolean;
}
