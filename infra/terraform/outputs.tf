output "bedrock_model_id" {
  description = "AWS Bedrock Converse model / inference profile ID for NestJS BEDROCK_MODEL_ID"
  value       = var.agent_model_id
}

output "bedrock_guardrail_id" {
  description = "AWS Bedrock Guardrail ID for NestJS BEDROCK_GUARDRAIL_ID"
  value       = aws_bedrock_guardrail.scheduler_guardrail.guardrail_id
}

output "bedrock_guardrail_version" {
  description = "AWS Bedrock Guardrail Version for NestJS BEDROCK_GUARDRAIL_VERSION"
  value       = aws_bedrock_guardrail_version.scheduler_guardrail_v1.version
}

output "service_guides_s3_bucket" {
  description = "Private S3 bucket storing the 10 canonical Service Guides"
  value       = aws_s3_bucket.service_guides.bucket
}

output "nestjs_caller_policy_arn" {
  description = "Attach this least-privilege IAM policy to the IAM user/role running NestJS Backend"
  value       = aws_iam_policy.nestjs_bedrock_caller.arn
}

output "dotenv_snippet" {
  description = "Ready-to-paste .env configuration block for NestJS BEDROCK_LIVE mode (Converse API + Guardrail + Titan v2)"
  value       = <<-EOT
    CHAT_PROVIDER_MODE="BEDROCK_LIVE"
    AWS_REGION="${var.aws_region}"
    BEDROCK_MODEL_ID="${var.agent_model_id}"
    BEDROCK_GUARDRAIL_ID="${aws_bedrock_guardrail.scheduler_guardrail.guardrail_id}"
    BEDROCK_GUARDRAIL_VERSION="${aws_bedrock_guardrail_version.scheduler_guardrail_v1.version}"
    BEDROCK_EMBEDDING_MODEL_ID="${var.embedding_model_id}"
    ENABLE_BEDROCK_AGENT_MEMORY="false"
  EOT
}
