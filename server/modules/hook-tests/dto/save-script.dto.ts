import { IsString, IsNotEmpty } from 'class-validator';
import type { SaveHookAsScriptRequest } from '@shared/api.interface';

export class SaveScriptDto implements SaveHookAsScriptRequest {
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @IsString()
  @IsNotEmpty()
  scriptCode!: string;

  @IsString()
  @IsNotEmpty()
  scriptName!: string;
}
