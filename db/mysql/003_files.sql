-- Patient document bytes (replaces the Supabase Storage bucket).
-- Keeping the files next to their rows means a single database backup restores
-- both the record and the file, with no separate object store to configure.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `files` (
  `path` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(191) NOT NULL DEFAULT 'application/octet-stream',
  `size_bytes` INT NOT NULL DEFAULT 0,
  `data` LONGBLOB NOT NULL,
  `uploaded_by` CHAR(36),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`path`),
  KEY `idx_files_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
