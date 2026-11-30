"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { parseCSV } from "@/lib/csv";
import { importLeads, type ImportResult } from "../actions";

const SAMPLE =
  "customer_name,mobile,email,address,city,district,state,pin,source,segment,monthly_bill,sanctioned_load_kw,discom,assigned_to,follow_up_date,notes\n" +
  "Rajesh Sharma,9829012345,,12 Vaishali Nagar,Jaipur,Jaipur,Rajasthan,302021,Referral,residential,3500,5,JVVNL,,2026-12-05,Wants 5 kW\n";

export function ImportForm() {
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();

  const sampleHref = `data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`;

  return (
    <div className="space-y-5">
      <div className="card p-5 text-[13px] text-ink">
        <p className="font-semibold">Columns</p>
        <p className="mt-1 text-subtle">
          Required: <b>customer_name</b>, <b>mobile</b>. Optional: email, address, city, district, state (default Rajasthan), pin,
          source (name from the lead source list, else &quot;Other&quot;), segment, monthly_bill, sanctioned_load_kw, discom
          (JVVNL / AVVNL / JdVVNL), assigned_to (user email or name), follow_up_date (YYYY-MM-DD, default tomorrow), notes.
        </p>
        <a href={sampleHref} download="leads-sample.csv" className="mt-3 inline-block text-primary underline">
          Download sample CSV
        </a>
      </div>

      <div className="card p-5">
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            setResult(null);
            if (!file) return setRows(null);
            setFileName(file.name);
            setRows(parseCSV(await file.text()));
          }}
          className="text-[13px]"
        />
        {rows && (
          <div className="mt-4 flex items-center gap-3">
            <span className="text-[13px] text-ink">
              {fileName}: <b>{rows.length}</b> rows found
            </span>
            <Button
              disabled={pending || rows.length === 0}
              onClick={() =>
                start(async () => {
                  setResult(await importLeads(rows));
                })
              }
            >
              {pending ? "Importing…" : "Import"}
            </Button>
          </div>
        )}
      </div>

      {result && (
        <div className="card p-5 text-[13px]">
          <p className="font-semibold text-cta">{result.created} leads created.</p>
          {result.skipped.length > 0 && (
            <>
              <p className="mt-2 font-semibold text-warning">{result.skipped.length} rows skipped:</p>
              <ul className="mt-1 max-h-64 list-disc space-y-0.5 overflow-y-auto pl-5 text-subtle">
                {result.skipped.map((s, i) => (
                  <li key={i}>
                    {s.row ? `Row ${s.row}` : ""} {s.name}: {s.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link href="/leads?view=list" className="mt-3 inline-block text-primary underline">
            Go to leads
          </Link>
        </div>
      )}
    </div>
  );
}
