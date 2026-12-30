import { jsPDF } from 'jspdf';
import type { Order, SellerOrder } from '../types';

/**
 * Generates a downloadable PDF invoice from verified Firestore order records.
 * Never trusts client-submitted pricing — uses stored server/transaction order snapshots.
 */
export function downloadOrderInvoicePdf(order: Order, sellerOrders: SellerOrder[]): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;
  let y = 52;

  const invoiceNumber = `INV-${order.orderNumber}`;
  const orderDate = order.createdAt?.seconds
    ? new Date(order.createdAt.seconds * 1000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

  // Forest Green Header Band
  doc.setFillColor(23, 77, 50); // #174D32
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Uzhavan Harvest', margin, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(220, 237, 216); // #DCEED8
  doc.text('Direct-from-Farm Agriculture Marketplace', margin, 60);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TAX INVOICE', pageWidth - margin, 42, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Invoice #: ${invoiceNumber}`, pageWidth - margin, 58, { align: 'right' });
  doc.text(`Order Date: ${orderDate}`, pageWidth - margin, 72, { align: 'right' });

  y = 114;

  // Order & Customer Metadata
  doc.setTextColor(38, 53, 43);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL & SHIP TO', margin, y);
  doc.text('ORDER DETAILS', pageWidth / 2 + 20, y);

  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const addr = order.shippingAddress;
  doc.text(order.customerName || addr.fullName, margin, y);
  doc.text(`Order ID: ${order.orderNumber}`, pageWidth / 2 + 20, y);

  y += 13;
  doc.text(addr.line1, margin, y);
  doc.text(`Payment Method: ${order.paymentMethod.toUpperCase()}`, pageWidth / 2 + 20, y);

  y += 13;
  doc.text(`${addr.city}, ${addr.district}, ${addr.state} - ${addr.pinCode}`, margin, y);
  doc.text(`Payment Status: ${order.paymentStatus.toUpperCase()}`, pageWidth / 2 + 20, y);

  y += 13;
  doc.text(`Phone: ${addr.phone || '-'}`, margin, y);
  doc.text(`Order Status: ${order.orderStatus}`, pageWidth / 2 + 20, y);

  if (order.razorpayPaymentId) {
    y += 13;
    doc.text(`Email: ${order.customerEmail || '-'}`, margin, y);
    doc.text(`Payment Ref: ${order.razorpayPaymentId}`, pageWidth / 2 + 20, y);
  } else {
    y += 13;
    doc.text(`Email: ${order.customerEmail || '-'}`, margin, y);
  }

  y += 28;

  // Items Table Header
  doc.setFillColor(238, 246, 236); // #EEF6EC
  doc.rect(margin, y - 13, pageWidth - margin * 2, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(23, 77, 50);

  const colItem = margin + 8;
  const colFarm = margin + 215;
  const colQty = margin + 335;
  const colPrice = margin + 400;
  const colTotal = pageWidth - margin - 8;

  doc.text('Product', colItem, y + 2);
  doc.text('Farm Store', colFarm, y + 2);
  doc.text('Qty', colQty, y + 2, { align: 'right' });
  doc.text('Unit Price', colPrice, y + 2, { align: 'right' });
  doc.text('Amount', colTotal, y + 2, { align: 'right' });

  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(38, 53, 43);

  const rows = sellerOrders.flatMap((so) =>
    so.items.map((item) => ({
      name: item.name,
      store: so.storeName,
      qty: `${item.quantity} ${item.unit}`,
      price: `INR ${Number(item.price).toFixed(2)}`,
      total: `INR ${Number(item.lineTotal).toFixed(2)}`,
    }))
  );

  for (const row of rows) {
    if (y > 720) {
      doc.addPage();
      y = 50;
    }
    doc.setFontSize(8.8);
    doc.text(row.name.slice(0, 34), colItem, y);
    doc.text(row.store.slice(0, 22), colFarm, y);
    doc.text(row.qty, colQty, y, { align: 'right' });
    doc.text(row.price, colPrice, y, { align: 'right' });
    doc.text(row.total, colTotal, y, { align: 'right' });

    doc.setDrawColor(220, 229, 216);
    doc.line(margin, y + 6, pageWidth - margin, y + 6);
    y += 20;
  }

  // Totals Summary Box
  y += 14;
  const boxX = pageWidth - margin - 210;
  const valX = pageWidth - margin - 8;

  const drawSumRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9.2);
    doc.setTextColor(bold ? 23 : 61, bold ? 77 : 79, bold ? 50 : 67);
    doc.text(label, boxX, y);
    doc.text(value, valX, y, { align: 'right' });
    y += bold ? 20 : 16;
  };

  drawSumRow('Subtotal', `INR ${Number(order.subtotal || 0).toFixed(2)}`);
  if (order.discount > 0) {
    drawSumRow(
      `Discount${order.couponCode ? ` (${order.couponCode})` : ''}`,
      `- INR ${Number(order.discount).toFixed(2)}`
    );
  }
  drawSumRow(
    'Delivery Charges',
    order.shippingFee === 0 ? 'Free' : `INR ${Number(order.shippingFee || 0).toFixed(2)}`
  );
  drawSumRow('Applicable Tax (GST)', `INR ${Number(order.tax || 0).toFixed(2)}`);

  doc.setDrawColor(23, 77, 50);
  doc.line(boxX, y - 8, valX, y - 8);
  y += 4;
  drawSumRow('Total Amount', `INR ${Number(order.total || 0).toFixed(2)}`, true);

  // Footer Note
  const footerY = doc.internal.pageSize.getHeight() - 48;
  doc.setDrawColor(220, 229, 216);
  doc.line(margin, footerY - 12, pageWidth - margin, footerY - 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(91, 110, 97);
  doc.text(
    'Thank you for supporting local farmers on Uzhavan Harvest. This is a computer-generated invoice based on verified order records.',
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );

  doc.save(`${invoiceNumber}.pdf`);
}

