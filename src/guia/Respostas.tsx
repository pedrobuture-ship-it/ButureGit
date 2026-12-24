/** O que o lêmure responde pelo menu, com os dados que o app já tem. Nada é enviado nem gerado. */
import { useEffect, useState } from 'react';
import { api, mensagemDe } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { falar } from '../sons';
import type { Rota } from '../tipos';
import { tx } from '../i18n';

export type Assunto = 'usados' | 'notas' | 'pendente';

export const TITULOS: Record<Assunto, string> = { get usados() { return tx('Meus repos mais usados'); }, get notas() { return tx('Minhas anotações'); }, get pendente() { return tx('O que está pendente'); } };

interface Linha { texto: string; detalhe?: string; abrir: () => void }
interface Resposta { fala: string; linhas: Linha[] }

/** Quantas linhas cabem no balão sem virar uma lista comprida. */
const MAXIMO = 8;

export function Respostas({ assunto, fechar }: { assunto: Assunto; fechar: () => void }) {
  const { panorama, ir } = useApp();
  const central = useCentral();
  const [resposta, setResposta] = useState<Resposta | null>(null);

  useEffect(() => {
    let vivo = true;
    const nome = (id: string) => panorama.repos.find((r) => r.id === id)?.nome;
    const para = (rota: Rota) => () => {
      fechar();
      void ir(rota);
    };
    const projeto = (id: string) => para(central.rotaDe(id));

    const responder = async (): Promise<Resposta> => {
      if (assunto === 'usados') {
        const uso = await api.uso();
        if (uso.dias < 7) {
          const linhas = central.lateral.recentes.filter(nome).slice(0, 5).map((id) => ({ texto: nome(id)!, abrir: projeto(id) }));
          return { fala: linhas.length ? tx('Ainda estou te conhecendo. Por enquanto, os seus recentes:') : tx('Abra um projeto e eu começo a contar.'), linhas };
        }
        const linhas = uso.maisUsados.filter((u) => nome(u.projeto)).map((u) => ({ texto: nome(u.projeto)!, detalhe: `${u.vezes}×`, abrir: projeto(u.projeto) }));
        return { fala: linhas.length ? tx('Os que você mais usou nos últimos 30 dias:') : tx('Você não abriu nenhum projeto nos últimos 30 dias.'), linhas };
      }
      if (assunto === 'notas') {
        const linhas = (await api.notasRecentes()).map((n) => ({
          texto: n.titulo, detalhe: nome(n.projeto), abrir: para({ tela: 'projeto', id: n.projeto, aba: 'notas', arquivo: n.arquivo }),
        }));
        return { fala: linhas.length ? tx('Suas últimas anotações:') : tx('Você ainda não tem anotações.'), linhas };
      }
      const hoje = new Date().toLocaleDateString('sv-SE');
      const atrasadas = (await api.todasTarefas()).tarefas.filter((t) => t.status !== 'feita' && t.prazo && t.prazo < hoje && nome(t.projeto));
      const linhas: Linha[] = [
        ...central.painel.sessoes.filter((s) => s.viva && s.situacao === 'esperando').map((s) => ({
          texto: s.nome ?? s.ferramentaNome, detalhe: tx('IA esperando você'),
          abrir: () => {
            fechar();
            void (s.conectavel || s.terminal !== null ? central.conectar(s) : ir({ tela: 'sessoes' }));
          },
        })),
        ...atrasadas.map((t) => ({ texto: t.titulo, detalhe: `atrasada · ${nome(t.projeto)}`, abrir: para({ tela: 'projeto', id: t.projeto, aba: 'tarefas', arquivo: t.arquivo }) })),
        ...panorama.repos.filter((r) => r.alteracoes > 0).map((r) => ({ texto: r.nome, detalhe: tx('{0} sem commit', r.alteracoes), abrir: para({ tela: 'projeto', id: r.id, aba: 'alteracoes' }) })),
        ...panorama.repos.filter((r) => r.semPush > 0).map((r) => ({ texto: r.nome, detalhe: tx('{0} sem push', r.semPush), abrir: para({ tela: 'projeto', id: r.id, aba: 'commits' }) })),
      ];
      return { fala: linhas.length ? tx('Isto está esperando por você:') : tx('Tudo em dia!'), linhas };
    };

    setResposta(null);
    responder().then(
      (r) => {
        if (!vivo) return;
        setResposta(r);
        falar(r.fala);
      },
      (e) => vivo && setResposta({ fala: mensagemDe(e), linhas: [] }),
    );
    return () => {
      vivo = false;
    };
    // A resposta é a do momento em que a pessoa perguntou.
  }, [assunto]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!resposta) return <p>{tx('Deixa eu ver…')}</p>;
  const resto = resposta.linhas.length - MAXIMO;
  return (
    <>
      <p aria-live="polite">{resposta.fala}</p>
      {resposta.linhas.length > 0 && (
        <ul>
          {resposta.linhas.slice(0, MAXIMO).map((l, i) => (
            <li key={i}>
              <button onClick={l.abrir}><span className="corta">{l.texto}</span>{l.detalhe && <small>{l.detalhe}</small>}</button>
            </li>
          ))}
        </ul>
      )}
      {resto > 0 && <p className="fraco">{tx('e mais {0}.', resto)}</p>}
    </>
  );
}
