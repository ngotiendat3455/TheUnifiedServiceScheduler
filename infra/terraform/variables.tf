variable "aws_region" {
  description = "AWS region hosting Bedrock Agent, Guardrail, Titan Embeddings v2, and S3 Service Guides"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Resource naming prefix for Keyloop Unified Service Scheduler"
  type        = string
  default     = "keyloop-service-scheduler"
}

variable "environment" {
  description = "Deployment environment identifier (dev, staging, prod)"
  type        = string
  default     = "dev"
}

variable "agent_model_id" {
  description = "Foundation model ID or inference profile for Unified Bedrock Agent (FinOps default: Amazon Nova Pro or Claude 3.5 Haiku)"
  type        = string
  default     = "us.amazon.nova-pro-v1:0"
}

variable "embedding_model_id" {
  description = "Bedrock text embedding model ID used by NestJS Hybrid pgvector RAG (1024 dimensions)"
  type        = string
  default     = "amazon.titan-embed-text-v2:0"
}

variable "enable_agent_memory" {
  description = "FinOps toggle: keep false by default ($0 SQL profile injection in NestJS replaces paid 30-day SESSION_SUMMARY LLM calls)"
  type        = bool
  default     = false
}

variable "agent_session_ttl_seconds" {
  description = "Short-term multi-turn conversation memory TTL inside Bedrock Agent (default: 900s = 15 minutes)"
  type        = number
  default     = 900
}
