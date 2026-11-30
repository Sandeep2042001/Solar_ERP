// Mock data for testing. Run: node --env-file=.env.local scripts/seed-mock.mjs
// Safe to re-run: users are reused, masters are upserted, leads are only added once (tagged "[MOCK]").
// Test logins use the password in MOCK_USER_PASSWORD (.env.local).
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.MOCK_USER_PASSWORD;
if (!url || !key || !password) throw new Error("Missing env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOCK_USER_PASSWORD");
const db = createClient(url, key, { auth: { persistSession: false } });

const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

// ---------------------------------------------------------------------------
// Users (one or two per role)
// ---------------------------------------------------------------------------
const USERS = [
  { email: "sales1@padmanaabh.test", name: "Amit Verma", mobile: "9876500001", roles: ["sales"] },
  { email: "sales2@padmanaabh.test", name: "Neha Sharma", mobile: "9876500002", roles: ["sales"] },
  { email: "survey@padmanaabh.test", name: "Rohit Meena", mobile: "9876500003", roles: ["survey"] },
  { email: "pm@padmanaabh.test", name: "Vikas Choudhary", mobile: "9876500004", roles: ["pm"] },
  { email: "purchase@padmanaabh.test", name: "Pooja Jain", mobile: "9876500005", roles: ["purchase"] },
  { email: "accounts@padmanaabh.test", name: "Suresh Agarwal", mobile: "9876500006", roles: ["accounts"] },
  { email: "liaison@padmanaabh.test", name: "Kavita Saini", mobile: "9876500007", roles: ["liaison"] },
  { email: "purchase.accounts@padmanaabh.test", name: "Manoj Gupta", mobile: "9876500008", roles: ["purchase", "accounts"] },
];

async function seedUsers() {
  const roles = must(await db.from("roles").select("id, code"), "roles");
  const roleId = Object.fromEntries(roles.map((r) => [r.code, r.id]));
  const existing = must(await db.from("profiles").select("id, email"), "profiles");
  const ids = {};
  for (const u of USERS) {
    let id = existing.find((p) => p.email === u.email)?.id;
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: u.name, mobile: u.mobile },
      });
      if (error) throw new Error(`create ${u.email}: ${error.message}`);
      id = data.user.id;
    }
    ids[u.email] = id;
    for (const r of u.roles) {
      await db.from("user_roles").upsert({ user_id: id, role_id: roleId[r] }, { onConflict: "user_id,role_id" });
    }
  }
  console.log(`users: ${Object.keys(ids).length}`);
  return ids;
}

// ---------------------------------------------------------------------------
// Masters
// ---------------------------------------------------------------------------
const ITEMS = [
  ["PNL-WAR-545", "Solar panel 545 Wp Mono PERC DCR", "Waaree", "panel", "Nos", "85414300", 5, true, true, 14500, 545],
  ["PNL-ADN-550", "Solar panel 550 Wp TOPCon DCR", "Adani", "panel", "Nos", "85414300", 5, true, true, 15200, 550],
  ["INV-GRW-3K", "On-grid inverter 3 kW", "Growatt", "inverter", "Nos", "85044090", 5, true, false, 24000, null],
  ["INV-GRW-5K", "On-grid inverter 5 kW", "Growatt", "inverter", "Nos", "85044090", 5, true, false, 34000, null],
  ["INV-HAV-10K", "On-grid inverter 10 kW (3 phase)", "Havells", "inverter", "Nos", "85044090", 5, true, false, 62000, null],
  ["STR-GI-KW", "GI mounting structure (per kW)", "Local", "structure", "kW", "73089090", 18, false, false, 6500, null],
  ["CBL-DC-4", "DC cable 4 sq mm", "Polycab", "dc_cable", "m", "85444999", 18, false, false, 65, null],
  ["CBL-AC-6", "AC cable 6 sq mm", "Polycab", "ac_cable", "m", "85444999", 18, false, false, 95, null],
  ["ACDB-1P", "ACDB single phase", "Havells", "acdb", "Nos", "85371000", 18, false, false, 3500, null],
  ["DCDB-1", "DCDB with SPD", "Havells", "dcdb", "Nos", "85371000", 18, false, false, 4200, null],
  ["ERT-KIT", "Earthing kit (chemical)", "Local", "earthing", "Set", "85359090", 18, false, false, 2800, null],
  ["LA-01", "Lightning arrestor", "Local", "lightning_arrestor", "Nos", "85354010", 18, false, false, 2200, null],
  ["MC4-PR", "MC4 connector pair", "Staubli", "connector", "Pair", "85369090", 18, false, false, 180, null],
  ["NM-1P", "Net meter single phase", "Secure", "net_meter", "Nos", "90283010", 18, false, false, 4500, null],
  ["LAB-KW", "Installation labour (per kW)", "-", "labour", "kW", "995442", 18, false, false, 3000, null],
  ["TRN-01", "Transport to site", "-", "transport", "Trip", "996511", 18, false, false, 2500, null],
];

