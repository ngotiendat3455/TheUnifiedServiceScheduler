import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { AccessControlService, VerifiedVehicleAccess } from './access-control.service';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import {
  AuthSessionResponseDto,
  DemoLoginDto,
  LoginDto,
  LogoutResponseDto,
  RegisterDto,
  UserProfileDto,
} from './dto/auth.dto';
import { StripRegistrationExtrasInterceptor } from './interceptors/strip-registration-extras.interceptor';
import { JwtPayload } from './interfaces/jwt-payload.interface';

@ApiTags('Auth & Persona RBAC')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly accessControlService: AccessControlService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(StripRegistrationExtrasInterceptor)
  @ApiOperation({ summary: 'Register a new Vehicle Owner (CUSTOMER) account and issue HttpOnly JWT cookie' })
  @ApiResponse({ status: HttpStatus.CREATED, type: AuthSessionResponseDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid registration input' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Email or initial vehicle already exists' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.register(dto);
    this.authService.attachAuthCookie(res, session.accessToken);
    return session;
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email & password and issue HttpOnly JWT cookie' })
  @ApiResponse({ status: HttpStatus.OK, type: AuthSessionResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Invalid email or password' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.login(dto);
    this.authService.attachAuthCookie(res, session.accessToken);
    return session;
  }

  @Public()
  @Post('demo-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '1-Click Demo Persona Switch (CUSTOMER_MINH | ADVISOR_LAN | MANAGER_HUNG)',
  })
  @ApiResponse({ status: HttpStatus.OK, type: AuthSessionResponseDto })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Demo switch disabled in production' })
  async demoLogin(
    @Body() dto: DemoLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.demoLogin(dto);
    this.authService.attachAuthCookie(res, session.accessToken);
    return session;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear HttpOnly JWT session cookie idempotently' })
  @ApiResponse({ status: HttpStatus.OK, type: LogoutResponseDto })
  logout(@Res({ passthrough: true }) res: Response): LogoutResponseDto {
    this.authService.clearAuthCookie(res);
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Get authenticated user profile (via HttpOnly Cookie or Bearer JWT)' })
  @ApiResponse({ status: HttpStatus.OK, type: UserProfileDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Missing or invalid JWT' })
  async getMe(@CurrentUser() currentUser: JwtPayload): Promise<UserProfileDto> {
    return this.authService.getCurrentUserProfile(currentUser);
  }

  @Get('scope/manager/:dealershipId')
  @Roles(UserRole.WORKSHOP_MANAGER)
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Verify WORKSHOP_MANAGER role and strict dealership branch isolation',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Manager access verified for dealership' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Role or cross-dealership violation' })
  verifyManagerDealershipScope(
    @CurrentUser() currentUser: JwtPayload,
    @Param('dealershipId', ParseUUIDPipe) dealershipId: string,
  ): { authorized: true; dealershipId: string; role: UserRole } {
    this.accessControlService.assertDealershipScope(currentUser, dealershipId);
    return {
      authorized: true,
      dealershipId,
      role: currentUser.role,
    };
  }

  @Get('scope/vehicles/:vehicleId')
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Verify customer resource ownership (Anti-IDOR) on a specific vehicle',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Vehicle ownership verified' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Cross-customer access forbidden' })
  async verifyVehicleOwnershipScope(
    @CurrentUser() currentUser: JwtPayload,
    @Param('vehicleId', ParseUUIDPipe) vehicleId: string,
  ): Promise<VerifiedVehicleAccess> {
    return this.accessControlService.verifyVehicleOwnership(currentUser, vehicleId);
  }
}
