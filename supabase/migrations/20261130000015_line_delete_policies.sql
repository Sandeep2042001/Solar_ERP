-- =====================================================================
-- Solar EPC ERP · Phase 1 · 015 Child-line delete policies
-- Editing a BOM / draft quote / requisition replaces its lines, so users
-- with edit permission on the module must be able to delete those lines.
-- Header records stay admin-only (or are never deleted).
-- =====================================================================

drop policy if exists bom_lines_delete on public.bom_lines;
create policy bom_lines_delete on public.bom_lines for delete to authenticated
  using (public.has_perm('survey','edit'));

drop policy if exists quote_lines_delete on public.quote_lines;
create policy quote_lines_delete on public.quote_lines for delete to authenticated
  using (public.has_perm('quotation','edit')
         and exists (select 1 from public.quotations q where q.id = quotation_id and q.status = 'draft'));

drop policy if exists quote_instalments_delete on public.quote_instalments;
create policy quote_instalments_delete on public.quote_instalments for delete to authenticated
  using (public.has_perm('quotation','edit')
         and exists (select 1 from public.quotations q where q.id = quotation_id and q.status = 'draft'));

drop policy if exists rfq_quotes_delete on public.rfq_quotes;
create policy rfq_quotes_delete on public.rfq_quotes for delete to authenticated
  using (public.has_perm('procurement','edit') or public.has_perm('procurement','create'));

drop policy if exists bom_template_lines_write on public.bom_template_lines;
create policy bom_template_lines_write on public.bom_template_lines for all to authenticated
  using (public.has_perm('settings','edit')) with check (public.has_perm('settings','edit'));
