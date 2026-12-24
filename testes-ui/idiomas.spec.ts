import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { en } from '../src/idiomas/en';

const arquivos = (pasta: string): string[] =>
  readdirSync(pasta).flatMap((n) => (statSync(join(pasta, n)).isDirectory() ? arquivos(join(pasta, n)) : [join(pasta, n)]));

test('idiomas: todo texto da interface tem inglês, com os mesmos lugares de {0}', () => {
  const faltando: string[] = [];
  const lugares = (s: string) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
  for (const arquivo of arquivos('src').filter((a) => /\.tsx?$/.test(a))) {
    const fonte = ts.createSourceFile(arquivo, readFileSync(arquivo, 'utf8'), ts.ScriptTarget.Latest, true);
    const ver = (no: ts.Node) => {
      if (ts.isCallExpression(no) && no.expression.getText() === 'tx') {
        const alvos = [no.arguments[0]];
        // tx(condição ? 'a' : 'b', …) traduz um dos dois.
        while (alvos.length) {
          const a = alvos.pop()!;
          if (ts.isConditionalExpression(a)) alvos.push(a.whenTrue, a.whenFalse);
          else if (ts.isStringLiteralLike(a) && en[a.text] === undefined) faltando.push(`${arquivo}: ${a.text}`);
        }
      }
      ts.forEachChild(no, ver);
    };
    ver(fonte);
  }
  expect(faltando).toEqual([]);
  // Uma parte que o inglês não usa (o "s" do plural) pode sumir; o contrário mostraria "{1}" na tela.
  const sobrando = Object.entries(en).filter(([pt, i]) => (lugares(i).match(/\d/g) ?? []).some((n) => !pt.includes(`{${n}}`)));
  expect(sobrando).toEqual([]);
});
