/** A faixa do topo da tela Sessões: os projetos fixados, para abrir uma IA com um clique. */
import { useEffect, useRef, useState } from 'react';
import { Button, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, SplitButton, type MenuButtonProps } from '@fluentui/react-components';
import { Add16Regular, MoreHorizontal16Regular, Pin16Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { abrirMenu } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { IconeProjeto } from '../icones';
import type { Repo } from '../tipos';
import { tx, local } from '../i18n';

export function FaixaFixados() {
  const { panorama } = useApp();
  const central = useCentral();
  const { fixados, recentes, icones } = central.lateral;
  const [usados, setUsados] = useState<string[]>([]);
  // O `ref` decide quem está sendo arrastado.
  const arrastado = useRef<string | null>(null);
  const menuProjeto = useMenuProjeto();
  useEffect(() => void api.uso().then((u) => setUsados(u?.maisUsados.map((m) => m.projeto) ?? []), () => {}), []);

  const repo = (id: string) => panorama.repos.find((r) => r.id === id);
  const achar = (ids: string[]) => ids.map(repo).filter((r): r is Repo => !!r);
  const presos = achar(fixados);
  // Sem nada fixado, sugere os mais usados (ou, no começo, os visitados há pouco).
  const mostrados = presos.length ? presos : achar(usados.length ? usados : recentes).slice(0, 3);
  const soltos = panorama.repos.filter((r) => !fixados.includes(r.id)).sort((a, b) => a.nome.localeCompare(b.nome, local()));
  if (!panorama.repos.length) return null;

  const fixar = (projeto: string, valor: boolean) => void central.mudarLateral({ acao: 'fixar', projeto, fixar: valor });
  const ordenar = (projetos: string[]) => void central.mudarLateral({ acao: 'ordenarFixados', projetos });
  const mover = (id: string, para: number) => {
    const nova = presos.map((r) => r.id).filter((x) => x !== id);
    nova.splice(para, 0, id);
    ordenar(nova);
  };

  return (
    <section className="fixados" aria-label={presos.length ? tx('Projetos fixados') : tx('Projetos mais usados')}>
      <div className="linha-flex">
        <h2>{presos.length ? tx('Fixados') : tx('Mais usados')}</h2>
        {!presos.length && <span className="fraco">{tx('Fixe os que você quer sempre aqui.')}</span>}
        <span style={{ flex: 1 }} />
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button size="small" appearance="subtle" icon={<Add16Regular />} disabled={!soltos.length}>{tx('Fixar projeto')}</Button>
          </MenuTrigger>
          <MenuPopover className="menu-longo">
            <MenuList>
              {soltos.map((r) => <MenuItem key={r.id} icon={<IconeProjeto nome={icones[r.id]} />} onClick={() => fixar(r.id, true)}>{r.nome}</MenuItem>)}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      <div className="cartoes-fixados">
        {mostrados.map((r, i) => {
          const vivas = central.painel.sessoes.filter((s) => s.viva && s.projeto === r.id);
          const esperando = vivas.filter((s) => s.situacao === 'esperando').length;
          const preso = presos.length > 0;
          const outras = central.painel.ferramentas.filter((f) => f.instalada);
          return (
            <div
              key={r.id} className="painel cartao-fixado" role="group" aria-label={tx('Projeto {0}', r.nome)} draggable={preso}
              onContextMenu={(e) => abrirMenu(e, menuProjeto(r, {
                ordem: preso ? [
                  { nome: tx('Mover para a esquerda'), desligado: i === 0, acao: () => mover(r.id, i - 1) },
                  { nome: tx('Mover para a direita'), desligado: i === mostrados.length - 1, acao: () => mover(r.id, i + 1) },
                ] : [],
              }))}
              onDragStart={(e) => {
                arrastado.current = r.id;
                e.dataTransfer.setData('application/x-buturegit-fixado', r.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => (arrastado.current = null)}
              onDragOver={(e) => arrastado.current && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = arrastado.current;
                arrastado.current = null;
                if (id && id !== r.id) mover(id, i);
              }}
            >
              <div className="topo-cartao">
                <IconeProjeto nome={icones[r.id]} />
                <strong title={r.nome}>{r.nome}</strong>
                {preso ? (
                  <Menu>
                    <MenuTrigger disableButtonEnhancement>
                      <Button size="small" appearance="subtle" icon={<MoreHorizontal16Regular />} aria-label={tx('Organizar {0}', r.nome)} />
                    </MenuTrigger>
                    <MenuPopover>
                      <MenuList>
                        <MenuItem disabled={i === 0} onClick={() => mover(r.id, i - 1)}>{tx('Mover para a esquerda')}</MenuItem>
                        <MenuItem disabled={i === mostrados.length - 1} onClick={() => mover(r.id, i + 1)}>{tx('Mover para a direita')}</MenuItem>
                        <MenuDivider />
                        <MenuItem onClick={() => fixar(r.id, false)}>{tx('Desafixar')}</MenuItem>
                      </MenuList>
                    </MenuPopover>
                  </Menu>
                ) : (
                  <Button size="small" appearance="subtle" icon={<Pin16Regular />} aria-label={tx('Fixar {0}', r.nome)} title={tx('Fixar')} onClick={() => fixar(r.id, true)} />
                )}
              </div>
              <div className={esperando ? 'situacao-cartao esperando' : 'fraco situacao-cartao'}>
                {!vivas.length ? tx('Nenhuma sessão aberta') : esperando ? tx('{0} esperando você', esperando) : vivas.length === 1 ? tx('1 sessão aberta') : tx('{0} sessões abertas', vivas.length)}
              </div>
              <Menu positioning="below-end">
                <MenuTrigger disableButtonEnhancement>
                  {(gatilho: MenuButtonProps) => (
                    <SplitButton
                      size="small" menuButton={{ ...gatilho, 'aria-label': tx('Mais opções para {0}', r.nome) }}
                      primaryActionButton={{ 'aria-label': tx('Nova sessão em {0}', r.nome), onClick: () => void central.novaRapida(r.id, r.nome) }}
                    >
                      {tx('Nova sessão')}
                    </SplitButton>
                  )}
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    {outras.map((f) => (
                      <MenuItem key={f.ferramenta} onClick={() => void central.novaRapida(r.id, r.nome, f.ferramenta)}>{tx('Nova com {0}', f.nome)}</MenuItem>
                    ))}
                    <MenuDivider />
                    <MenuItem disabled={!central.ferramentaDe(r.id)} onClick={() => void central.retomar(r.id, r.nome, central.ferramentaDe(r.id)!)}>{tx('Retomar a última')}</MenuItem>
                    <MenuItem onClick={() => void central.abrirShell(r.id, r.nome)}>{tx('Terminal')}</MenuItem>
                    <MenuItem onClick={() => central.setNova({ projeto: r.id })}>{tx('Com opções…')}</MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            </div>
          );
        })}
      </div>
    </section>
  );
}
