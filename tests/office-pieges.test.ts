// Fichiers Office malformés : la lecture se termine vite (aucun motif quadratique), et les fichiers normaux se lisent comme avant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { docxToText, xlsxToText } from '../supabase/functions/_shared/office.ts';

const vite = (nom: string, lire: () => unknown): void => {
  const debut = performance.now();
  try { lire(); } catch { /* un refus convient : seul le blocage est interdit */ }
  assert.ok(performance.now() - debut < 2000, `${nom} : ${Math.round(performance.now() - debut)} ms`);
};

test('DOCX et XLSX piégés : aucun blocage', () => {
  const n = 300_000;
  vite('docx « < »', () => docxToText(zipSync({ 'word/document.xml': strToU8('<'.repeat(n)) })));
  vite('docx « <w:br »', () => docxToText(zipSync({ 'word/document.xml': strToU8('<w:br'.repeat(n)) })));
  for (const motif of ['<row>', '<row', '<c ', '<c r="A1">']) {
    vite(`xlsx « ${motif} »`, () => xlsxToText(zipSync({ 'xl/worksheets/sheet1.xml': strToU8(`<row>${motif.repeat(n)}</row>`) })));
  }
  vite('xlsx « <si> »', () => xlsxToText(zipSync({ 'xl/sharedStrings.xml': strToU8('<si><t>'.repeat(n)), 'xl/worksheets/sheet1.xml': strToU8('<row/>') })));
  vite('xlsx « <sheet »', () => xlsxToText(zipSync({ 'xl/workbook.xml': strToU8('<sheet '.repeat(n)), 'xl/worksheets/sheet1.xml': strToU8('<row/>') })));
});

test('XLSX normal : chaînes partagées, en ligne, nombres et cellules vides', () => {
  const texte = xlsxToText(zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Comptes" sheetId="1"/></sheets></workbook>'),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>Loyer</t></si><si><r><t xml:space="preserve">Dépôt </t></r><r><t>&amp; caution</t></r></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8('<cols><col min="1"/></cols><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1"><v>850</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="inlineStr"><is><t>note</t></is></c></row></sheetData>'),
  }));
  assert.equal(texte, '## Feuille Comptes\nLoyer;;850\nDépôt & caution;note');
});
