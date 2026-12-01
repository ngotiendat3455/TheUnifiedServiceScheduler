locals {
  service_guides_dir   = "${path.module}/../../docs/service-guides"
  service_guide_files  = fileset(local.service_guides_dir, "SG-*.md")
  guides_bucket_prefix = "${var.project_name}-${var.environment}-guides-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket" "service_guides" {
  bucket        = substr(local.guides_bucket_prefix, 0, 63)
  force_destroy = var.environment != "prod"
}

resource "aws_s3_bucket_public_access_block" "service_guides" {
  bucket = aws_s3_bucket.service_guides.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "service_guides" {
  bucket = aws_s3_bucket.service_guides.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_object" "service_guide_markdown" {
  for_each = local.service_guide_files

  bucket       = aws_s3_bucket.service_guides.id
  key          = "service-guides/${each.value}"
  source       = "${local.service_guides_dir}/${each.value}"
  etag         = filemd5("${local.service_guides_dir}/${each.value}")
  content_type = "text/markdown; charset=utf-8"
}
