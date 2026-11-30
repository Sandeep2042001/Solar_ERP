-- Acceptance scenarios (spec section 17) at database level.
-- Runs inside one transaction and rolls back: safe on any database.
--   psql "$DB_URL" -f supabase/tests/acceptance.sql
-- Each check prints PASS / FAIL.
\set ON_ERROR_STOP off
\pset tuples_only on
begin;

create temp table t_result (n serial, name text, ok boolean, detail text);
grant all on t_result to authenticated;
grant all on sequence t_result_n_seq to authenticated;
create or replace function pg_temp.check(p_name text, p_ok boolean, p_detail text default null) returns void
language sql as $$ insert into t_result (name, ok, detail) values (p_name, p_ok, p_detail) $$;
-- Run a statement that SHOULD fail; record PASS if it raises with the expected text.
create or replace function pg_temp.expect_error(p_name text, p_sql text, p_like text) returns void
language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_name, false, 'no error raised');
exception when others then
  perform pg_temp.check(p_name, sqlerrm ilike '%' || p_like || '%', sqlerrm);
end $$;
create or replace function pg_temp.as_user(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select user_id from t_users where alias = p_email), 'role', 'authenticated')::text, true);
end $$;

-- Uses the mock users from scripts/seed-mock.mjs and the Owner account.
create temp table t_users (alias text primary key, user_id uuid);
grant select on t_users to authenticated;
insert into t_users values
  ('t-owner@test.test', (select ur.user_id from user_roles ur join roles r on r.id = ur.role_id where r.code = 'admin' limit 1)),
  ('t-sales1@test.test', (select id from profiles where email = 'sales1@padmanaabh.test')),
  ('t-sales2@test.test', (select id from profiles where email = 'sales2@padmanaabh.test')),
  ('t-pa@test.test', (select id from profiles where email = 'purchase.accounts@padmanaabh.test'));
select pg_temp.check('mock users exist (run scripts/seed-mock.mjs first)', (select count(user_id) = 4 from t_users));

-- Masters for the test
insert into items (code, name, make, category, unit, gst_rate, is_serialised, standard_rate) values
  ('T-PNL', 'T panel 545', 'Waaree', 'panel', 'Nos', 5, true, 14500),
  ('T-INV', 'T inverter 3kW', 'Growatt', 'inverter', 'Nos', 5, true, 24000),
  ('T-STR', 'T structure', 'Local', 'structure', 'kW', 18, false, 6500);
insert into vendors (name, state_code) values ('T Vendor A', '08'), ('T Vendor B', '08');

-- ---------------------------------------------------------------- Scenario 12: permissions
select pg_temp.as_user('t-sales1@test.test');
set local role authenticated;
insert into leads (customer_name, mobile, state_code, source_id, segment, assigned_to, follow_up_date)
values ('T Customer', '9811199999', '08', (select id from lead_sources limit 1), 'residential',
        (select user_id from t_users where alias = 't-sales1@test.test'), current_date + 1);
select pg_temp.as_user('t-sales2@test.test');
select pg_temp.check('12 sales exec cannot see another exec''s lead', (select count(*) from leads where mobile = '9811199999') = 0);
select pg_temp.check('12 sales exec cannot approve PO', not has_perm('procurement', 'approve'));
select pg_temp.as_user('t-pa@test.test');
select pg_temp.check('12 purchase+accounts user can do both', has_perm('procurement','create') and has_perm('payments','create'));
reset role;

-- ---------------------------------------------------------------- Survey + BOM + quotation (as owner)
select pg_temp.as_user('t-owner@test.test');
set local role authenticated;
insert into surveys (lead_id, engineer_id, scheduled_at)
select id, (select user_id from t_users where alias = 't-owner@test.test'), now() from leads where mobile = '9811199999';
select pg_temp.expect_error('Survey completion needs 4 photos',
  $$update surveys set status = 'completed', recommended_kwp = 3 where lead_id = (select id from leads where mobile = '9811199999')$$, '4 photos');
insert into boms (lead_id, system_type, kwp, status)
select id, 'on_grid', 3, 'approved' from leads where mobile = '9811199999';
insert into bom_lines (bom_id, item_id, quantity, unit)
select b.id, i.id, case i.code when 'T-PNL' then 6 when 'T-INV' then 1 else 3 end, i.unit
from boms b, items i where b.lead_id = (select id from leads where mobile = '9811199999') and i.code like 'T-%';