async function seedMasters() {
  must(
    await db.from("items").upsert(
      ITEMS.map(([code, name, make, category, unit, hsn, gst_rate, is_serialised, is_dcr, standard_rate, wattage_wp]) => ({
        code, name, make, category, unit, hsn, gst_rate, is_serialised, is_dcr, standard_rate, wattage_wp,
      })),
      { onConflict: "code" },
    ),
    "items",
  );
  const items = must(await db.from("items").select("id, code"), "items");
  const item = Object.fromEntries(items.map((i) => [i.code, i.id]));

  // BOM templates: quantities for the template size; scales_with_kw lines scale when kWp differs.
  const templates = [
    { name: "3 kW On-grid DCR", kwp: 3, inv: "INV-GRW-3K", panels: 6 },
    { name: "5 kW On-grid DCR", kwp: 5, inv: "INV-GRW-5K", panels: 9 },
    { name: "10 kW On-grid DCR", kwp: 10, inv: "INV-HAV-10K", panels: 18 },
  ];
  for (const t of templates) {
    const existing = must(await db.from("bom_templates").select("id").eq("name", t.name), "tpl");
    let id = existing[0]?.id;
    if (!id) {
      id = must(
        await db.from("bom_templates").insert({ name: t.name, system_type: "on_grid", kwp: t.kwp, is_dcr: true }).select("id").single(),
        "tpl insert",
      ).id;
      const lines = [
        ["PNL-WAR-545", t.panels, true],
        [t.inv, 1, false],
        ["STR-GI-KW", t.kwp, true],
        ["CBL-DC-4", 30, false],
        ["CBL-AC-6", 20, false],
        ["ACDB-1P", 1, false],
        ["DCDB-1", 1, false],
        ["ERT-KIT", 2, false],
        ["LA-01", 1, false],
        ["MC4-PR", 4, false],
        ["NM-1P", 1, false],
        ["LAB-KW", t.kwp, true],
        ["TRN-01", 1, false],
      ];
      must(
        await db.from("bom_template_lines").insert(
          lines.map(([code, quantity, scales_with_kw], i) => ({ template_id: id, item_id: item[code], quantity, scales_with_kw, sort_order: i })),
        ),
        "tpl lines",
      );
    }
  }

  const vendors = [
    { name: "Waaree Energies Ltd", gstin: "08AAACW1234F1ZQ", pan: "AAACW1234F", contact_person: "Rakesh Patel", mobile: "9829100001", state_code: "08", payment_terms_days: 30, categories: ["panel"], is_almm_dcr: true, rating: 5 },
    { name: "Sunrise Solar Traders", gstin: "08AAFCS5678K1Z2", pan: "AAFCS5678K", contact_person: "Dinesh Khandelwal", mobile: "9829100002", state_code: "08", payment_terms_days: 15, categories: ["panel", "inverter", "dc_cable"], is_almm_dcr: true, rating: 4 },
    { name: "Jaipur Electricals", gstin: "08AABFJ9012L1Z5", pan: "AABFJ9012L", contact_person: "Sanjay Goyal", mobile: "9829100003", state_code: "08", payment_terms_days: 7, categories: ["ac_cable", "acdb", "dcdb", "earthing", "lightning_arrestor", "connector", "net_meter"], rating: 4 },
    { name: "Rajasthan Steel Structures", gstin: "08AAGCR3456M1Z8", pan: "AAGCR3456M", contact_person: "Mahesh Yadav", mobile: "9829100004", state_code: "08", payment_terms_days: 30, categories: ["structure"], rating: 3 },
  ];
  for (const v of vendors) {
    const ex = must(await db.from("vendors").select("id").eq("name", v.name), "vendor");
    if (!ex.length) must(await db.from("vendors").insert(v), "vendor insert");
  }

  for (const name of ["State Bank of India", "Bank of Baroda", "Punjab National Bank", "HDFC Bank"]) {
    await db.from("financiers").upsert({ name }, { onConflict: "name" });
  }

  // State subsidy placeholder → small realistic test value so quotations show both parts.
  await db.from("state_subsidy_rules").update({ rate_per_kw: 0, max_amount: 0 }).eq("state_code", "08");

  await db.from("company_profile").update({
    name: "Padmanaabh Solar Solutions",
    gstin: "08AAKCP4321Q1Z3",
    address: "Plot 21, Vaishali Nagar",
    city: "Jaipur",
    pin: "302021",
    phone: "9829099999",
    email: "info@padmanaabh.test",
    bank_name: "State Bank of India",
    bank_account: "00000012345678",
    bank_ifsc: "SBIN0000001",
  }).eq("id", 1);

  console.log("masters: items, BOM templates, vendors, financiers, company profile");
}

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------
const FIRST = ["Rajesh", "Sunita", "Mahendra", "Priya", "Anil", "Kiran", "Deepak", "Meena", "Gopal", "Rekha", "Harish", "Sarita", "Naresh", "Anita", "Bhagirath", "Pushpa", "Lokesh", "Usha", "Ramesh", "Seema"];
const LAST = ["Sharma", "Agarwal", "Khandelwal", "Meena", "Choudhary", "Saini", "Jain", "Gupta", "Rathore", "Shekhawat"];
const AREAS = ["Vaishali Nagar", "Malviya Nagar", "Mansarovar", "Jagatpura", "Sodala", "C-Scheme", "Raja Park", "Sanganer", "Jhotwara", "Pratap Nagar", "Vidhyadhar Nagar", "Tonk Road"];
const LOST = ["Price too high", "Chose another company", "Not interested now", "Roof not suitable"];
const PLAN = [
  ...Array(14).fill("new"),
  ...Array(12).fill("contacted"),
  ...Array(8).fill("survey_scheduled"),
  ...Array(7).fill("quote_sent"),
  ...Array(5).fill("negotiation"),
  ...Array(6).fill("lost"),
  ...Array(3).fill("junk"),
];

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

