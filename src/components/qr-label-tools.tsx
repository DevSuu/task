"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

export function QrLabelTools({ url }: { url: string }) {
  const [size, setSize] = useState("standard");

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
      <select value={size} onChange={(event) => setSize(event.target.value)} className="min-h-9 rounded-md border border-slate-300 px-2 text-sm">
        <option value="small">Small label</option>
        <option value="standard">Standard label</option>
        <option value="large">Large label</option>
      </select>
      <Link className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50" href={url}>
        <ExternalLink className="h-4 w-4" />
        Test scan
      </Link>
      <span className="text-xs text-slate-500">Preview: {size}</span>
    </div>
  );
}