-- quotation: subtotal 1,30,500; 8% discount → needs approval (scenario 10)
insert into quotations (quote_no, lead_id, bom_id, salesperson_id, kwp, system_type, subtotal, discount_type, discount_value,
  discount_amount, cgst, sgst, grand_total, central_subsidy, state_subsidy, place_of_supply, status)
select next_doc_number('QT'), l.id, b.id, auth.uid(), 3, 'on_grid', 130500, 'percent', 8, 10440, 3750, 3750, 127560, 78000, 0, '08', 'draft'
from leads l join boms b on b.lead_id = l.id where l.mobile = '9811199999';
select pg_temp.check('6 net customer cost = grand total − subsidy', (select net_customer_cost = 127560 - 78000 from quotations where lead_id = (select id from leads where mobile='9811199999')));
select pg_temp.expect_error('10 discount 8% cannot be sent without Owner approval',
  $$update quotations set status = 'sent' where lead_id = (select id from leads where mobile = '9811199999')$$, 'approval');
select pg_temp.expect_error('6 net cost never below zero',
  $$update quotations set central_subsidy = 999999 where lead_id = (select id from leads where mobile = '9811199999')$$, 'net_cost');
update quotations set approved_by = auth.uid(), approved_at = now() where lead_id = (select id from leads where mobile = '9811199999');
update quotations set status = 'sent' where lead_id = (select id from leads where mobile = '9811199999');
insert into quote_instalments (quotation_id, name, payer, mode, value, amount, trigger, milestone_code, sort_order)
select q.id, x.name, 'customer', 'amount', x.amt, x.amt, x.trg, x.code, x.ord
from quotations q, (values ('Advance', 50000::numeric, 'on_order', null, 1),
                           ('On material at site', 50000, 'on_milestone', 'material_received', 2),
                           ('On commissioning', 27560, 'on_milestone', 'commissioning', 3)) x(name, amt, trg, code, ord)
where q.lead_id = (select id from leads where mobile = '9811199999');

select pg_temp.expect_error('11 lead cannot be set Won by hand',
  $$update leads set status = 'won' where mobile = '9811199999'$$, 'quotation is accepted');

-- ---------------------------------------------------------------- Scenario 1: convert to order (self-funded)
select accept_quotation((select id from quotations where lead_id = (select id from leads where mobile = '9811199999')),
  'self_funded', null, null, 50000, 'upi', 'UTR1', current_date + 20, auth.uid());
select pg_temp.check('1 project created with PRJ number', exists (select 1 from projects where project_code like 'PRJ-__-____' and lead_id = (select id from leads where mobile='9811199999')));
select pg_temp.check('1 lead became Won', (select status = 'won' from leads where mobile = '9811199999'));
select pg_temp.check('1 schedule, subsidy, PR created',
  (select count(*) = 3 from instalments i join projects p on p.id = i.project_id where p.lead_id = (select id from leads where mobile='9811199999'))
  and exists (select 1 from subsidies s join projects p on p.id = s.project_id where p.lead_id = (select id from leads where mobile='9811199999') and s.expected_amount = 78000)
  and exists (select 1 from purchase_requisitions r join projects p on p.id = r.project_id where p.lead_id = (select id from leads where mobile='9811199999')));
select pg_temp.check('1 advance receipt paid the first instalment',
  (select i.status = 'paid' from instalments_v i join projects p on p.id = i.project_id where p.lead_id = (select id from leads where mobile='9811199999') and i.description = 'Advance'));
select pg_temp.expect_error('accepted quote is locked',
  $$update quotations set terms = 'x' where lead_id = (select id from leads where mobile = '9811199999')$$, 'locked');

create temp table t_p as select id from projects where lead_id = (select id from leads where mobile = '9811199999');
grant select on t_p to authenticated;

-- ---------------------------------------------------------------- Procurement: PO, GRN, serials
insert into purchase_orders (po_no, vendor_id, project_id, ship_to, subtotal, tax_total, grand_total, status)
select next_doc_number('PO'), (select id from vendors where name = 'T Vendor A'), (select id from t_p), 'Site', 111000, 5550, 116550, 'draft';
insert into po_lines (po_id, item_id, quantity, rate, gst_rate)
select (select id from purchase_orders where project_id = (select id from t_p)), id,
       case code when 'T-PNL' then 6 when 'T-INV' then 1 else 3 end,
       case code when 'T-PNL' then 14000 when 'T-INV' then 23000 else 2000 end, gst_rate
