import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Public, Roles, SkipCsrf } from '../../common/decorators/auth.decorators';
import { NeonAiChatDto, NeonRealtimeQueryDto } from './dto/neon.dto';
import { NeonService } from './neon.service';

@ApiTags('Neon')
@Controller('neon')
export class NeonController {
  constructor(private readonly neon: NeonService) {}

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN')
  @Get('status')
  status() {
    return this.neon.status();
  }

  @Public()
  @SkipCsrf() // Token Neon diverifikasi terpisah tanpa cookie sesi lokal.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('auth/verify')
  @HttpCode(200)
  verifyAuthToken(@Headers('authorization') authorization?: string) {
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Bearer token Neon Auth diperlukan');
    }
    const token = authorization.slice(7).trim();
    if (!token || token.length > 8192)
      throw new UnauthorizedException('Bearer token Neon Auth diperlukan');
    return this.neon.verifyAuthToken(token);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('ai/chat')
  @HttpCode(200)
  chat(@Body() dto: NeonAiChatDto) {
    return this.neon.chat(dto);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Post('realtime/letters')
  @HttpCode(200)
  async sealLetters(@Body() dto: NeonRealtimeQueryDto) {
    const limit = dto.limit ? Number(dto.limit) : 8;
    return this.neon.sealRecentLetters(limit);
  }
}
