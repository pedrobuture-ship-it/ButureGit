/** Cores de sintaxe. O highlight.js escapa o texto, então o HTML devolvido é seguro. */
import hljs from 'highlight.js/lib/common';

export function linguagemDe(caminho: string): string | null {
  const nome = caminho.split('/').pop()!.toLowerCase();
  const extensao = nome.includes('.') ? nome.split('.').pop()! : nome;
  return hljs.getLanguage(extensao) ? extensao : null;
}

export function realcar(texto: string, linguagem: string | null): string | null {
  // Linhas enormes (código minificado) travariam a rolagem.
  if (!linguagem || texto.length > 500) return null;
  return hljs.highlight(texto, { language: linguagem, ignoreIllegals: true }).value;
}
