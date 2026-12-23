import { useState, type ReactNode } from 'react';
import {
  Home20Regular, Navigation20Regular, Search20Regular, Settings20Regular, Star20Regular, TaskListSquareLtr20Regular,
} from '@fluentui/react-icons';
import { useApp } from '../contexto';
import type { Rota } from '../tipos';

export function Menu({ rota }: { rota: Rota }) {
  const { ir, panorama } = useApp();
  const [recolhido, setRecolhido] = useState(false);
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
      {favoritos.length > 0 && !recolhido && <div className="rotulo">Favoritos</div>}
      {favoritos.map((r) => item(r.nome, <Star20Regular />, rota.tela === 'projeto' && rota.id === r.id, { tela: 'projeto', id: r.id, aba: 'resumo' }))}
      <div className="espaco" />
      {item('Configurações', <Settings20Regular />, rota.tela === 'config', { tela: 'config' })}
    </nav>
  );
}
