-- Billing profile + per-line GST.
--
-- The invoice screen prints the clinic's own letterhead: name, tagline, address,
-- phone, GSTIN and UPI id. clinic_settings already carried name/address/phone, so
-- only the fields the letterhead needs are added here. Every column is nullable
-- and additive, so the existing settings screen and RLS policies are untouched.

ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS tagline TEXT;
ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS gstin TEXT;
ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS invoice_footer TEXT;
ALTER TABLE public.clinic_settings ADD COLUMN IF NOT EXISTS invoice_terms TEXT;

-- A bill can be issued without GST (a normal bill) even when the clinic is
-- registered; the flag is per invoice, the rate is per line.
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS gst_enabled BOOLEAN DEFAULT true;
ALTER TABLE public.invoice_items ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) DEFAULT 0;

COMMENT ON COLUMN public.clinic_settings.gstin IS 'Printed as GSTIN on invoices and receipts.';
COMMENT ON COLUMN public.clinic_settings.upi_id IS 'UPI VPA printed as a pay QR on invoices (e.g. clinic@bank).';
COMMENT ON COLUMN public.invoices.gst_enabled IS 'When false the invoice is a normal (non-GST) bill.';
COMMENT ON COLUMN public.invoice_items.gst_rate IS 'GST percent for this line; 0 means exempt/non-GST.';
