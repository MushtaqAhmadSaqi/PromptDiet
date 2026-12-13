-- PromptDiet Supabase Schema & Row Level Security (RLS) Setup
-- Run in Supabase SQL Editor when enabling cloud persistence.

CREATE TABLE IF NOT EXISTS prompt_templates (
    id              TEXT PRIMARY KEY,
    workspace_id    TEXT NOT NULL DEFAULT 'local',
    name            TEXT NOT NULL,
    content         TEXT NOT NULL,
    content_type    TEXT NOT NULL CHECK (content_type IN ('log', 'json', 'prompt')),
    tags            TEXT DEFAULT '[]',
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS compression_runs (
    id                      TEXT PRIMARY KEY,
    workspace_id            TEXT NOT NULL DEFAULT 'local',
    template_id             TEXT REFERENCES prompt_templates(id) ON DELETE SET NULL,
    content_type            TEXT NOT NULL,
    strategy                TEXT DEFAULT 'balanced',
    original_chars          INTEGER DEFAULT 0,
    compressed_chars        INTEGER DEFAULT 0,
    original_tokens         INTEGER NOT NULL,
    compressed_tokens       INTEGER NOT NULL,
    token_reduction_pct     REAL NOT NULL,
    estimated_cost_saved    REAL NOT NULL,
    processing_time_ms      REAL NOT NULL,
    stages_applied          TEXT NOT NULL,
    cache_violations_count  INTEGER DEFAULT 0,
    created_at              TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_templates_workspace_updated
    ON prompt_templates (workspace_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_runs_workspace_created
    ON compression_runs (workspace_id, created_at DESC);

-- Enable Row Level Security (RLS) so anonymous keys cannot read across workspaces
ALTER TABLE prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE compression_runs ENABLE ROW LEVEL SECURITY;

-- Deny all direct anon/authenticated access unless explicitly using server-side service role
-- or authenticated user matching workspace_id = auth.uid()::text
CREATE POLICY "Users manage own templates"
    ON prompt_templates
    FOR ALL
    USING (auth.uid()::text = workspace_id)
    WITH CHECK (auth.uid()::text = workspace_id);

CREATE POLICY "Users manage own compression runs"
    ON compression_runs
    FOR ALL
    USING (auth.uid()::text = workspace_id)
    WITH CHECK (auth.uid()::text = workspace_id);
