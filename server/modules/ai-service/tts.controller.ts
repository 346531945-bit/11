import { Controller, Get, Query } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { TtsVoicesService } from './tts-voices.service';
import type { TtsVoice } from '@shared/api.interface';

@Controller('api/tts')
export class TtsController {
  constructor(private readonly ttsVoicesService: TtsVoicesService) {}

  /**
   * 获取 TTS 音色列表（供前端下拉选择）
   * @param market 市场代码，如 vn / en；不传则返回全部
   */
  @NeedLogin()
  @Get('voices')
  getVoices(@Query('market') market?: string): { items: TtsVoice[] } {
    const voices = this.ttsVoicesService.listVoices(market);
    const items: TtsVoice[] = voices.map((v) => ({
      id: v.id,
      name: v.name,
      gender: v.gender,
      style: v.style,
      description: v.description,
      isDefault: v.isDefault,
    }));
    return { items };
  }
}
