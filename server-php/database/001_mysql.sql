CREATE TABLE IF NOT EXISTS schema_migrations (
  version INT NOT NULL PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  display_name VARCHAR(100) NOT NULL DEFAULT '',
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY users_email_unique (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY user_sessions_user_id_idx (user_id),
  KEY user_sessions_expires_at_idx (expires_at),
  CONSTRAINT user_sessions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id VARCHAR(100) NOT NULL PRIMARY KEY,
  payload LONGTEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT user_preferences_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS releases (
  version VARCHAR(80) NOT NULL PRIMARY KEY,
  notes TEXT NOT NULL,
  minimum_version VARCHAR(80) NOT NULL DEFAULT '',
  mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  published_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS financial_records (
  id VARCHAR(100) NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  resource ENUM('accounts', 'transactions', 'budgets', 'goals') NOT NULL,
  payload LONGTEXT NOT NULL,
  version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, resource, id),
  KEY financial_records_user_resource_updated_idx (user_id, resource, updated_at DESC, id ASC),
  CONSTRAINT financial_records_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS financial_categories (
  id VARCHAR(100) NOT NULL PRIMARY KEY,
  user_id VARCHAR(100) NULL,
  name VARCHAR(60) NOT NULL,
  kind ENUM('income', 'expense', 'transfer') NOT NULL,
  color CHAR(7) NOT NULL DEFAULT '#0C8B5B',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY financial_categories_user_name_kind_unique (user_id, name, kind),
  KEY financial_categories_user_kind_idx (user_id, kind, name),
  CONSTRAINT financial_categories_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS shopping_items (
  id VARCHAR(100) NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  name VARCHAR(120) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  purchased BOOLEAN NOT NULL DEFAULT FALSE,
  version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, id),
  KEY shopping_items_user_status_updated_idx (user_id, purchased, updated_at DESC),
  CONSTRAINT shopping_items_quantity_check CHECK (quantity BETWEEN 1 AND 999),
  CONSTRAINT shopping_items_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS release_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id VARCHAR(100) NOT NULL,
  version VARCHAR(80) NOT NULL,
  action ENUM('published') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY release_audit_version_created_idx (version, created_at DESC),
  CONSTRAINT release_audit_actor_fk FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT release_audit_version_fk FOREIGN KEY (version) REFERENCES releases(version) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_hash CHAR(64) NOT NULL PRIMARY KEY,
  attempt_count SMALLINT UNSIGNED NOT NULL,
  window_started_at DATETIME NOT NULL,
  KEY auth_rate_limits_window_idx (window_started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_rate_limits (
  user_id VARCHAR(100) NOT NULL PRIMARY KEY,
  request_count SMALLINT UNSIGNED NOT NULL,
  window_started_at DATETIME NOT NULL,
  CONSTRAINT ai_rate_limits_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO financial_categories (id, name, kind, color) VALUES
  ('system-food', 'Food & drink', 'expense', '#2F9B6B'),
  ('system-groceries', 'Groceries', 'expense', '#78A96B'),
  ('system-housing', 'Housing', 'expense', '#D99B49'),
  ('system-transport', 'Transport', 'expense', '#5489A8'),
  ('system-health', 'Health', 'expense', '#BE7772'),
  ('system-utilities', 'Utilities', 'expense', '#8D7CAB'),
  ('system-shopping', 'Shopping', 'expense', '#C47D9B'),
  ('system-other-expense', 'Other', 'expense', '#839088'),
  ('system-salary', 'Salary', 'income', '#2F9B6B'),
  ('system-freelance', 'Freelance', 'income', '#5489A8'),
  ('system-other-income', 'Other income', 'income', '#839088'),
  ('system-transfer', 'Transfer', 'transfer', '#8D7CAB');
