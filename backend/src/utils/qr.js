// Turns text into a QR code matrix: an array of strings, one per row, "1" for a dark square and "0" for a light one.
// The screens draw it as SVG and the PDF writer draws it as small squares, so nothing needs an image file.
const QRCode = require("qrcode");

function matrix(text) {
    const code = QRCode.create(String(text), { errorCorrectionLevel: "M" });
    const size = code.modules.size;
    const rows = [];
    for (let r = 0; r < size; r++) {
        let line = "";
        for (let c = 0; c < size; c++) line += code.modules.get(r, c) ? "1" : "0";
        rows.push(line);
    }
    return rows;
}

module.exports = { matrix };
