import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Printer, FileText, FileSpreadsheet, Download } from "lucide-react";
import { formatMoney } from "@/lib/format-money";
import type { Row } from "write-excel-file/browser";

type Value = string | bigint;
export type Section = { headers: string[]; rows: Value[][] };
type Document = {
  title: string;
  meta: string[];
  sections: Section[];
  unit: number;
  currency: string;
  file: string;
};
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function decimal(n: bigint, unit: number) {
  const digits = (n < 0n ? -n : n).toString().padStart(unit + 1, "0");
  return (
    (n < 0n ? "-" : "") +
    (unit ? digits.slice(0, -unit) + "." + digits.slice(-unit) : digits)
  );
}
function csvCell(v: Value, unit: number) {
  if (typeof v === "bigint") return decimal(v, unit).replace(".", ",");
  const text = /^[\s\p{Cc}]*[=+@-]/u.test(v) ? "'" + v : v;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function ExportButtons({ document: doc }: { document: Document }) {
  const [busy, set] = useState(false),
    [problem, fail] = useState(false);
  async function save(kind: string) {
    set(true);
    fail(false);
    try {
      const { title, meta, sections, unit, currency, file } = doc;
      const rows: Value[][] = [
        [title],
        ...meta.map((m) => [m]),
        ...sections.flatMap((s) => [[], s.headers, ...s.rows]),
      ];
      if (kind === "csv") {
        download(
          new Blob(
            [
              "\ufeff",
              rows
                .map((row) => row.map((v) => csvCell(v, unit)).join(";"))
                .join("\r\n"),
            ],
            { type: "text/csv;charset=utf-8" },
          ),
          file + ".csv",
        );
      } else if (kind === "xlsx") {
        const { default: write } = await import("write-excel-file/browser");
        const data: Row[] = rows.map((row, i) =>
          row.map((v) => {
            if (typeof v === "string")
              return {
                type: String,
                value: v,
                fontWeight:
                  i === 0 || sections.some((s) => s.headers === row)
                    ? "bold"
                    : undefined,
              };
            const value = decimal(v, unit);
            if (v.toString().replace("-", "").length > 15)
              return { type: String, value };
            return {
              type: Number,
              value: Number(value),
              format: unit ? "0." + "0".repeat(unit) : "0",
            };
          }),
        );
        await write(data, {
          sheet: "FinTrack",
          columns: Array.from(
            { length: Math.max(...sections.map((s) => s.headers.length)) },
            () => ({ width: 26 }),
          ),
        }).toFile(file + ".xlsx");
      } else {
        const [{ default: pdf }, { default: fonts }] = await Promise.all([
          import("pdfmake/build/pdfmake"),
          import("pdfmake/build/vfs_fonts"),
        ]);
        const print = (v: Value) =>
          typeof v === "string" ? v : formatMoney(String(v), unit, currency);
        const pdfDoc = pdf.createPdf(
          {
            pageOrientation: "landscape",
            pageMargins: [32, 34, 32, 38],
            defaultStyle: { fontSize: 9, color: "#1e293b" },
            footer: (page, total) => ({
              text: "FinTrack    ·    " + page + " / " + total,
              alignment: "center",
              fontSize: 8,
            }),
            content: [
              {
                text: "FinTrack   /   " + title,
                fontSize: 19,
                bold: true,
                color: "#3346a8",
              },
              ...meta.map((text) => ({ text, marginTop: 5 })),
              ...sections.map((s) => ({
                marginTop: 14,
                layout: "lightHorizontalLines",
                table: {
                  headerRows: 1,
                  widths: s.headers.map(() => "*"),
                  body: [
                    s.headers.map((text) => ({
                      text,
                      bold: true,
                      color: "#ffffff",
                      fillColor: "#3346a8",
                    })),
                    ...s.rows.map((r) => r.map(print)),
                    ...(!s.rows.length
                      ? [
                          s.headers.map((_, i) =>
                            i === 0 ? "Aucune donnée" : "",
                          ),
                        ]
                      : []),
                  ],
                },
              })),
            ],
          },
          undefined,
          undefined,
          fonts,
        );
        await new Promise<void>((resolve) =>
          pdfDoc.download(file + ".pdf", resolve),
        );
      }
    } catch {
      fail(true);
    } finally {
      set(false);
    }
  }
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button variant="outline" onClick={() => window.print()}>
        <Printer />
        Imprimer
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => save("pdf")}>
        <FileText />
        Export PDF
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => save("csv")}>
        <Download />
        Export CSV
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => save("xlsx")}>
        <FileSpreadsheet />
        Export Excel
      </Button>
      {busy && <span role="status">Préparation du fichier…</span>}
      {problem && (
        <p role="alert">
          Échec de l’export. Réessayez ou utilisez l’impression.
        </p>
      )}
    </div>
  );
}
