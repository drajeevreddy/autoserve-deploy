-- Defaults the Postgres schema carried that the original MySQL translation
-- dropped (quoted function names such as "now"() were not recognised).
-- PostgreSQL relied on these during inserts; the application rarely sets the
-- columns itself. Safe to re-run.

SET NAMES utf8mb4;

-- created_at / updated_at and friends (DATETIME(6))
ALTER TABLE `activity_logs`            MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `appointments`             MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `appointments`             MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `audit_logs`               MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `auto_reminder_config`     MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `auto_reminder_config`     MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `auto_reminder_logs`       MODIFY COLUMN `processed_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `blood_sugar_logs`         MODIFY COLUMN `recorded_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `clinic_settings`          MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `clinic_settings`          MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `clinic_staff`             MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `clinics`                  MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `clinics`                  MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `consultations`            MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `consultations`            MODIFY COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `diabetes_assessments`     MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `diabetes_records`         MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `diabetes_records`         MODIFY COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `doctor_availability`      MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `doctor_availability`      MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `doctors`                  MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `doctors`                  MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `hba1c_records`            MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `inventory`                MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `inventory`                MODIFY COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `invoices`                 MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `invoices`                 MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_orders`               MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_orders`               MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_reports`              MODIFY COLUMN `ordered_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_reports`              MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_reports`              MODIFY COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_results`              MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `lab_tests`                MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `medicines`                MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `medicines`                MODIFY COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `notifications`            MODIFY COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_allergies`        MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_documents`        MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_documents`        MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_medical_history`  MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_notification_prefs` MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_notification_prefs` MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_timeline`         MODIFY COLUMN `event_date` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patient_timeline`         MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patients`                 MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `patients`                 MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `payments`                 MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `permissions`              MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `prescriptions`            MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `prescriptions`            MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `profiles`                 MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `profiles`                 MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);
ALTER TABLE `queue`                    MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `roles`                    MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `scheduled_reminders`      MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `soap_notes`               MODIFY COLUMN `created_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6);
ALTER TABLE `soap_notes`               MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6);

-- DATE columns that defaulted to CURRENT_DATE
ALTER TABLE `queue`                    MODIFY COLUMN `queue_date` DATE NOT NULL DEFAULT (CURRENT_DATE);
ALTER TABLE `consultations`            MODIFY COLUMN `consultation_date` DATE NOT NULL DEFAULT (CURRENT_DATE);
ALTER TABLE `diabetes_assessments`     MODIFY COLUMN `assessment_date` DATE DEFAULT (CURRENT_DATE);
ALTER TABLE `diabetes_records`         MODIFY COLUMN `recorded_at` DATE NOT NULL DEFAULT (CURRENT_DATE);

-- Generated identifier defaults (CON-YYYYMMDD-#### / LAB-YYYYMMDD-####)
ALTER TABLE `consultations` MODIFY COLUMN `consultation_id` VARCHAR(191) NOT NULL
  DEFAULT (CONCAT('CON-', DATE_FORMAT(NOW(), '%Y%m%d'), '-', LPAD(FLOOR(RAND() * 10000), 4, '0')));
ALTER TABLE `lab_reports`   MODIFY COLUMN `report_id` VARCHAR(191) NOT NULL
  DEFAULT (CONCAT('LAB-', DATE_FORMAT(NOW(), '%Y%m%d'), '-', LPAD(FLOOR(RAND() * 10000), 4, '0')));

-- Repair rows written while the defaults were missing (zero dates).
UPDATE `queue` SET `queue_date` = DATE(`created_at`) WHERE `queue_date` = '0000-00-00' OR `queue_date` IS NULL;
UPDATE `consultations` SET `consultation_date` = DATE(`created_at`) WHERE `consultation_date` = '0000-00-00' OR `consultation_date` IS NULL;
UPDATE `diabetes_assessments` SET `assessment_date` = DATE(`created_at`) WHERE `assessment_date` = '0000-00-00' OR `assessment_date` IS NULL;
UPDATE `diabetes_records` SET `recorded_at` = DATE(`created_at`) WHERE `recorded_at` = '0000-00-00' OR `recorded_at` IS NULL;
