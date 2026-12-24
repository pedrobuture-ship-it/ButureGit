import { createContext, useContext } from 'react';
import type { Passo } from './guia/passos';
import type { Config, Panorama, Rota } from './tipos';

export interface Pergunta {
  titulo: string;
  texto: string;
  confirmar: string;
}

export interface Contexto {
  panorama: Panorama;
  config: Config;
  /** Muda sempre que um arquivo da pasta de dados muda. */
  revisao: number;
  carregando: boolean;
  atualizar: () => Promise<void>;
  recarregarConfig: () => Promise<void>;
  /** `false` se a pessoa preferiu ficar (há edição não salva). */
  ir: (rota: Rota) => Promise<boolean>;
  avisar: (texto: string, tipo?: 'success' | 'error' | 'info') => void;
  /** Executa uma ação e mostra o erro, se houver. */
  tentar: (acao: () => Promise<unknown>, sucesso?: string) => Promise<boolean>;
  perguntar: (p: Pergunta) => Promise<boolean>;
  /** Há edição não salva: navegar ou fechar pede confirmação. */
  marcarSujo: (sujo: boolean) => void;
  /** Começa um tour com o lêmure. */
  guiar: (passos: Passo[]) => void;
  emTour: boolean;
}

export const ContextoApp = createContext<Contexto>(null!);
export const useApp = () => useContext(ContextoApp);
