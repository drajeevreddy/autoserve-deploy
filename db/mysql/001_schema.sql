-- DocCare MySQL schema (generated from the Supabase/Postgres schema).
-- MySQL 8.0+, utf8mb4, InnoDB.
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36),
  `action` TEXT NOT NULL,
  `resource_type` TEXT NOT NULL,
  `resource_id` TEXT,
  `details` JSON DEFAULT ('{}'),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `clinic_id` CHAR(36),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `appointments` (
  `id` CHAR(36) NOT NULL,
  `clinic_id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `doctor_id` CHAR(36),
  `title` TEXT NOT NULL,
  `description` TEXT,
  `appointment_date` DATE NOT NULL,
  `start_time` TIME NOT NULL DEFAULT '09:00:00',
  `end_time` TIME NOT NULL DEFAULT '09:30:00',
  `status` VARCHAR(32) DEFAULT 'scheduled',
  `type` TEXT,
  `notes` TEXT,
  `created_by` CHAR(36),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `patient_name` TEXT,
  `doctor_name` TEXT,
  `appointment_time` TEXT,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` CHAR(36) NOT NULL,
  `actor_id` CHAR(36),
  `actor_email` TEXT NOT NULL,
  `actor_role` VARCHAR(32) NOT NULL,
  `action` TEXT NOT NULL,
  `resource_type` TEXT NOT NULL,
  `resource_id` CHAR(36),
  `old_values` JSON,
  `new_values` JSON,
  `metadata` JSON DEFAULT ('{}'),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auto_reminder_config` (
  `id` CHAR(36) NOT NULL,
  `enabled` TINYINT(1) DEFAULT 0,
  `default_channel` TEXT DEFAULT 'both',
  `first_reminder_hours` INT DEFAULT 24,
  `second_reminder_hours` INT DEFAULT 1,
  `window_start_hour` INT DEFAULT 9,
  `window_end_hour` INT DEFAULT 20,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `clinic_id` CHAR(36),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auto_reminder_logs` (
  `id` CHAR(36) NOT NULL,
  `processed_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `reminders_queued` INT DEFAULT 0,
  `reminders_sent` INT DEFAULT 0,
  `errors` INT DEFAULT 0,
  `details` JSON DEFAULT ('{}'),
  `clinic_id` CHAR(36),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `blood_sugar_logs` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `recorded_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `value` DECIMAL(5,1) NOT NULL,
  `type` TEXT,
  `notes` TEXT,
  PRIMARY KEY (`id`),
  CONSTRAINT `blood_sugar_logs_type_check` CHECK ((`type` IN ('fasting', 'post_prandial', 'random', 'bedtime')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `clinic_settings` (
  `id` CHAR(36) NOT NULL,
  `clinic_name` TEXT,
  `license_number` TEXT,
  `phone` TEXT,
  `email` TEXT,
  `address` TEXT,
  `city` TEXT,
  `state` TEXT,
  `zip_code` TEXT,
  `working_hours` JSON DEFAULT ('{}'),
  `gst_percentage` DECIMAL(5,2) DEFAULT 0,
  `consultation_fee` DECIMAL(10,2) DEFAULT 0,
  `followup_fee` DECIMAL(10,2) DEFAULT 0,
  `currency` TEXT DEFAULT 'INR',
  `appointment_duration` INT DEFAULT 30,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `nvidia_api_key` TEXT,
  `clinic_id` CHAR(36),
  `tagline` TEXT,
  `gstin` TEXT,
  `upi_id` TEXT,
  `logo_url` TEXT,
  `invoice_footer` TEXT,
  `invoice_terms` TEXT,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `clinic_staff` (
  `id` CHAR(36) NOT NULL,
  `clinic_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36),
  `role` VARCHAR(191) NOT NULL,
  `is_primary` TINYINT(1) DEFAULT 0,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `clinic_staff_clinic_id_user_id_key` (`clinic_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `clinics` (
  `id` CHAR(36) NOT NULL,
  `name` TEXT NOT NULL,
  `address` TEXT,
  `city` TEXT,
  `state` TEXT,
  `zip_code` TEXT,
  `phone` TEXT,
  `email` TEXT,
  `license_number` TEXT,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `consultations` (
  `id` CHAR(36) NOT NULL,
  `consultation_id` VARCHAR(191) NOT NULL DEFAULT (CONCAT('CON-', DATE_FORMAT(NOW(), '%Y%m%d'), '-', LPAD(FLOOR(RAND() * 10000), 4, '0'))),
  `appointment_id` CHAR(36),
  `patient_id` CHAR(36) NOT NULL,
  `doctor_id` CHAR(36) NOT NULL,
  `consultation_date` DATE NOT NULL DEFAULT (CURRENT_DATE),
  `subjective` TEXT,
  `objective` TEXT,
  `assessment` TEXT,
  `plan` TEXT,
  `vital_signs` JSON DEFAULT ('{}'),
  `diagnosis` JSON DEFAULT ('[]'),
  `treatment_plan` TEXT,
  `follow_up_date` DATE,
  `notes` TEXT,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `consultations_consultation_id_key` (`consultation_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diabetes_assessments` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `doctor_id` CHAR(36),
  `hba1c` DECIMAL(4,1),
  `fasting_glucose` DECIMAL(5,1),
  `post_prandial_glucose` DECIMAL(5,1),
  `egfr` DECIMAL(5,1),
  `ascvd_risk` DECIMAL(5,2),
  `bmi` DECIMAL(4,1),
  `assessment_date` DATE DEFAULT (CURRENT_DATE),
  `notes` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diabetes_records` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36) NOT NULL,
  `record_type` VARCHAR(191) NOT NULL,
  `recorded_at` DATE NOT NULL DEFAULT (CURRENT_DATE),
  `value` DECIMAL(10,2) NOT NULL,
  `unit` TEXT,
  `notes` TEXT,
  `recorded_by` CHAR(36),
  `context` JSON DEFAULT ('{}'),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `diabetes_records_record_type_check` CHECK ((`record_type` IN ('glucose_fasting', 'glucose_postprandial', 'glucose_random', 'hba1c', 'weight', 'bmi', 'blood_pressure', 'egfr', 'ascvd_risk', 'bmi')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `doctor_availability` (
  `id` CHAR(36) NOT NULL,
  `doctor_id` CHAR(36),
  `day_of_week` VARCHAR(191) NOT NULL,
  `start_time` TIME NOT NULL DEFAULT '09:00:00',
  `end_time` TIME NOT NULL DEFAULT '17:00:00',
  `is_available` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `doctor_availability_doctor_id_day_of_week_key` (`doctor_id`, `day_of_week`),
  CONSTRAINT `doctor_availability_day_of_week_check` CHECK ((`day_of_week` IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `doctors` (
  `id` CHAR(36) NOT NULL,
  `name` TEXT NOT NULL,
  `specialization` TEXT DEFAULT 'General',
  `phone` TEXT,
  `email` TEXT,
  `status` TEXT DEFAULT 'active',
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `clinic_id` CHAR(36) NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `doctors_status_check` CHECK ((`status` IN ('active', 'inactive', 'on_leave')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hba1c_records` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `value` DECIMAL(4,1) NOT NULL,
  `date` DATE NOT NULL,
  `lab_order_id` CHAR(36),
  `notes` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `inventory` (
  `id` CHAR(36) NOT NULL,
  `medicine_id` CHAR(36) NOT NULL,
  `batch_number` TEXT NOT NULL,
  `quantity` INT NOT NULL DEFAULT 0,
  `unit` TEXT NOT NULL DEFAULT 'pieces',
  `purchase_price` DECIMAL(10,2) NOT NULL,
  `selling_price` DECIMAL(10,2) NOT NULL,
  `expiry_date` DATE NOT NULL,
  `supplier` TEXT,
  `location` TEXT,
  `reorder_level` INT DEFAULT 10,
  `created_by` CHAR(36),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `inventory_purchase_price_check` CHECK ((`purchase_price` >= 0)),
  CONSTRAINT `inventory_quantity_check` CHECK ((`quantity` >= 0)),
  CONSTRAINT `inventory_selling_price_check` CHECK ((`selling_price` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `invoice_items` (
  `id` CHAR(36) NOT NULL,
  `invoice_id` CHAR(36),
  `description` TEXT NOT NULL,
  `quantity` INT DEFAULT 1,
  `unit_price` DECIMAL(10,2) DEFAULT 0,
  `total` DECIMAL(10,2) DEFAULT 0,
  `type` TEXT,
  `gst_rate` DECIMAL(5,2) DEFAULT 0,
  PRIMARY KEY (`id`),
  CONSTRAINT `invoice_items_type_check` CHECK ((`type` IN ('consultation', 'lab_test', 'procedure', 'medicine', 'other')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `invoices` (
  `id` CHAR(36) NOT NULL,
  `clinic_id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `invoice_number` VARCHAR(191) NOT NULL,
  `status` VARCHAR(32) DEFAULT 'draft',
  `subtotal` DECIMAL(10,2) DEFAULT 0,
  `tax_percentage` DECIMAL(5,2) DEFAULT 0,
  `tax_amount` DECIMAL(10,2) DEFAULT 0,
  `discount` DECIMAL(10,2) DEFAULT 0,
  `total` DECIMAL(10,2) DEFAULT 0,
  `due_date` DATE,
  `paid_at` DATETIME(6),
  `payment_method` TEXT,
  `notes` TEXT,
  `created_by` CHAR(36),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `date` DATE,
  `patient_name` TEXT,
  `status_text` TEXT DEFAULT 'pending',
  `gst_enabled` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `invoices_invoice_number_key` (`invoice_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lab_orders` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `doctor_id` CHAR(36),
  `appointment_id` CHAR(36),
  `lab_technician_id` CHAR(36),
  `status` TEXT DEFAULT 'ordered',
  `priority` TEXT DEFAULT 'routine',
  `notes` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `patient_name` TEXT,
  `test_name` TEXT,
  `doctor_name` TEXT,
  `result` TEXT,
  `ref_range` TEXT,
  `unit` TEXT,
  `is_abnormal` TINYINT(1) DEFAULT 0,
  PRIMARY KEY (`id`),
  CONSTRAINT `lab_orders_priority_check` CHECK ((`priority` IN ('routine', 'urgent', 'stat'))),
  CONSTRAINT `lab_orders_status_check` CHECK ((`status` IN ('ordered', 'sample_collected', 'in_progress', 'completed', 'cancelled')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lab_reports` (
  `id` CHAR(36) NOT NULL,
  `report_id` VARCHAR(191) NOT NULL DEFAULT (CONCAT('LAB-', DATE_FORMAT(NOW(), '%Y%m%d'), '-', LPAD(FLOOR(RAND() * 10000), 4, '0'))),
  `test_id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36) NOT NULL,
  `ordered_by` CHAR(36) NOT NULL,
  `reported_by` CHAR(36),
  `status` VARCHAR(32) NOT NULL DEFAULT 'ordered',
  `results` JSON DEFAULT ('{}'),
  `interpretation` TEXT,
  `comments` TEXT,
  `attachment_url` TEXT,
  `ordered_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `collected_at` DATETIME(6),
  `reported_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `lab_reports_report_id_key` (`report_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lab_results` (
  `id` CHAR(36) NOT NULL,
  `lab_order_id` CHAR(36),
  `lab_test_id` CHAR(36),
  `result_value` TEXT,
  `reference_range` TEXT,
  `unit` TEXT,
  `is_abnormal` TINYINT(1) DEFAULT 0,
  `notes` TEXT,
  `performed_by` CHAR(36),
  `verified_by` CHAR(36),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `lab_tests` (
  `id` CHAR(36) NOT NULL,
  `name` TEXT NOT NULL,
  `category` TEXT,
  `sample_type` TEXT,
  `instructions` TEXT,
  `price` DECIMAL(10,2) DEFAULT 0,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `clinic_id` CHAR(36),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `medicines` (
  `id` CHAR(36) NOT NULL,
  `name` TEXT NOT NULL,
  `generic_name` TEXT,
  `brand` TEXT,
  `category` TEXT,
  `dosage_form` TEXT NOT NULL DEFAULT 'tablet',
  `strength` TEXT NOT NULL DEFAULT '-',
  `unit` TEXT NOT NULL,
  `manufacturer` TEXT,
  `description` TEXT,
  `requires_prescription` TINYINT(1) DEFAULT 1,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `stock_quantity` INT DEFAULT 0,
  `reorder_level` INT DEFAULT 10,
  `selling_price` DECIMAL(10,2) DEFAULT 0,
  `unit_price` DECIMAL(10,2) DEFAULT 0,
  `clinic_id` CHAR(36) NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `medicines_dosage_form_check` CHECK ((`dosage_form` IN ('tablet', 'capsule', 'syrup', 'injection', 'cream', 'drops', 'inhaler', 'patch', 'powder', 'other')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36),
  `type` VARCHAR(32) NOT NULL DEFAULT 'info',
  `title` TEXT NOT NULL,
  `message` TEXT NOT NULL,
  `data` JSON DEFAULT ('{}'),
  `is_read` TINYINT(1) DEFAULT 0,
  `read_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_allergies` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `allergen` TEXT NOT NULL,
  `severity` TEXT,
  `reaction` TEXT,
  `notes` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `patient_allergies_severity_check` CHECK ((`severity` IN ('mild', 'moderate', 'severe')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_documents` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `name` TEXT NOT NULL,
  `file_name` TEXT NOT NULL,
  `file_size` INT DEFAULT 0,
  `file_type` TEXT DEFAULT 'application/octet-stream',
  `category` TEXT DEFAULT 'other',
  `storage_path` TEXT NOT NULL,
  `description` TEXT,
  `uploaded_by` CHAR(36),
  `is_shared` TINYINT(1) DEFAULT 0,
  `shared_with_patient` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `patient_documents_category_check` CHECK ((`category` IN ('report', 'prescription', 'lab_result', 'imaging', 'consent', 'identification', 'insurance', 'other')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_medical_history` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `condition_name` TEXT NOT NULL,
  `diagnosis_date` DATE,
  `is_chronic` TINYINT(1) DEFAULT 0,
  `notes` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_notification_prefs` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `email_notifications` TINYINT(1) DEFAULT 1,
  `sms_notifications` TINYINT(1) DEFAULT 1,
  `reminder_hours_before` INT DEFAULT 24,
  `second_reminder_hours` INT DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `patient_notification_prefs_patient_id_key` (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_timeline` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `event_type` TEXT,
  `title` TEXT NOT NULL,
  `description` TEXT,
  `event_date` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `created_by` CHAR(36),
  `metadata` JSON DEFAULT ('{}'),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `patient_timeline_event_type_check` CHECK ((`event_type` IN ('appointment', 'lab_report', 'prescription', 'admission', 'note', 'billing', 'vaccination')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patients` (
  `id` CHAR(36) NOT NULL,
  `clinic_id` CHAR(36) NOT NULL,
  `first_name` VARCHAR(191) NOT NULL,
  `last_name` VARCHAR(191) NOT NULL,
  `date_of_birth` DATE,
  `gender` TEXT,
  `phone` VARCHAR(191),
  `email` TEXT,
  `address` TEXT,
  `city` TEXT,
  `state` TEXT,
  `zip_code` TEXT,
  `blood_group` TEXT,
  `height_cm` DECIMAL(5,1),
  `weight_kg` DECIMAL(5,1),
  `occupation` TEXT,
  `emergency_contact_name` TEXT,
  `emergency_contact_phone` TEXT,
  `insurance_provider` TEXT,
  `insurance_id` TEXT,
  `insurance_group` TEXT,
  `consent_form_signed` TINYINT(1) DEFAULT 0,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `diagnosis` TEXT,
  `last_visit` DATE,
  `status` TEXT DEFAULT 'active',
  `is_walk_in` TINYINT(1) DEFAULT 0,
  `auth_user_id` CHAR(36),
  PRIMARY KEY (`id`),
  CONSTRAINT `patients_gender_check` CHECK ((`gender` IN ('male', 'female', 'other')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id` CHAR(36) NOT NULL,
  `invoice_id` CHAR(36),
  `amount` DECIMAL(10,2) NOT NULL,
  `payment_method` TEXT,
  `reference_number` TEXT,
  `notes` TEXT,
  `received_by` CHAR(36),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  CONSTRAINT `payments_payment_method_check` CHECK ((`payment_method` IN ('cash', 'card', 'upi', 'insurance', 'bank_transfer')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `permissions` (
  `id` CHAR(36) NOT NULL,
  `role_id` CHAR(36),
  `module` VARCHAR(191) NOT NULL,
  `action` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `permissions_role_id_module_action_key` (`role_id`, `module`, `action`),
  CONSTRAINT `permissions_action_check` CHECK ((`action` IN ('create', 'read', 'update', 'delete', 'all')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `prescription_items` (
  `id` CHAR(36) NOT NULL,
  `prescription_id` CHAR(36),
  `medicine_name` TEXT NOT NULL,
  `dosage` TEXT,
  `frequency` TEXT,
  `duration` TEXT,
  `route` TEXT DEFAULT 'oral',
  `instructions` TEXT,
  `quantity` INT,
  `refills` INT DEFAULT 0,
  `is_active` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `prescriptions` (
  `id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `doctor_id` CHAR(36),
  `appointment_id` CHAR(36),
  `diagnosis` TEXT,
  `notes` TEXT,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `patient_name` TEXT,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `profiles` (
  `id` CHAR(36) NOT NULL,
  `email` TEXT,
  `full_name` TEXT NOT NULL,
  `role` VARCHAR(191) NOT NULL DEFAULT 'patient',
  `avatar_url` TEXT,
  `phone` TEXT,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `queue` (
  `id` CHAR(36) NOT NULL,
  `clinic_id` CHAR(36) NOT NULL,
  `patient_id` CHAR(36),
  `appointment_id` CHAR(36),
  `priority` TEXT DEFAULT 'normal',
  `status` TEXT DEFAULT 'waiting',
  `token_number` INT NOT NULL,
  `called_at` DATETIME(6),
  `completed_at` DATETIME(6),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `patient_name` TEXT,
  `doctor_name` TEXT,
  `token` TEXT,
  `is_walk_in` TINYINT(1) DEFAULT 0,
  `queue_date` DATE NOT NULL DEFAULT (CURRENT_DATE),
  PRIMARY KEY (`id`),
  CONSTRAINT `queue_priority_check` CHECK ((`priority` IN ('normal', 'urgent', 'emergency'))),
  CONSTRAINT `queue_status_check` CHECK ((`status` IN ('waiting', 'called', 'in_consultation', 'completed', 'skipped', 'checked_in')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `roles` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `description` TEXT,
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `roles_name_key` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `scheduled_reminders` (
  `id` CHAR(36) NOT NULL,
  `appointment_id` CHAR(36),
  `channel` TEXT DEFAULT 'both',
  `first_reminder_scheduled_at` DATETIME(6),
  `second_reminder_scheduled_at` DATETIME(6),
  `first_reminder_sent_at` DATETIME(6),
  `second_reminder_sent_at` DATETIME(6),
  `status` VARCHAR(191) DEFAULT 'pending',
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `soap_notes` (
  `id` CHAR(36) NOT NULL,
  `appointment_id` CHAR(36),
  `patient_id` CHAR(36),
  `doctor_id` CHAR(36),
  `subjective` TEXT,
  `objective` TEXT,
  `assessment` TEXT,
  `plan` TEXT,
  `diagnosis` TEXT,
  `icd_codes` TEXT,
  `vitals` JSON DEFAULT ('{}'),
  `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
  `status` VARCHAR(191) NOT NULL DEFAULT 'draft',
  PRIMARY KEY (`id`),
  CONSTRAINT `soap_notes_status_check` CHECK ((`status` IN ('draft', 'completed')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX `idx_activity_logs_clinic` ON `activity_logs` (`clinic_id`);
CREATE INDEX `idx_activity_logs_user` ON `activity_logs` (`user_id`);

CREATE INDEX `idx_appointments_clinic` ON `appointments` (`clinic_id`);
CREATE INDEX `idx_appointments_date` ON `appointments` (`appointment_date`);
CREATE INDEX `idx_appointments_doctor` ON `appointments` (`doctor_id`);
CREATE INDEX `idx_appointments_patient` ON `appointments` (`patient_id`);
CREATE INDEX `idx_appointments_status` ON `appointments` (`status`);

CREATE INDEX `idx_auto_reminder_config_clinic` ON `auto_reminder_config` (`clinic_id`);

CREATE INDEX `idx_auto_reminder_logs_clinic` ON `auto_reminder_logs` (`clinic_id`);
CREATE INDEX `idx_auto_reminder_logs_processed` ON `auto_reminder_logs` (`processed_at`);

CREATE INDEX `idx_clinic_settings_clinic` ON `clinic_settings` (`clinic_id`);

CREATE INDEX `idx_clinic_staff_user_clinic` ON `clinic_staff` (`user_id`, `clinic_id`);

CREATE INDEX `idx_consultations_doctor` ON `consultations` (`doctor_id`);
CREATE INDEX `idx_consultations_patient` ON `consultations` (`patient_id`);

CREATE INDEX `idx_diabetes_patient` ON `diabetes_records` (`patient_id`);
CREATE INDEX `idx_diabetes_type_date` ON `diabetes_records` (`record_type`, `recorded_at`);

CREATE INDEX `idx_doctors_clinic` ON `doctors` (`clinic_id`);

CREATE INDEX `idx_inventory_expiry` ON `inventory` (`expiry_date`);
CREATE INDEX `idx_inventory_medicine` ON `inventory` (`medicine_id`);

CREATE INDEX `idx_lab_reports_patient` ON `lab_reports` (`patient_id`);
CREATE INDEX `idx_lab_reports_test` ON `lab_reports` (`test_id`);

CREATE INDEX `idx_lab_tests_clinic` ON `lab_tests` (`clinic_id`);

CREATE INDEX `idx_medicines_clinic` ON `medicines` (`clinic_id`);

CREATE INDEX `idx_notifications_user` ON `notifications` (`user_id`, `is_read`);

CREATE INDEX `idx_patients_auth_user` ON `patients` (`auth_user_id`);
CREATE INDEX `idx_patients_clinic` ON `patients` (`clinic_id`);
CREATE INDEX `idx_patients_name` ON `patients` (`last_name`, `first_name`);
CREATE INDEX `idx_patients_phone` ON `patients` (`phone`);

CREATE INDEX `idx_queue_clinic_date` ON `queue` (`clinic_id`, `queue_date`);
CREATE UNIQUE INDEX `queue_token_per_clinic_day` ON `queue` (`clinic_id`, `queue_date`, `token_number`);

CREATE INDEX `idx_scheduled_reminders_appointment` ON `scheduled_reminders` (`appointment_id`);
CREATE INDEX `idx_scheduled_reminders_appt` ON `scheduled_reminders` (`appointment_id`);
CREATE INDEX `idx_scheduled_reminders_status` ON `scheduled_reminders` (`status`);

CREATE INDEX `idx_soap_notes_patient_created` ON `soap_notes` (`patient_id`, `created_at`);
CREATE INDEX `idx_soap_notes_status` ON `soap_notes` (`status`);

ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `appointments` ADD CONSTRAINT `appointments_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `auto_reminder_config` ADD CONSTRAINT `auto_reminder_config_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `auto_reminder_logs` ADD CONSTRAINT `auto_reminder_logs_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `blood_sugar_logs` ADD CONSTRAINT `blood_sugar_logs_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `clinic_settings` ADD CONSTRAINT `clinic_settings_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `clinic_staff` ADD CONSTRAINT `clinic_staff_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;
ALTER TABLE `clinic_staff` ADD CONSTRAINT `clinic_staff_role_fkey` FOREIGN KEY (`role`) REFERENCES `roles`(`name`) ON DELETE RESTRICT;
ALTER TABLE `clinic_staff` ADD CONSTRAINT `clinic_staff_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `diabetes_assessments` ADD CONSTRAINT `diabetes_assessments_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `diabetes_assessments` ADD CONSTRAINT `diabetes_assessments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `doctor_availability` ADD CONSTRAINT `doctor_availability_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON DELETE RESTRICT;

ALTER TABLE `doctors` ADD CONSTRAINT `doctors_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `hba1c_records` ADD CONSTRAINT `hba1c_records_lab_order_id_fkey` FOREIGN KEY (`lab_order_id`) REFERENCES `lab_orders`(`id`) ON DELETE RESTRICT;
ALTER TABLE `hba1c_records` ADD CONSTRAINT `hba1c_records_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `inventory` ADD CONSTRAINT `inventory_medicine_id_fkey` FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON DELETE RESTRICT;

ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT;

ALTER TABLE `invoices` ADD CONSTRAINT `invoices_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `lab_orders` ADD CONSTRAINT `lab_orders_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_orders` ADD CONSTRAINT `lab_orders_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_orders` ADD CONSTRAINT `lab_orders_lab_technician_id_fkey` FOREIGN KEY (`lab_technician_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_orders` ADD CONSTRAINT `lab_orders_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `lab_results` ADD CONSTRAINT `lab_results_lab_order_id_fkey` FOREIGN KEY (`lab_order_id`) REFERENCES `lab_orders`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_results` ADD CONSTRAINT `lab_results_lab_test_id_fkey` FOREIGN KEY (`lab_test_id`) REFERENCES `lab_tests`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_results` ADD CONSTRAINT `lab_results_performed_by_fkey` FOREIGN KEY (`performed_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `lab_results` ADD CONSTRAINT `lab_results_verified_by_fkey` FOREIGN KEY (`verified_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `lab_tests` ADD CONSTRAINT `lab_tests_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `medicines` ADD CONSTRAINT `medicines_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patient_allergies` ADD CONSTRAINT `patient_allergies_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patient_documents` ADD CONSTRAINT `patient_documents_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;
ALTER TABLE `patient_documents` ADD CONSTRAINT `patient_documents_uploaded_by_fkey` FOREIGN KEY (`uploaded_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patient_medical_history` ADD CONSTRAINT `patient_medical_history_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patient_notification_prefs` ADD CONSTRAINT `patient_notification_prefs_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patient_timeline` ADD CONSTRAINT `patient_timeline_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `patient_timeline` ADD CONSTRAINT `patient_timeline_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `patients` ADD CONSTRAINT `patients_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;

ALTER TABLE `payments` ADD CONSTRAINT `payments_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT;
ALTER TABLE `payments` ADD CONSTRAINT `payments_received_by_fkey` FOREIGN KEY (`received_by`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `permissions` ADD CONSTRAINT `permissions_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT;

ALTER TABLE `prescription_items` ADD CONSTRAINT `prescription_items_prescription_id_fkey` FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions`(`id`) ON DELETE RESTRICT;

ALTER TABLE `prescriptions` ADD CONSTRAINT `prescriptions_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE RESTRICT;
ALTER TABLE `prescriptions` ADD CONSTRAINT `prescriptions_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `prescriptions` ADD CONSTRAINT `prescriptions_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `profiles` ADD CONSTRAINT `profiles_role_fkey` FOREIGN KEY (`role`) REFERENCES `roles`(`name`) ON DELETE RESTRICT;

ALTER TABLE `queue` ADD CONSTRAINT `queue_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE RESTRICT;
ALTER TABLE `queue` ADD CONSTRAINT `queue_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT;
ALTER TABLE `queue` ADD CONSTRAINT `queue_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

ALTER TABLE `scheduled_reminders` ADD CONSTRAINT `scheduled_reminders_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE RESTRICT;

ALTER TABLE `soap_notes` ADD CONSTRAINT `soap_notes_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE RESTRICT;
ALTER TABLE `soap_notes` ADD CONSTRAINT `soap_notes_doctor_id_fkey` FOREIGN KEY (`doctor_id`) REFERENCES `profiles`(`id`) ON DELETE RESTRICT;
ALTER TABLE `soap_notes` ADD CONSTRAINT `soap_notes_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT;

SET FOREIGN_KEY_CHECKS = 1;
