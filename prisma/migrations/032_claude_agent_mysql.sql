UPDATE tenant_settings SET llm_provider = 'gemini' WHERE llm_provider IS NULL;

ALTER TABLE tenant_settings
  MODIFY COLUMN llm_provider VARCHAR(50) NOT NULL DEFAULT 'gemini';
