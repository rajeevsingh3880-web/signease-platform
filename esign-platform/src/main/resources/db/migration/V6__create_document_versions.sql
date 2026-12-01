-- Migration V6: Create document_versions table for embedded editor versioning & freeze support
CREATE TABLE IF NOT EXISTS document_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_number INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    source_format VARCHAR(30) NOT NULL DEFAULT 'RICH_TEXT',
    editor_content TEXT,
    header_text VARCHAR(500),
    footer_text VARCHAR(500),
    file_size BIGINT,
    sha256_hash VARCHAR(64),
    change_summary VARCHAR(500),
    frozen BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions(document_id, version_number DESC);
