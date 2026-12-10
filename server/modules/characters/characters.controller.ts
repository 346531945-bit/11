import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import { CharactersService } from './characters.service';
import { CreateCharacterDto } from './dto/create-character.dto';
import { UpdateCharacterDto } from './dto/update-character.dto';
import { GenerateCharacterDto } from './dto/generate-character.dto';
import { RegenerateCharacterDto } from './dto/regenerate-character.dto';
import { RegenerateViewDto } from './dto/regenerate-view.dto';
import { GenerateThreeViewDto } from './dto/generate-three-view.dto';
import { UpdateRecommendDto } from './dto/update-recommend.dto';
import type {
  Character,
  ListResponse,
  GenerateCharacterResponse,
  GenerateThreeViewResponse,
  GetRecommendedCharacterResponse,
} from '@shared/api.interface';

@Controller('api/characters')
export class CharactersController {
  private readonly logger = new Logger(CharactersController.name);

  constructor(private readonly charactersService: CharactersService) {}

  @NeedLogin()
  @Can('read', 'Character')
  @Get()
  async findAll(
    @Req() req: Request,
    @Query() query: { market?: string },
  ): Promise<ListResponse<Character>> {
    const { userId } = req.userContext;
    return this.charactersService.findAll({ market: query.market, userId });
  }

  @NeedLogin()
  @Can('read', 'Character')
  @Get('recommended')
  async getRecommended(
    @Req() req: Request,
  ): Promise<GetRecommendedCharacterResponse> {
    const { userId } = req.userContext;
    const productCode = (req.query as { productCode?: string }).productCode ?? '';
    const character = await this.charactersService.getRecommendedCharacter(
      productCode,
      userId,
    );
    return { character };
  }

  @NeedLogin()
  @Can('read', 'Character')
  @Get(':id')
  async findOne(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<Character> {
    const { userId } = req.userContext;
    return this.charactersService.findOne(id, userId);
  }

  @NeedLogin()
  @Can('create', 'Character')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateCharacterDto,
  ): Promise<Character> {
    const { userId } = req.userContext;
    return this.charactersService.create(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Character')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateCharacterDto,
  ): Promise<Character> {
    const { userId } = req.userContext;
    return this.charactersService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Character')
  @Patch(':id/recommend')
  async toggleRecommend(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateRecommendDto,
  ): Promise<Character> {
    const { userId } = req.userContext;
    return this.charactersService.toggleRecommended(
      id,
      dto.isRecommended,
      userId,
    );
  }

  @NeedLogin()
  @Can('delete', 'Character')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.charactersService.remove(id, userId);
  }

  @NeedLogin()
  @Can('create', 'Character')
  @Post('generate')
  async generateCharacter(
    @Req() req: Request,
    @Body() dto: GenerateCharacterDto,
  ): Promise<GenerateCharacterResponse> {
    const { userId } = req.userContext;
    return this.charactersService.generateCharacter(
      dto.getResolvedProductCode(),
      userId,
      dto.getResolvedMarket(),
      dto.scriptId,
      dto.model,
    );
  }

  @NeedLogin()
  @Can('create', 'Character')
  @Post('three-view')
  async generateThreeView(
    @Req() req: Request,
    @Body() dto: GenerateThreeViewDto,
  ): Promise<GenerateThreeViewResponse> {
    const { userId } = req.userContext;
    void userId;
    return this.charactersService.generateThreeViewImages(
      dto.description,
      dto.productCode,
      dto.model,
    );
  }

  @NeedLogin()
  @Can('update', 'Character')
  @Post(':id/regenerate-view')
  async regenerateView(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: RegenerateViewDto,
  ): Promise<Character> {
    const { userId } = req.userContext;
    return this.charactersService.regenerateSingleView(
      id,
      dto.view,
      userId,
      dto.model,
    );
  }

  @NeedLogin()
  @Can('update', 'Character')
  @Post(':id/regenerate')
  async regenerate(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: RegenerateCharacterDto,
  ): Promise<{ accepted: boolean; characterId: string }> {
    const { userId } = req.userContext;
    void this.charactersService.regenerateCharacter(id, userId, dto.model).catch((err) => {
      this.logger.error('人物重新生成后台任务失败', err);
    });
    return { accepted: true, characterId: id };
  }
}
