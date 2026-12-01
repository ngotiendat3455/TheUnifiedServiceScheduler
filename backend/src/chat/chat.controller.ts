import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { ChatService } from './chat.service';
import {
  ActiveChatSessionResponseDto,
  ChatTurnResponseDto,
  SendChatMessageDto,
} from './dto/chat.dto';

@ApiTags('Conversational AI Booking (Bedrock Agent ROC + Hybrid RAG)')
@ApiBearerAuth()
@ApiCookieAuth()
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Send message to Unified AI Service Advisor (Hybrid RAG + Return of Control + 2-Turn Confirmation Gate)',
  })
  @ApiResponse({ status: 200, type: ChatTurnResponseDto })
  async sendMessage(
    @CurrentUser() currentUser: JwtPayload,
    @Body() dto: SendChatMessageDto,
  ): Promise<ChatTurnResponseDto> {
    return this.chatService.sendMessage(currentUser, dto);
  }

  @Get('sessions/active')
  @ApiOperation({
    summary:
      'Load active persistent chat session with full message history, citations, and pending proposal (F5 reload safe)',
  })
  @ApiResponse({ status: 200, type: ActiveChatSessionResponseDto })
  async getActiveSession(
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<ActiveChatSessionResponseDto> {
    return this.chatService.getActiveSession(currentUser);
  }

  @Post('sessions/new')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Close current chat session and initialize a fresh session' })
  @ApiResponse({ status: 201, type: ActiveChatSessionResponseDto })
  async createNewSession(
    @CurrentUser() currentUser: JwtPayload,
  ): Promise<ActiveChatSessionResponseDto> {
    return this.chatService.startNewSession(currentUser);
  }
}
