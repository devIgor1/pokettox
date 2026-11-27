// Quote all text and neutralize spreadsheet formula prefixes, including leading whitespace.
export function csvCell(value:string) { const safe=/^[\s]*[=+\-@\t\r\n]/.test(value)?`'${value}`:value;return `"${safe.replace(/"/g,'""')}"`; }
export function paidCsv(rows:Array<{name:string;phone:string;service:string}>) { return '\uFEFF'+[["Nome do cliente","Número de telefone","Modalidade escolhida","Status"],...rows.map(r=>[r.name,r.phone,r.service,"pago / pronto para envio"])].map(r=>r.map(csvCell).join(";")).join("\r\n"); }
const reais = (cents: number | null) => cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
const CARD_STATUS: Record<string, string> = { pending: "Aguardando publicação", open: "Em disputa", sold: "Arrematada", unsold: "Não arrematada", cancelled: "Cancelada" };
type CsvCard = {
  label: string; collection: string | null; language: string; state: string; status: string; start_cents: number | null; bids: number; final_cents: number | null;
  winner: { name: string | null; phone: string | null } | null; provisional: boolean;
};
/** Auction result, one card per line, in publication order. */
export function auctionCsv(cards: CsvCard[]) {
  const header = ["Ordem", "Carta", "Coleção", "Idioma", "Condição ou nota", "Valor inicial (R$)", "Lances", "Status", "Arrematante", "Telefone", "Valor final (R$)"];
  const rows = cards.map((c, i) => [String(i + 1), c.label, c.collection ?? "", c.language, c.state, reais(c.start_cents), String(c.bids), CARD_STATUS[c.status] ?? c.status,
    c.winner ? c.winner.name ?? "Número oculto" : "", c.winner?.phone ? `+${c.winner.phone}` : "", reais(c.final_cents) + (c.provisional ? " (parcial)" : "")]);
  return "﻿" + [header, ...rows].map(r => r.map(csvCell).join(";")).join("\r\n");
}
