import { useEffect, useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, MessageBar,
  MessageBarBody, Select,
} from '@fluentui/react-components';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Ferramenta, Item } from '../tipos';
import { tx, local } from '../i18n';

export function NovaSessao() {
  const central = useCentral();
  if (!central.nova) return null;
  return <Formulario inicial={central.nova} />;
}

function Formulario({ inicial }: { inicial: { projeto?: string; tarefa?: string; ferramenta?: Ferramenta } }) {
  const { panorama } = useApp();
  const central = useCentral();
  const repos = [...panorama.repos].sort((a, b) => a.nome.localeCompare(b.nome, local()));
  const instaladas = central.painel.ferramentas.filter((f) => f.instalada);
  const [projeto, setProjeto] = useState(inicial.projeto ?? repos[0]?.id ?? '');
  const [escolhida, setEscolhida] = useState<Ferramenta | ''>(inicial.ferramenta ?? '');
  const [tarefa, setTarefa] = useState(inicial.tarefa ?? '');
  const [tarefas, setTarefas] = useState<Item[]>([]);
  const [worktree, setWorktree] = useState<boolean | null>(null);
  const [fundo, setFundo] = useState(false);
  const ferramenta = escolhida || central.ferramentaDe(projeto);

  useEffect(() => {
    let vale = true;
    api.itens(projeto, 'tarefa').then((l) => vale && setTarefas(l.filter((t) => t.status !== 'feita' && !t.aviso)), () => vale && setTarefas([]));
    return () => void (vale = false);
  }, [projeto]);

  const repo = repos.find((r) => r.id === projeto);
  const vivas = central.painel.sessoes.filter((s) => s.viva && s.projeto === projeto);
  const separar = ferramenta === 'claude' && (worktree ?? vivas.length > 0);
  const fechar = () => central.setNova(null);

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && fechar()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{tx('Nova sessão de IA')}</DialogTitle>
          <DialogContent className="formulario-sessao">
            {instaladas.length === 0 && (
              <MessageBar intent="warning"><MessageBarBody>{tx('Nenhuma ferramenta de IA foi encontrada neste computador.')}</MessageBarBody></MessageBar>
            )}
            <Field label={tx('Projeto')}>
              <Select value={projeto} onChange={(_, d) => { setProjeto(d.value); setTarefa(''); }}>
                {repos.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
              </Select>
            </Field>
            <Field label={tx('Ferramenta')}>
              <Select value={ferramenta ?? ''} onChange={(_, d) => setEscolhida(d.value as Ferramenta)}>
                {instaladas.map((f) => <option key={f.ferramenta} value={f.ferramenta}>{f.nome}</option>)}
              </Select>
            </Field>
            <Field label={tx('Tarefa (opcional)')} hint={tarefa ? tx('A sessão já começa trabalhando nela.') : undefined}>
              <Select value={tarefa} onChange={(_, d) => setTarefa(d.value)}>
                <option value="">{tx('Nenhuma, só abrir')}</option>
                {tarefas.map((t) => <option key={t.arquivo} value={t.arquivo}>{t.titulo}</option>)}
              </Select>
            </Field>
            {vivas.length > 0 && (
              <MessageBar intent="warning" layout="multiline">
                <MessageBarBody>{tx('Já há sessão aberta neste projeto. Duas sessões podem mexer nos mesmos arquivos.')}</MessageBarBody>
              </MessageBar>
            )}
            {ferramenta === 'claude' && (
              <>
                <Checkbox checked={separar} onChange={(_, d) => setWorktree(!!d.checked)} label={tx('Trabalhar em um worktree separado')} />
                <Field hint={tx('Gasta um pouco mais do seu plano. Desmarcado, custa o mesmo que no terminal do sistema.')}>
                  <Checkbox checked={fundo} onChange={(_, d) => setFundo(!!d.checked)} label={tx('Continuar em segundo plano se eu fechar o app')} />
                </Field>
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button
              appearance="primary" disabled={!repo || !ferramenta}
              onClick={() => { fechar(); void central.comecar(projeto, repo!.nome, ferramenta!, tarefa || null, separar, ferramenta === 'claude' && fundo); }}
            >
              {tx('Começar')}
            </Button>
            <Button style={{ whiteSpace: 'nowrap' }} disabled={!repo || !ferramenta} onClick={() => { fechar(); void central.retomar(projeto, repo!.nome, ferramenta!); }}>
              {tx('Retomar a última')}
            </Button>
            <Button appearance="subtle" onClick={fechar}>{tx('Cancelar')}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
