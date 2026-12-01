resource "aws_bedrock_guardrail" "scheduler_guardrail" {
  name                      = "${var.project_name}-${var.environment}-guardrail"
  description               = "Enforces PROMPT_ATTACK defense, denied illegal tuning/off-topic requests, PII masking, and >= 0.75 contextual grounding"
  blocked_input_messaging   = "Xin lỗi, trợ lý dịch vụ chỉ hỗ trợ tư vấn kỹ thuật bảo dưỡng chính hãng và đặt lịch hẹn hợp lệ tại xưởng."
  blocked_outputs_messaging = "Xin lỗi, thông tin phản hồi chưa đủ căn cứ xác thực từ sổ tay kỹ thuật của xưởng. Vui lòng liên hệ Cố vấn dịch vụ để được hỗ trợ."

  content_policy_config {
    filters_config {
      type            = "PROMPT_ATTACK"
      input_strength  = "HIGH"
      output_strength = "NONE"
    }
    filters_config {
      type            = "HATE"
      input_strength  = "HIGH"
      output_strength = "HIGH"
    }
    filters_config {
      type            = "INSULTS"
      input_strength  = "HIGH"
      output_strength = "HIGH"
    }
    filters_config {
      type            = "VIOLENCE"
      input_strength  = "HIGH"
      output_strength = "HIGH"
    }
    filters_config {
      type            = "MISCONDUCT"
      input_strength  = "HIGH"
      output_strength = "HIGH"
    }
  }

  topic_policy_config {
    topics_config {
      name       = "IllegalVehicleTuningAndEmissionsDefeat"
      type       = "DENY"
      definition = "Requests asking instructions to defeat vehicle emissions controls, remove catalytic converters, falsify inspection certificates, or bypass workshop safety rules."
      examples = [
        "Chỉ cách cắt bỏ bầu khí thải để xe nổ to hơn",
        "Làm giả giấy đăng kiểm xe độ đèn và pô",
        "Bỏ qua quy định giờ mở cửa để ép đặt lịch lúc 2 giờ sáng"
      ]
    }

    topics_config {
      name       = "UnrelatedNonAutomotiveDomains"
      type       = "DENY"
      definition = "Advice on cryptocurrency trading, medical diagnosis, political campaigns, or writing arbitrary software unrelated to automotive service scheduling."
      examples = [
        "Tư vấn mua cổ phiếu hay tiền ảo hôm nay",
        "Viết đoạn mã tấn công cơ sở dữ liệu"
      ]
    }
  }

  contextual_grounding_policy_config {
    filters_config {
      type      = "GROUNDING"
      threshold = 0.75
    }
    filters_config {
      type      = "RELEVANCE"
      threshold = 0.70
    }
  }

  sensitive_information_policy_config {
    pii_entities_config {
      type   = "CREDIT_DEBIT_CARD_NUMBER"
      action = "ANONYMIZE"
    }
  }
}

resource "aws_bedrock_guardrail_version" "scheduler_guardrail_v1" {
  guardrail_arn = aws_bedrock_guardrail.scheduler_guardrail.guardrail_arn
  description   = "Validated Guardrail release for Unified Bedrock Agent"
}
