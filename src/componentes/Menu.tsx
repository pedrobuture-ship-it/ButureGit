import { useState, type ReactNode } from 'react';
import {
  Bot20Regular, Home20Regular, Navigation20Regular, Search20Regular, Settings20Regular, Star20Regular, TaskListSquareLtr20Regular,
} from '@fluentui/react-icons';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Rota } from '../tipos';

export function Menu({ rota }: { rota: Rota }) {
  const { ir, panorama } = useApp();
  const [recolhido, setRecolhido] = useState(false);
  const { painel } = useCentral();
  const esperando = painel.sessoes.filter((s) => s.situacao === 'esperando').length;
  const favoritos = panorama.repos.filter((r) => r.favorito);

  const item = (nome: string, icone: ReactNode, ativo: boolean, destino: Rota) => (
    <button key={nome + ('id' in destino ? destino.id : '')} title={nome} aria-label={nome} aria-current={ativo ? 'page' : undefined} onClick={() => ir(destino)}>
      {icone}
      {!recolhido && <span>{nome}</span>}
    </button>
  );

  return (
    <nav className={recolhido ? 'menu recolhido' : 'menu'} aria-label="Principal">
      <button aria-label="Recolher ou expandir o menu" onClick={() => setRecolhido(!recolhido)}><Navigation20Regular /></button>
      {item('Visão geral', <Home20Regular />, rota.tela === 'geral', { tela: 'geral' })}
      {item('Tarefas', <TaskListSquareLtr20Regular />, rota.tela === 'tarefas', { tela: 'tarefas' })}
      {item('Busca', <Search20Regular />, rota.tela === 'busca', { tela: 'busca' })}
      <button title="Sessões de IA" aria-label={esperando ? `Sessões, ${esperando} esperando você` : 'Sessões'} aria-current={rota.tela === 'sessoes' ? 'page' : undefined} onClick={() => void ir({ tela: 'sessoes' })}>
        <Bot20Regular />
        {!recolhido && <span>Sessões</span>}
        {esperando > 0 && <b className="contador">{esperando}</b>}
      </button>
      {favoritos.length > 0 && !recolhido && <div className="rotulo">Favoritos</div>}
      {favoritos.map((r) => item(r.nome, <Star20Regular />, rota.tela === 'projeto' && rota.id === r.id, { tela: 'projeto', id: r.id, aba: 'resumo' }))}
      <div className="espaco" />
      {item('Configurações', <Settings20Regular />, rota.tela === 'config', { tela: 'config' })}
    </nav>
  );
}
