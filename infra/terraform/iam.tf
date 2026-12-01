data "aws_iam_policy_document" "nestjs_backend_bedrock_caller" {
  statement {
    sid    = "InvokeConverseModelAndTitanEmbeddings"
    effect = "Allow"
    actions = [
      "bedrock:InvokeModel",
      "bedrock:InvokeModelWithResponseStream",
      "bedrock:GetInferenceProfile",
      "bedrock:GetFoundationModel"
    ]
    resources = [
      "arn:aws:bedrock:*::foundation-model/*",
      "arn:aws:bedrock:${var.aws_region}:${data.aws_caller_identity.current.account_id}:inference-profile/*"
    ]
  }

  statement {
    sid    = "ApplyAttachedGuardrail"
    effect = "Allow"
    actions = [
      "bedrock:ApplyGuardrail"
    ]
    resources = [
      aws_bedrock_guardrail.scheduler_guardrail.guardrail_arn
    ]
  }

  statement {
    sid    = "ReadServiceGuidesBucket"
    effect = "Allow"
    actions = [
      "s3:GetObject",
      "s3:ListBucket"
    ]
    resources = [
      aws_s3_bucket.service_guides.arn,
      "${aws_s3_bucket.service_guides.arn}/*"
    ]
  }
}

resource "aws_iam_policy" "nestjs_bedrock_caller" {
  name        = "${var.project_name}-${var.environment}-nestjs-caller-policy"
  description = "Least-privilege IAM policy for NestJS Backend to invoke Bedrock Converse API, Guardrail, and Titan Embeddings v2"
  policy      = data.aws_iam_policy_document.nestjs_backend_bedrock_caller.json
}
