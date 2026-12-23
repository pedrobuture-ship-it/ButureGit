import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogBody, DialogContent, DialogSurface, Input } from '@fluentui/react-components';
import { Bot20Regular, Folder20Regular, Search20Regular, TaskListSquareLtr20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Item } from '../tipos';

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

interface Opcao {
  chave: string;
  tipo: 'Projeto' | 'Sessão' | 'Tarefa';
  nome: string;
  detalhe: string;
  ir: () => void;
}

/** Ctrl+P: pular para qualquer projeto, sessão ou tarefa. */
export function Paleta({ fechar }: { fechar: () => void }) {
  const { panorama, ir } = useApp();
  const central = useCentral();
  const [busca, setBusca] = useState('');
  const [marcada, setMarcada] = useState(0);
  const [tarefas, setTarefas] = useState<Item[]>([]);

  useEffect(() => {
    api.todasTarefas().then((t) => setTarefas(t.tarefas.filter((x) => x.status !== 'feita')), () => {});
  }, []);

  const opcoes = useMemo(() => {
    const nomeDe = (id: string | null) => panorama.repos.find((r) => r.id === id)?.nome ?? '';
    const todas: Opcao[] = [
      ...central.painel.sessoes.filter((s) => s.viva).map((s): Opcao => ({
        chave: `s-${s.chave}`, tipo: 'Sessão', nome: s.nome ?? s.ferramentaNome, detalhe: nomeDe(s.projeto) || s.pasta,
        // A que está em outro terminal só dá para trazer pela tela de Sessões.
        ir: () => void (s.conectavel || s.terminal !== null ? central.conectar(s) : ir({ tela: 'sessoes' })),
      })),
      ...panorama.repos.map((r): Opcao => ({
        chave: `p-${r.id}`, tipo: 'Projeto', nome: r.nome, detalhe: r.caminho, ir: () => void ir(central.rotaDe(r.id)),
      })),
      ...tarefas.map((t): Opcao => ({
        chave: `t-${t.projeto}-${t.arquivo}`, tipo: 'Tarefa', nome: t.titulo, detalhe: nomeDe(t.projeto),
        ir: () => void ir({ tela: 'projeto', id: t.projeto, aba: 'tarefas', arquivo: t.arquivo }),
      })),
    ];
    const partes = semAcento(busca).split(/\s+/).filter(Boolean);
    return todas.filter((o) => partes.every((p) => semAcento(`${o.nome} ${o.detalhe}`).includes(p))).slice(0, 30);
  }, [busca, panorama.repos, central, tarefas, ir]);

  const escolher = (o?: Opcao) => {
    if (!o) return;
    fechar();
    o.ir();
  };
  const atual = Math.min(marcada, Math.max(0, opcoes.length - 1));

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && fechar()}>
      <DialogSurface className="paleta" aria-label="Ir para">
        <DialogBody>
          <DialogContent>
            <Input
              autoFocus className="paleta-busca" contentBefore={<Search20Regular />} placeholder="Ir para um projeto, sessão ou tarefa"
              role="combobox" aria-expanded aria-controls="paleta-opcoes" aria-activedescendant={opcoes[atual] ? `opcao-${atual}` : undefined}
              value={busca} onChange={(_, d) => { setBusca(d.value); setMarcada(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const passo = e.key === 'ArrowDown' ? 1 : -1;
                  const nova = (atual + passo + opcoes.length) % Math.max(1, opcoes.length);
                  setMarcada(nova);
                  document.getElementById(`opcao-${nova}`)?.scrollIntoView({ block: 'nearest' });
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  escolher(opcoes[atual]);
                }
              }}
            />
            <div id="paleta-opcoes" role="listbox" aria-label="Resultados" className="paleta-lista">
              {opcoes.map((o, i) => (
                <button key={o.chave} id={`opcao-${i}`} role="option" aria-selected={i === atual} onClick={() => escolher(o)}>
                  {o.tipo === 'Projeto' ? <Folder20Regular /> : o.tipo === 'Sessão' ? <Bot20Regular /> : <TaskListSquareLtr20Regular />}
                  <span className="corta">{o.nome}</span>
                  <small className="corta">{o.detalhe}</small>
                  <small>{o.tipo}</small>
                </button>
              ))}
              {opcoes.length === 0 && <div className="vazio">Nada encontrado.</div>}
            </div>
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
