-- Warranty dates are empty (not the commissioning date) when the item has no warranty years set.
create or replace view public.warranty_v with (security_invoker = true) as
select sn.serial, sn.project_id, p.project_code, i.id item_id, i.name item, i.make, i.category,
       p.commissioning_date,
       case when i.product_warranty_years > 0 then (p.commissioning_date + make_interval(months => (i.product_warranty_years * 12)::int))::date end product_warranty_until,
       case when i.performance_warranty_years > 0 then (p.commissioning_date + make_interval(months => (i.performance_warranty_years * 12)::int))::date end performance_warranty_until
from public.serial_numbers sn
join public.items i on i.id = sn.item_id
join public.projects p on p.id = sn.project_id;
