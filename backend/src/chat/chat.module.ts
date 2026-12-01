import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ChatGuidedActionService } from './guided/chat-guided-action.service';
import { BedrockAgentOrchestrator } from './orchestrators/bedrock-agent.orchestrator';
import { MockChatOrchestrator } from './orchestrators/mock-chat.orchestrator';
import { HybridRagService } from './rag/hybrid-rag.service';
import { ChatSafetyService } from './safety/chat-safety.service';
import { ChatToolExecutorService } from './tools/chat-tool-executor.service';

@Module({
  imports: [AuthModule, SchedulingModule],
  controllers: [ChatController],
  providers: [
    HybridRagService,
    ChatSafetyService,
    ChatToolExecutorService,
    ChatGuidedActionService,
    MockChatOrchestrator,
    BedrockAgentOrchestrator,
    ChatService,
  ],
  exports: [HybridRagService, ChatToolExecutorService, ChatGuidedActionService, ChatService],
})
export class ChatModule {}
