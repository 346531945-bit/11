import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

const VALID_RESOLUTIONS = ['480p', '720p', '1080p'] as const;
export type ViralRecreationResolution = (typeof VALID_RESOLUTIONS)[number];

export class CreateVideoTaskDto {
  @IsUUID()
  productId!: string;

  // eslint-disable-next-line @darraghor/nestjs-typed/validated-non-primitive-property-needs-type-decorator
  @IsOptional()
  @IsString()
  @IsIn(VALID_RESOLUTIONS, {
    message: `resolution 必须是以下值之一: ${VALID_RESOLUTIONS.join(', ')}`,
  })
  resolution?: ViralRecreationResolution;
}
