import { useEffect, useState } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, MessageBarTitle } from '@fluentui/react-components';
import { getVersion } from '@tauri-apps/api/app';
import { api } from '../api';
import { useApp } from '../contexto';
import { tx } from '../i18n';

/** O único endereço consultado. A resposta só serve para comparar o número: o link de download é fixo. */
const CONSULTA = 'https://api.github.com/repos/pedrobuture-ship-it/ButureGit/releases/latest';
const PAGINA = 'https://github.com/pedrobuture-ship-it/ButureGit/releases/latest';
const SEIS_HORAS = 6 * 60 * 60 * 1000;

const numeros = (v: unknown) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v))?.slice(1).map(Number);

export function maisNova(publicada: number[], atual: number[]) {
  const i = publicada.findIndex((n, i) => n !== atual[i]);
  return i >= 0 && publicada[i] > atual[i];
}

async function procurar() {
  const atual = numeros(await getVersion());
  if (!atual) return null;
  const resposta = await fetch(CONSULTA, { headers: { Accept: 'application/vnd.github+json' } });
  if (!resposta.ok) return null;
  const nova = numeros((await resposta.json()).tag_name);
  return nova && maisNova(nova, atual) ? { atual: atual.join('.'), nova: nova.join('.') } : null;
}

export function AvisoAtualizacao() {
  const { config, tentar } = useApp();
  const ligado = config.avisarAtualizacao !== false;
  const [versoes, setVersoes] = useState<{ atual: string; nova: string } | null>(null);
  const [adiada, setAdiada] = useState('');

  useEffect(() => {
    if (!ligado) return;
    let vale = true;
    // Sem internet, ou sem lançamento, fica quieto e tenta de novo mais tarde.
    const conferir = () => procurar().then((v) => { if (vale && v) setVersoes(v); }).catch(() => {});
    void conferir();
    const relogio = setInterval(conferir, SEIS_HORAS);
    return () => { vale = false; clearInterval(relogio); };
  }, [ligado]);

  if (!ligado || !versoes || versoes.nova === adiada) return null;
  return (
    <MessageBar className="atualizacao" intent="info" layout="multiline">
      <MessageBarBody>
        <MessageBarTitle>{tx('ButureGit {0} está disponível', versoes.nova)}</MessageBarTitle>
        {tx('Você usa a {0}. Baixe o instalador e instale por cima: suas tarefas e notas continuam.', versoes.atual)}
      </MessageBarBody>
      <MessageBarActions>
        <Button appearance="primary" onClick={() => void tentar(() => api.abrirUrl(PAGINA))}>{tx('Baixar atualização')}</Button>
        <Button onClick={() => setAdiada(versoes.nova)}>{tx('Depois')}</Button>
      </MessageBarActions>
    </MessageBar>
  );
}
