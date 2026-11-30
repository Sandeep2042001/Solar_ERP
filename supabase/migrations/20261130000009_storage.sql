-- =====================================================================
-- Solar EPC ERP · Phase 1 · 009 File storage (private bucket)
-- Photos (survey, milestone, challan) and documents (Aadhaar, WCR, SO ...).
-- Path convention: <module>/<record-id>/<file-name>
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('erp-files', 'erp-files', false, 10485760)   -- 10 MB max per file
on conflict (id) do nothing;

create policy "erp files read" on storage.objects for select to authenticated
  using (bucket_id = 'erp-files');

create policy "erp files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'erp-files');

-- Files are never overwritten or removed by normal users; admin only.
create policy "erp files admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'erp-files' and public.is_admin());
