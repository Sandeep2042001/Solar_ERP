import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "User guide" };

const STEPS: { title: string; href: string; points: string[] }[] = [
  { title: "1. Leads", href: "/leads", points: ["Add every enquiry with a follow-up date (New lead, or Import CSV).", "Drag cards on the board to move them forward. Lost needs a reason.", "The 9 AM daily reminder lists due and overdue follow-ups."] },
  { title: "2. Survey & BOM", href: "/surveys", points: ["Schedule the survey from the lead page and pick the engineer.", "The engineer fills the form on the phone: GPS, 4 photos, signature. It works offline and saves a draft.", "Design & BOM: pick a template, check the lines, save."] },
  { title: "3. Quotation", href: "/quotations", points: ["Create from the lead. Choose the format (PM Surya Ghar, per-kW, BOQ, Hindi…).", "Discount above the limit goes to the Owner for approval.", "Send on WhatsApp or download the PDF. Revise to make R2, R3."] },
  { title: "4. Convert to order", href: "/quotations", points: ["Accept the quote: choose self-funded or bank loan and record the advance.", "This creates the project, payment schedule, subsidy record, loan record and purchase requisition."] },
  { title: "5. Purchase & site material", href: "/purchase", points: ["Submit the requisition, add vendor rates, create POs from the lowest landed cost.", "POs above the limit need Owner approval.", "Record GRN at site with serial numbers (scan or paste). Godown stock is in Inventory."] },
  { title: "6. Installation", href: "/projects", points: ["Complete the milestones in order with a proof photo.", "Testing & commissioning unlocks the WCR and the commissioning instalment.", "Print the Installation and Warranty certificates from the project."] },
  { title: "7. Subsidy & DISCOM", href: "/subsidy", points: ["Liaison records WCR → Service Order → net metering. Order is enforced.", "Net metering makes bank tranche 2 due. Subsidy goes to the customer, never to company receivables."] },
  { title: "8. Payments", href: "/payments", points: ["Record receipts (partial allowed) and share the receipt on WhatsApp.", "Issue the final GST invoice with serial numbers.", "Owner closes the project when all dues are paid and net metering is done."] },
  { title: "9. After-sales", href: "/after-sales", points: ["Log complaints as service tickets; warranty is checked automatically.", "Create AMC contracts; visits are planned for you.", "Raise warranty claims against a serial number."] },
  { title: "10. Team & reports", href: "/reports", points: ["Staff punch in/out from the phone in Attendance.", "Reports export to Excel (CSV) or PDF. Owner dashboard tiles open the list behind them.", "Settings: users, roles, limits, items, BOM templates, subsidy rules, WhatsApp templates, quotation images."] },
];

export default async function HelpPage() {
  await getCurrentUser();
  return (
    <>
      <PageHeader title="User guide" subtitle="The whole flow, from enquiry to closure, in ten steps." />
      <div className="grid gap-4 md:grid-cols-2">
        {STEPS.map((s) => (
          <section key={s.title} className="card p-5">
            <Link href={s.href} className="text-[15px] font-semibold text-primary hover:underline">{s.title}</Link>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </section>
        ))}
      </div>
      <section className="card mt-5 p-5 text-[13px] text-subtle">
        Install on your phone: open the app in Chrome (Android) → menu → <b>Add to Home screen</b>. On iPhone (Safari) → Share → <b>Add to Home Screen</b>.
      </section>
    </>
  );
}
