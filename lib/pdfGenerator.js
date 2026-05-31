import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function gerarRecibo({ nome, endereco, valor, data, numero }) {
  const doc = await PDFDocument.create();
  const width = 226.77; // 80mm in points
  const height = 420;
  const page = doc.addPage([width, height]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const draw = (txt, x, y, size = 10, useBold = false) => {
    page.drawText(String(txt), {
      x,
      y,
      size,
      font: useBold ? bold : font,
      color: rgb(0, 0, 0),
    });
  };

  const money = Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  let y = height - 28;
  draw("RECIBO", 76, y, 16, true);
  y -= 24;
  draw("--------------------------------", 18, y, 10);
  y -= 20;
  draw(`Cliente: ${nome || ""}`, 16, y, 10);
  y -= 18;
  draw(`Endereco: ${endereco || ""}`, 16, y, 10);
  y -= 18;
  draw(`Data: ${data || ""}`, 16, y, 10);
  y -= 18;
  draw(`Numero: ${numero || ""}`, 16, y, 10);
  y -= 24;
  draw(`Valor: ${money}`, 16, y, 12, true);
  y -= 28;
  draw("Recebemos de forma integral.", 16, y, 10);
  y -= 38;
  draw("_________________________", 32, y, 10);
  y -= 16;
  draw("Assinatura", 86, y, 9);

  const pdfBytes = await doc.save();
  return new Blob([pdfBytes], { type: "application/pdf" });
}
