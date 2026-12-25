import { SetMetadata, Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto';
import { Public } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';
import { requestMeta } from '../../common/http/request';
import { CSRF_COOKIE, SESSION_COOKIE } from './auth.constants';

type RequestWithCookies = Request & { cookies?: Record<string, string> };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @SetMetadata('passwordChangeAllowed', true)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login(dto, requestMeta(request), response);
  }

  @Public()
  @SetMetadata('passwordChangeAllowed', true)
  @Get('csrf')
  csrf(@Req() request: RequestWithCookies, @Res({ passthrough: true }) response: Response) {
    const csrfToken = this.auth.ensureCsrfCookie(
      response,
      request.cookies?.[CSRF_COOKIE],
      request.cookies?.[SESSION_COOKIE],
    );
    return { csrfToken };
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @SetMetadata('passwordChangeAllowed', true)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  @Public()
  @SetMetadata('passwordChangeAllowed', true)
  @Post('logout')
  @HttpCode(200)
  async logout(
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.logout(user, requestMeta(request), response);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @SetMetadata('passwordChangeAllowed', true)
  @Post('change-password')
  @HttpCode(200)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.changePassword(user, dto, requestMeta(request));
    this.auth.clearSessionCookies(response);
    return result;
  }
}
