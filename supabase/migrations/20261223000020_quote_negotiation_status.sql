-- =====================================================================
-- Solar EPC ERP · 020 Quotation status: Negotiation
-- Kept in its own migration: a new enum value can only be used after commit.
-- =====================================================================
alter type public.quote_status add value if not exists 'negotiation' after 'sent';