export interface AdminReportPayload {
  dateRangeLabel: string;
  totalCustomers: number;
  totalFarmers: number;
  totalProducts: number;
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  monthlySales: Array<{ month: string; revenue: number; orders: number }>;
  bestSellers: Array<{ name: string; sold: number; revenue: number }>;
  categorySales: Array<{ category: string; revenue: number; count: number }>;
}

export function exportAdminReportCsv(report: AdminReportPayload): void {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines: string[] = [
    ['Uzhavan Harvest Business Report', report.dateRangeLabel].map(esc).join(','),
    '',
    ['Metric', 'Value'].map(esc).join(','),
    ['Total Registered Customers', report.totalCustomers].map(esc).join(','),
    ['Total Registered Farmers', report.totalFarmers].map(esc).join(','),
    ['Total Products', report.totalProducts].map(esc).join(','),
    ['Total Orders', report.totalOrders].map(esc).join(','),
    ['Completed Orders', report.completedOrders].map(esc).join(','),
    ['Cancelled Orders', report.cancelledOrders].map(esc).join(','),
    ['Total Sales Revenue (INR)', report.totalRevenue.toFixed(2)].map(esc).join(','),
    '',
    ['Monthly Sales', 'Orders', 'Revenue (INR)'].map(esc).join(','),
    ...report.monthlySales.map((m) => [m.month, m.orders, m.revenue.toFixed(2)].map(esc).join(',')),
    '',
    ['Best-Selling Products', 'Units Sold', 'Est. Revenue (INR)'].map(esc).join(','),
    ...report.bestSellers.map((p) => [p.name, p.sold, p.revenue.toFixed(2)].map(esc).join(',')),
    '',
    ['Category Sales', 'Items Ordered', 'Revenue (INR)'].map(esc).join(','),
    ...report.categorySales.map((c) => [c.category, c.count, c.revenue.toFixed(2)].map(esc).join(',')),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `uzhavan-harvest-report-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportAdminReportPdf(report: AdminReportPayload): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 44;

  doc.setFillColor(23, 77, 50);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Uzhavan Harvest — Business Report', margin, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Period: ${report.dateRangeLabel}  |  Generated: ${new Date().toLocaleDateString('en-IN')}`, margin, 56);

  let y = 104;
  doc.setTextColor(23, 77, 50);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Key Performance Metrics', margin, y);
  y += 18;

  const kpis: Array<[string, string]> = [
    ['Total Registered Customers', String(report.totalCustomers)],
    ['Total Registered Farmers', String(report.totalFarmers)],
    ['Total Products', String(report.totalProducts)],
    ['Total Orders', String(report.totalOrders)],
    ['Completed Orders', String(report.completedOrders)],
    ['Cancelled Orders', String(report.cancelledOrders)],
    ['Total Sales Revenue', `INR ${report.totalRevenue.toFixed(2)}`],
  ];

  doc.setFontSize(9.5);
  for (const [k, v] of kpis) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(61, 79, 67);
    doc.text(k, margin, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 77, 50);
    doc.text(v, pageWidth - margin, y, { align: 'right' });
    y += 17;
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 77, 50);
  doc.text('Monthly Sales', margin, y);
  y += 16;
  doc.setFontSize(9);
  if (report.monthlySales.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('No orders recorded in this date range.', margin, y);
    y += 16;
  } else {
    for (const m of report.monthlySales.slice(-8)) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(38, 53, 43);
      doc.text(`${m.month} (${m.orders} orders)`, margin, y);
      doc.text(`INR ${m.revenue.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
      y += 15;
    }
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 77, 50);
  doc.text('Best-Selling Products', margin, y);
  y += 16;
  doc.setFontSize(9);
  if (report.bestSellers.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('No product sales recorded in this date range.', margin, y);
    y += 16;
  } else {
    for (const p of report.bestSellers.slice(0, 8)) {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(38, 53, 43);
      doc.text(`${p.name.slice(0, 42)} (${p.sold} sold)`, margin, y);
      doc.text(`INR ${p.revenue.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
      y += 15;
    }
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 77, 50);
  doc.text('Category-Wise Sales', margin, y);
  y += 16;
  doc.setFontSize(9);
  if (report.categorySales.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('No category sales recorded in this date range.', margin, y);
  } else {
    for (const c of report.categorySales.slice(0, 10)) {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(38, 53, 43);
      doc.text(`${c.category} (${c.count} items)`, margin, y);
      doc.text(`INR ${c.revenue.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
      y += 15;
    }
  }

  doc.save(`uzhavan-harvest-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
