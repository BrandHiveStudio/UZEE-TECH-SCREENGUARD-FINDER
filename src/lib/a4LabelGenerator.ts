import jsPDF from "jspdf";
import type { ScreenGuardItem, Box } from "@/types/screenguard";
import { parseTwoPartBoxBadge } from "@/lib/screenguard";

export type LabelMode = "full" | "boxOnly";

export type LabelItemCompatible = ScreenGuardItem | Box | {
  boxNumber: string;
  title: string;
  displaySize?: string;
  compatibleModels: string[] | string;
};

export interface SelectedLabelItem {
  item: LabelItemCompatible;
  quantity: number;
}

/**
 * Extracts the concise primary box label (e.g. "BOX 048") from full box strings
 * like "BOX 048 PRIVACY/CLEAR/MATTE/BORDERLESS".
 */
export function formatShortBoxLabel(boxNumber: string): string {
  const { mainBox } = parseTwoPartBoxBadge(boxNumber || "");
  const cleaned = mainBox.trim().toUpperCase();
  if (!cleaned) return "BOX";
  return cleaned.startsWith("BOX") ? cleaned : `BOX ${cleaned}`;
}

// Exact 5cm x 2cm spine strip grid on A4 (210mm x 297mm)
const SPINE_COLS = 4; // 4 * 50mm = 200mm
const SPINE_ROWS = 14; // 14 * 20mm = 280mm
const SPINE_W = 50; // 5cm length
const SPINE_H = 20; // 2cm breadth
const SPINE_MARGIN_X = (210 - SPINE_COLS * SPINE_W) / 2; // 5mm left/right
const SPINE_MARGIN_Y = (297 - SPINE_ROWS * SPINE_H) / 2; // 8.5mm top/bottom

/**
 * Generates an A4 PDF:
 * - "full": 3 columns x 4 rows = 12 box units per sheet (67mm x 72mm, 4.5mm margins)
 * - "boxOnly": 4 columns x 14 rows = 56 spine strips per sheet (50mm x 20mm, 5mm x 8.5mm margins)
 */
export function generateA4LabelsPdf(
  selectedItemsWithQty: SelectedLabelItem[],
  labelMode: LabelMode = "full"
): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4", // 210 x 297 mm
  });

  // Flatten the queue based on quantities
  const flattenedList: LabelItemCompatible[] = [];
  for (const entry of selectedItemsWithQty) {
    const qty = Math.max(1, entry.quantity || 1);
    for (let i = 0; i < qty; i++) {
      flattenedList.push(entry.item);
    }
  }

  if (flattenedList.length === 0) {
    // Return empty single page
    return doc;
  }

  if (labelMode === "boxOnly") {
    const perSheet = SPINE_COLS * SPINE_ROWS; // 56 stickers per A4 sheet
    for (let startIndex = 0; startIndex < flattenedList.length; startIndex += perSheet) {
      if (startIndex > 0) {
        doc.addPage();
      }
      renderBoxOnlySpineSheet(doc, flattenedList, startIndex);
    }
    return doc;
  }

  const marginX = 4.5;
  const marginY = 4.5;
  const cellWidth = 67;
  const cellHeight = 72;
  const colsPerPage = 3;
  const rowsPerPage = 4;
  const unitsPerPage = colsPerPage * rowsPerPage; // 12

  flattenedList.forEach((item, index) => {
    // Add page if past first page slots
    if (index > 0 && index % unitsPerPage === 0) {
      doc.addPage();
    }

    const pageIndex = index % unitsPerPage;
    const col = pageIndex % colsPerPage;
    const row = Math.floor(pageIndex / colsPerPage);

    const x = marginX + col * cellWidth;
    const y = marginY + row * cellHeight;

    // ── 1. Outer Dashed Cut Guide ───────────────────────────────────────────
    doc.setDrawColor(190, 190, 190);
    doc.setLineWidth(0.2);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.rect(x, y, cellWidth, cellHeight);
    doc.setLineDashPattern([], 0); // reset dash pattern

    renderFullLabelCell(doc, item, x, y, cellWidth);
  });

  return doc;
}

