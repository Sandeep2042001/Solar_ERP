import { getCurrentUser } from "@/lib/auth";
import { PrintButton } from "./print-button";

/** Clean A4 pages for "Print / Save as PDF" (quotation, PO, receipt, invoice). */
export default async function PrintLayout({ children }: LayoutProps<"/print">) {
  await getCurrentUser();
  return (
    <div className="min-h-screen bg-muted print:bg-white">
      <div className="mx-auto flex max-w-[210mm] justify-end gap-2 py-3 print:hidden">
        <PrintButton />
      </div>
      <div className="mx-auto max-w-[210mm] bg-white p-[14mm] text-[12px] text-ink shadow print:p-0 print:shadow-none">{children}</div>
      <style>{`@page { size: A4; margin: 12mm; } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
    </div>
  );
}
