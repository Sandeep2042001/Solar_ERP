"use client";

import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui";

export function CopyBox({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <pre className="overflow-x-auto rounded-md bg-navy p-3 text-[11px] text-white">{text}</pre>
      <Button size="sm" className="mt-2" onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true))}>
        <Copy size={14} /> {done ? "Copied" : "Copy code"}
      </Button>
    </div>
  );
}

export function LivePreview({ src, widgetKey, price, tariff }: { src: string; widgetKey: string; price: number; tariff: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || el.childElementCount) return;
    const target = document.createElement("div");
    target.id = "solar-calculator-preview";
    el.appendChild(target);
    const s = document.createElement("script");
    s.src = src;
    s.dataset.key = widgetKey;
    s.dataset.target = "solar-calculator-preview";
    s.dataset.pricePerKw = String(price);
    s.dataset.tariff = String(tariff);
    el.appendChild(s);
  }, [src, widgetKey, price, tariff]);
  return <div ref={box} />;
}