function renderBoxOnlySpineSheet(
  doc: jsPDF,
  items: LabelItemCompatible[],
  startIndex: number
): void {
  const perSheet = SPINE_COLS * SPINE_ROWS; // 56 stickers per A4 sheet

  for (let i = 0; i < perSheet; i++) {
    const item = items[startIndex + i];
    if (!item) break;

    const col = i % SPINE_COLS;
    const row = Math.floor(i / SPINE_COLS);
    const x = SPINE_MARGIN_X + col * SPINE_W;
    const y = SPINE_MARGIN_Y + row * SPINE_H;

    // Dashed cut guide border (5cm x 2cm)
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(x, y, SPINE_W, SPINE_H);
    doc.setLineDashPattern([], 0);

    // Clean 3-digit box number (e.g. "049")
    const numOnly = formatShortBoxLabel(item.boxNumber).replace(/^BOX\s+/i, "");

    // Large bold pure-black number centered in the 50mm x 20mm strip
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(0, 0, 0);
    doc.text(numOnly, x + SPINE_W / 2, y + SPINE_H / 2 + 2.8, {
      align: "center",
    });
  }
}

function renderFullLabelCell(
  doc: jsPDF,
  item: LabelItemCompatible,
  x: number,
  y: number,
  cellWidth: number
): void {
  // ── Top Spine Strip (17mm height: y to y + 17) ──────────────────────────
  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.3);
  doc.line(x, y + 17, x + cellWidth, y + 17);

  // Solid Black Number Badge (left 22mm x 13mm)
  doc.setFillColor(15, 23, 42); // slate-900 / black
  doc.roundedRect(x + 2, y + 2, 22, 13, 1.2, 1.2, "F");

  // Box Number White Text
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  const boxNo = item.boxNumber.replace(/box\s*/i, "").trim();
  doc.text(`BOX ${boxNo}`, x + 13, y + 9.5, { align: "center" });

  // Right of Badge: Series Title & Display Size
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  const titleLines = doc.splitTextToSize(item.title || "Super-D Guard", 39);
  doc.text(titleLines.slice(0, 2), x + 26, y + 6.5);

  doc.setTextColor(100, 100, 100);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  const sizeStr = item.displaySize ? `Size: ${item.displaySize}` : "Universal Cut";
  doc.text(sizeStr, x + 26, y + 13.5);

  // ── Bottom Front Face Card (55mm height: y + 17 to y + 72) ──────────────
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  const fullBoxHeader = item.boxNumber.toUpperCase().startsWith("BOX")
    ? item.boxNumber.toUpperCase()
    : `BOX ${item.boxNumber.toUpperCase()}`;
  doc.text(fullBoxHeader, x + cellWidth / 2, y + 24, { align: "center" });

  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.25);
  doc.line(x + 6, y + 26.5, x + cellWidth - 6, y + 26.5);

  let modelsArray: string[] = [];
  if (Array.isArray(item.compatibleModels)) {
    modelsArray = item.compatibleModels;
  } else if (typeof item.compatibleModels === "string") {
    modelsArray = item.compatibleModels.split("|").map((m) => m.trim()).filter(Boolean);
  }

  const primaryModel = modelsArray[0] || item.title || "Universal Fit";
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  const primaryLines = doc.splitTextToSize(primaryModel, 56);
  doc.text(primaryLines.slice(0, 1), x + cellWidth / 2, y + 31.5, { align: "center" });

  doc.setTextColor(70, 70, 70);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);

  const aliasesText = modelsArray.join(" • ");
  const wrappedAliases = doc.splitTextToSize(aliasesText, 60);
  doc.text(wrappedAliases.slice(0, 7), x + 3.5, y + 37);

  doc.setTextColor(170, 170, 170);
  doc.setFontSize(6);
  doc.text("UZEE TECH • SUPER-D COMPATIBILITY", x + cellWidth / 2, y + 70, { align: "center" });
}

/**
 * Triggers direct browser printing of the A4 PDF via hidden iframe.
 */
export function printA4LabelsDirect(
  selectedItemsWithQty: SelectedLabelItem[],
  labelMode: LabelMode = "full"
): void {
  const doc = generateA4LabelsPdf(selectedItemsWithQty, labelMode);
  const blob = doc.output("blob");
  const blobUrl = URL.createObjectURL(blob);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.top = "0";
  iframe.style.left = "0";
  iframe.style.width = "1px";
  iframe.style.height = "1px";
  iframe.style.opacity = "0.01";
  iframe.src = blobUrl;

  document.body.appendChild(iframe);

  iframe.onload = () => {
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
        URL.revokeObjectURL(blobUrl);
      }, 60000); // Clean up after 1 minute
    }, 250);
  };
}

