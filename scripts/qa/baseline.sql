-- QA-only migration prerequisites missing from the checked-in shared app snapshot.
-- The Ops tables under test come from database/legacy and the numbered migrations.
ALTER TABLE settings ADD COLUMN description VARCHAR(255) DEFAULT NULL;
ALTER TABLE products RENAME COLUMN id TO product_id;
-- HR's historical foreign keys reference employee_key alone.
ALTER TABLE employees ADD UNIQUE KEY (id), DROP PRIMARY KEY,
    ADD COLUMN employee_key VARCHAR(12) NOT NULL, ADD PRIMARY KEY (employee_key);
-- The historical order, invoice, and chat migrations still need these stubs to replay.
ALTER TABLE orders ADD COLUMN payment_status VARCHAR(20) DEFAULT NULL,
    ADD COLUMN tracking_number VARCHAR(100) DEFAULT NULL, ADD COLUMN cancel_reason VARCHAR(255) DEFAULT NULL;

CREATE TABLE invoices (
    invoice_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_number VARCHAR(80) NOT NULL UNIQUE,
    order_id INT DEFAULT NULL,
    customer_name VARCHAR(190) DEFAULT NULL,
    customer_address TEXT,
    due_date DATE DEFAULT NULL,
    payment_method VARCHAR(30) DEFAULT NULL,
    delivery_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
    total DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE invoice_items (
    item_id INT AUTO_INCREMENT PRIMARY KEY,
    quantity DECIMAL(12,2) NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE quotes (
    quote_id INT AUTO_INCREMENT PRIMARY KEY,
    quoted_price DECIMAL(12,2) DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE queries (
    query_id INT AUTO_INCREMENT PRIMARY KEY,
    admin_reply TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE chat_messages (
    message_id INT AUTO_INCREMENT PRIMARY KEY,
    session_id INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE payroll (
    payroll_id INT AUTO_INCREMENT PRIMARY KEY,
    employee_key VARCHAR(12) NOT NULL,
    month VARCHAR(7) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    total_salary DECIMAL(10,2) NOT NULL DEFAULT 0,
    pf DECIMAL(10,2) NOT NULL DEFAULT 0,
    professional_tax DECIMAL(10,2) NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE attendance (
    attendance_id INT AUTO_INCREMENT PRIMARY KEY,
    source ENUM('manual','qr','auto') NOT NULL DEFAULT 'manual'
) ENGINE=InnoDB;

CREATE TABLE workflows (
    workflow_id INT AUTO_INCREMENT PRIMARY KEY,
    type VARCHAR(30) NOT NULL,
    stage VARCHAR(30) NOT NULL,
    requester_name VARCHAR(120) DEFAULT NULL,
    approver_name VARCHAR(120) DEFAULT NULL,
    due_date DATE DEFAULT NULL
) ENGINE=InnoDB;

CREATE TABLE workflow_history (
    history_id INT AUTO_INCREMENT PRIMARY KEY,
    actor_id INT DEFAULT NULL
) ENGINE=InnoDB;

-- Shared-region control-plane fixture used by TenantContext in local QA.
CREATE TABLE tenants (
    tenant_id INT PRIMARY KEY,
    slug VARCHAR(80) NOT NULL UNIQUE,
    custom_domain VARCHAR(255) DEFAULT NULL,
    status VARCHAR(20) NOT NULL,
    data_region VARCHAR(40) NOT NULL DEFAULT 'shared'
) ENGINE=InnoDB;

CREATE TABLE qa_fixture_state (
    tenant_id INT NOT NULL DEFAULT 1,
    fixture_key VARCHAR(40) PRIMARY KEY,
    fixture_value TEXT NOT NULL
) ENGINE=InnoDB;
