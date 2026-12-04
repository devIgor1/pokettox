// Cards from a spreadsheet (CSV) into an auction draft. Pure functions, used in the browser.
import { CARD_CONDITIONS, CARD_LANGUAGES, normalGrade, parseMoney, parsePercent, suggestedIncrement } from "./auction";

export const IMPORT_COLUMNS = ["nome", "numeracao", "idioma", "tipo", "condicao", "graduadora", "nota", "valor_base", "valor_inicial", "incremento", "dono", "comissao"] as const;
/** Example file offered for download: the header and two lines showing a raw and a graded card. */
export const IMPORT_TEMPLATE = "﻿" + [IMPORT_COLUMNS.join(";"),
  "Charizard ex;223/197;PT;raw;NM;;;1200;500;50;;",
  "Pikachu;025/165;JP;graduada;;PSA;9;400;150;;Fulano (consignado);15",
].join("\r\n");
export const IMPORT_MAX_ROWS = 200;

export type ImportedCard = {
  name: string; number: string; language: string; kind: "raw" | "graded"; condition: string | null; grader: string | null; grade: string | null;
  baseCents: number | null; startCents: number | null; incrementCents: number | null;
  /** Name of the owner as typed (matched to the register by whoever imports) and the commission, when the sheet says one. */
  ownerName: string; commissionBps: number | null;
};

/** Splits CSV text into rows of cells. Accepts ";" or "," as the separator (whichever the header uses) and quoted cells. */
export function parseCsv(text: string) {
  const clean = text.replace(/^﻿/, ""), header = clean.split(/\r?\n/, 1)[0] ?? "";
  const separator = header.split(";").length >= header.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator) { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
// Header names people actually type, mapped to the column they mean. Other columns (such as the
// "colecao" of older spreadsheets) are ignored.
const ALIASES: Record<string, typeof IMPORT_COLUMNS[number]> = {
  nome: "nome", carta: "nome", numeracao: "numeracao", numero: "numeracao", idioma: "idioma", lingua: "idioma",
  tipo: "tipo", condicao: "condicao", estado: "condicao", graduadora: "graduadora", nota: "nota",
  valorbase: "valor_base", liga: "valor_base", valorliga: "valor_base", ebay: "valor_base", valorebay: "valor_base",
  valorinicial: "valor_inicial", lanceinicial: "valor_inicial", inicial: "valor_inicial", incremento: "incremento", aumento: "incremento",
  dono: "dono", proprietario: "dono", consignante: "dono", comissao: "comissao", percentual: "comissao",
};

/**
 * Reads the cards of a spreadsheet. Lines that cannot be understood are skipped and reported; a card
 * may come incomplete (it is a draft), but what is filled in must be valid.
 */
export function importCards(text: string) {
  const rows = parseCsv(text), cards: ImportedCard[] = [], problems: string[] = [];
  if (rows.length < 2) return { cards, problems: ["A planilha está vazia. Use o modelo: a primeira linha tem os nomes das colunas."] };
  const columns = rows[0].map(h => ALIASES[plain(h)]);
  if (!columns.includes("nome")) return { cards, problems: ["Não encontrei a coluna \"nome\". Use o modelo de planilha."] };
  for (const [index, row] of rows.slice(1).entries()) {
    const line = index + 2, get = (column: typeof IMPORT_COLUMNS[number]) => row[columns.indexOf(column)] ?? "";
    if (cards.length >= IMPORT_MAX_ROWS) { problems.push(`Linha ${line} em diante: o limite é de ${IMPORT_MAX_ROWS} cartas por importação.`); break; }
    const name = get("nome").slice(0, 150);
    if (!name) { problems.push(`Linha ${line}: sem nome, ignorada.`); continue; }
    const fail = (what: string) => { problems.push(`Linha ${line} (${name}): ${what}; ignorada.`); };
    const language = (get("idioma") || "PT").toUpperCase();
    if (!CARD_LANGUAGES.some(([code]) => code === language)) { fail(`idioma "${get("idioma")}" desconhecido (use ${CARD_LANGUAGES.map(([c]) => c).join(", ")})`); continue; }
    const grader = get("graduadora").slice(0, 40), kind = /^grad/i.test(get("tipo")) || (!get("tipo") && grader) ? "graded" : "raw";
    const condition = (get("condicao") || "NM").toUpperCase();
    if (kind === "raw" && !CARD_CONDITIONS.some(([code]) => code === condition)) { fail(`condição "${get("condicao")}" desconhecida (use ${CARD_CONDITIONS.map(([c]) => c).join(", ")})`); continue; }
    const money: Record<string, number | null> = {};
    let bad = "";
    for (const column of ["valor_base", "valor_inicial", "incremento"] as const) {
      money[column] = get(column) ? parseMoney(get(column)) : null;
      if (get(column) && money[column] === null) bad = `valor "${get(column)}" inválido em ${column}`;
    }
    if (bad) { fail(bad); continue; }
    const commissionBps = get("comissao") ? parsePercent(get("comissao")) : null;
    if (get("comissao") && commissionBps === null) { fail(`comissão "${get("comissao")}" inválida (use um percentual de 0 a 100)`); continue; }
    cards.push({
      name, number: get("numeracao").slice(0, 40), language, kind,
      condition: kind === "raw" ? condition : null, grader: kind === "graded" ? grader || null : null, grade: kind === "graded" && get("nota") ? normalGrade(get("nota")).slice(0, 5) : null,
      baseCents: money.valor_base, startCents: money.valor_inicial,
      incrementCents: money.incremento ?? (money.valor_inicial ? suggestedIncrement(money.valor_inicial) : null),
      ownerName: get("dono").slice(0, 80), commissionBps,
    });
  }
  return { cards, problems };
}