async function seedLeads(userIds) {
  const { count } = await db.from("leads").select("id", { count: "exact", head: true }).like("notes", "[MOCK]%");
  if (count) {
    console.log(`leads: ${count} mock leads already exist, skipped`);
    return;
  }
  const r = rng(42);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const sources = must(await db.from("lead_sources").select("id"), "sources");
  const jvvnl = must(await db.from("discoms").select("id").eq("code", "JVVNL").single(), "discom").id;
  const sales = [userIds["sales1@padmanaabh.test"], userIds["sales2@padmanaabh.test"]];
  const today = new Date();
  const day = (offset) => new Date(today.getTime() + offset * 86400000).toISOString().slice(0, 10);

  const rows = PLAN.map((status, i) => {
    const bill = Math.round((1500 + r() * 9000) / 100) * 100;
    const segment = i % 11 === 0 ? "commercial" : "residential";
    const createdDaysAgo = Math.floor(r() * 55);
    const assigned = sales[i % 2];
    return {
      customer_name: `${pick(FIRST)} ${pick(LAST)}`,
      mobile: `9${String(810000000 + i * 7919).padStart(9, "0")}`,
      email: i % 3 === 0 ? `customer${i}@example.test` : null,
      address: `${10 + i}, ${pick(AREAS)}`,
      city: "Jaipur",
      district: "Jaipur",
      state_code: "08",
      pin: `3020${String(10 + (i % 40)).padStart(2, "0")}`,
      source_id: pick(sources).id,
      segment,
      monthly_bill: segment === "commercial" ? bill * 4 : bill,
      sanctioned_load_kw: segment === "commercial" ? 25 : [3, 5, 5, 7, 10][i % 5],
      discom_id: jvvnl,
      roof_ownership: "owned",
      roof_type: i % 7 === 0 ? "tin_shed" : "rcc",
      assigned_to: assigned,
      created_by: assigned,
      updated_by: assigned,
      status,
      follow_up_date: day(Math.floor(r() * 14) - 5), // some overdue, some upcoming
      lost_reason: status === "lost" ? pick(LOST) : null,
      notes: `[MOCK] ${segment === "commercial" ? "Factory roof" : "House"} enquiry, bill ~₹${bill}`,
      created_at: new Date(today.getTime() - createdDaysAgo * 86400000).toISOString(),
    };
  });
  must(await db.from("leads").insert(rows), "leads");
  console.log(`leads: ${rows.length} created`);
}

const ids = await seedUsers();
await seedMasters();
await seedLeads(ids);
console.log("done");