from items where code like 'T-%';
update purchase_orders set status = 'sent' where project_id = (select id from t_p);
select pg_temp.expect_error('Material received milestone needs a GRN first',
  $$update project_milestones set status = 'done', override_reason = 'test' where project_id = (select id from t_p) and code = 'material_received'$$, 'GRN');
select pg_temp.expect_error('Serialised items need serial numbers',
  $$select post_grn((select id from purchase_orders where project_id = (select id from t_p)), current_date, 'CH1', current_date, null,
     jsonb_build_array(jsonb_build_object('po_line_id', (select pl.id from po_lines pl join items i on i.id = pl.item_id where i.code = 'T-PNL'), 'quantity', 6)))$$, 'serial');
select post_grn((select id from purchase_orders where project_id = (select id from t_p)), current_date, 'CH1', current_date, null,
  jsonb_build_array(
    jsonb_build_object('po_line_id', (select pl.id from po_lines pl join items i on i.id = pl.item_id where i.code = 'T-PNL'), 'quantity', 6,
                       'serials', jsonb_build_array('TP1','TP2','TP3','TP4','TP5','TP6')),
    jsonb_build_object('po_line_id', (select pl.id from po_lines pl join items i on i.id = pl.item_id where i.code = 'T-INV'), 'quantity', 1,
                       'serials', jsonb_build_array('TINV1')),
    jsonb_build_object('po_line_id', (select pl.id from po_lines pl join items i on i.id = pl.item_id where i.code = 'T-STR'), 'quantity', 3)));
select pg_temp.check('PO fully received', (select status = 'received' from purchase_orders where project_id = (select id from t_p)));
select pg_temp.check('13 pending deliveries = PO qty − GRN qty',
  (select sum(ordered_qty - received_qty) = 0 from project_material_v where project_id = (select id from t_p)));
select pg_temp.expect_error('GRN can never be deleted', $$delete from grns where project_id = (select id from t_p)$$, 'never deleted');

-- ---------------------------------------------------------------- Scenario 7: milestone order
select pg_temp.expect_error('7 Panels mounted blocked while Structure pending',
  $$update project_milestones set status = 'done' where project_id = (select id from t_p) and code = 'panels'$$, 'first');
insert into milestone_photos (milestone_id, file_path) select id, 'x.jpg' from project_milestones where project_id = (select id from t_p);
update project_milestones set status = 'done' where project_id = (select id from t_p) and sequence <= 5;
select pg_temp.check('Material milestone made its instalment due',
  (select status = 'due' from instalments_v where project_id = (select id from t_p) and milestone_code = 'material_received'));

-- ---------------------------------------------------------------- Scenario 6: subsidy stage order
select pg_temp.expect_error('6 WCR blocked before commissioning',
  $$update subsidies set wcr_date = current_date where project_id = (select id from t_p)$$, 'commissioned');
update project_milestones set status = 'done' where project_id = (select id from t_p) and code = 'commissioning';
select pg_temp.check('Commissioning sets project Commissioned', (select status = 'commissioned' and commissioning_date is not null from projects where id = (select id from t_p)));
select pg_temp.expect_error('6 SO blocked before WCR',
  $$update subsidies set so_date = current_date where project_id = (select id from t_p)$$, 'WCR');
select pg_temp.expect_error('6 net metering blocked before SO',
  $$update subsidies set wcr_date = current_date, net_meter_install_date = current_date where project_id = (select id from t_p)$$, 'Service Order');
update subsidies set wcr_date = current_date where project_id = (select id from t_p);

-- ---------------------------------------------------------------- Scenario 4: partial payment
insert into receipts (receipt_no, project_id, mode, amount) values (next_doc_number('RCT'), (select id from t_p), 'upi', 40000);
insert into receipt_allocations (receipt_id, instalment_id, amount)
select (select id from receipts where project_id = (select id from t_p) and amount = 40000),
       (select id from instalments where project_id = (select id from t_p) and milestone_code = 'material_received'), 40000;
select pg_temp.check('4 partial payment shows balance',
  (select status = 'partially_paid' and balance = 10000 from instalments_v where project_id = (select id from t_p) and milestone_code = 'material_received'));
