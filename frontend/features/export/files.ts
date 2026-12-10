/** Files of the Export tab (D43): CSV, PNG and PDF, all made in the browser. */

/** Offers a file to download under `name`. */
export function save(name: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

/** A CSV as Excel opens it in French: `;` between cells, quoted, with a BOM. */
export function saveCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const text = "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  save(name, url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const kept = (node: HTMLElement) => !(node instanceof HTMLElement && "noExport" in node.dataset);

/** The sheet as a PNG, without its controls; the module loads on first use. */
export async function savePng(name: string, sheet: HTMLElement) {
  const { toPng } = await import("html-to-image");
  const width = sheet.scrollWidth;
  const url = await toPng(sheet, {
    width,
    height: sheet.scrollHeight,
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    pixelRatio: Math.min(2, 16000 / width), // ponytail: browsers cap a canvas near 16k px; a wider Gantt loses sharpness
    filter: kept,
  });
  save(name, url);
}

/** Landscape A4 inside 10 mm margins, in CSS pixels. */
const PAGE_WIDTH = 1047;

/** Prints the sheet alone (the browser saves it as PDF), shrunk to the page width; the file is named after `title`. */
export function printPdf(title: string, sheet: HTMLElement) {
  const before = document.title;
  const scale = Math.min(1, PAGE_WIDTH / sheet.scrollWidth);
  document.title = title;
  sheet.style.zoom = String(scale);
  window.addEventListener(
    "afterprint",
    () => {
      document.title = before;
      sheet.style.zoom = "";
    },
    { once: true },
  );
  window.print();
}
