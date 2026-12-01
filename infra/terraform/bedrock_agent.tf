# ==============================================================================
# NOTE: AWS Bedrock Agents Classic (`aws_bedrockagent_agent`) entered Maintenance
# Mode on July 30, 2026 and blocks `CreateAgent` for accounts without prior usage.
#
# Instead of Classic Managed Agents, the NestJS Backend now orchestrates directly
# via the AWS Bedrock Converse API (`ConverseCommand`) with:
#   - Foundation Model / Inference Profile (`var.agent_model_id`, e.g. Nova Pro)
#   - Native Tool Use Loop over NestJS `ChatToolExecutorService` (same ROC pattern)
#   - Attached `aws_bedrock_guardrail` (`bedrock_guardrail.tf`)
#   - Prompt Caching (`cachePoint`) + PostgreSQL `$0` conversation & profile state
# ==============================================================================