select pg_temp.check('13 receivables = sum of open instalments',
  (select sum(balance) from instalments_v where project_id = (select id from t_p)) = 10000 + 27560);

-- ---------------------------------------------------------------- Scenario 5: closure blocked
select pg_temp.expect_error('5 closure blocked and names the missing condition',
  $$select close_project((select id from t_p))$$, 'not fully paid');
insert into receipts (receipt_no, project_id, mode, amount) values (next_doc_number('RCT'), (select id from t_p), 'neft_rtgs', 37560);
insert into receipt_allocations (receipt_id, instalment_id, amount)
select (select id from receipts where project_id = (select id from t_p) and amount = 37560), i.id, i.amount_due - i.amount_received
from instalments i where project_id = (select id from t_p) and amount_received < amount_due;
select pg_temp.expect_error('5 all paid but net metering missing → blocked',
  $$select close_project((select id from t_p))$$, 'Net metering');
update subsidies set so_number = 'SO1', so_date = current_date where project_id = (select id from t_p);
update subsidies set net_meter_install_date = current_date, net_meter_number = 'NM1' where project_id = (select id from t_p);
select close_project((select id from t_p));
select pg_temp.check('1 Owner closes project', (select status = 'closed' from projects where id = (select id from t_p)));

-- ---------------------------------------------------------------- Scenario 3: subsidy to customer after closure
update subsidies set credited_amount = 78000, credited_date = current_date where project_id = (select id from t_p);
select pg_temp.check('3 subsidy credited after closure, receivables unchanged',
  (select stage = 'credited' from subsidies where project_id = (select id from t_p))
  and (select sum(balance) from instalments_v where project_id = (select id from t_p)) = 0);

-- ---------------------------------------------------------------- Final invoice
select create_invoice((select id from t_p));
select pg_temp.check('1 invoice lists serials without item prices',
  (select item_snapshot::text like '%TP1%' and item_snapshot::text not like '%rate%' and invoice_no like 'INV/%' from invoices where project_id = (select id from t_p)));

-- ---------------------------------------------------------------- Scenario 8: serial control
insert into purchase_orders (po_no, vendor_id, project_id, ship_to, grand_total, status)
select next_doc_number('PO'), (select id from vendors where name = 'T Vendor B'), (select id from t_p), 'Site', 14000, 'sent';
insert into po_lines (po_id, item_id, quantity, rate)
select (select id from purchase_orders where vendor_id = (select id from vendors where name = 'T Vendor B')), id, 1, 14000 from items where code = 'T-PNL';
select pg_temp.expect_error('8 duplicate serial blocked and names the project',
  $$select post_grn((select id from purchase_orders where vendor_id = (select id from vendors where name = 'T Vendor B')), current_date, 'CH2', current_date, null,
    jsonb_build_array(jsonb_build_object('po_line_id', (select id from po_lines where po_id = (select id from purchase_orders where vendor_id = (select id from vendors where name = 'T Vendor B'))), 'quantity', 1, 'serials', jsonb_build_array('tp1'))))$$, 'PRJ-');

-- ---------------------------------------------------------------- Scenario 9: three-way match
insert into vendor_bills (vendor_id, po_id, bill_no, bill_date, taxable_amount, gst_amount, total_amount)
select vendor_id, id, 'B-1', current_date, 84600, 4230, 88830 from purchase_orders where vendor_id = (select id from vendors where name = 'T Vendor A');
insert into vendor_bill_lines (bill_id, po_line_id, quantity, rate)
select (select id from vendor_bills where bill_no = 'B-1'), pl.id, 6, 14100 from po_lines pl join items i on i.id = pl.item_id where i.code = 'T-PNL';
select pg_temp.check('9 bill rate above PO rate → Mismatch', match_vendor_bill((select id from vendor_bills where bill_no = 'B-1')) = 'mismatch');

-- ---------------------------------------------------------------- Scenario 11: numbering
select pg_temp.check('11 quote numbers unique and sequential',
  (select next_doc_number('QT')) < (select next_doc_number('QT')));

reset role;
select case when ok then 'PASS' else 'FAIL' end || '  ' || name || coalesce('  -- ' || detail, '') from t_result order by n;
select format('%s passed, %s failed', count(*) filter (where ok), count(*) filter (where not ok)) from t_result;
rollback;
