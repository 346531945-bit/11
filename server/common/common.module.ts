import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MediaTransferService } from './utils/media-transfer.service';

@Module({
  imports: [HttpModule],
  providers: [MediaTransferService],
  exports: [MediaTransferService],
})
export class CommonModule {}
