import { useRef, useState } from 'react';
import { Button, Field, Input, Radio, RadioGroup, Slider, SpinButton, Switch, Textarea } from '@fluentui/react-components';
import { api } from '../api';
import { useApp } from '../contexto';
import { experimentar, ouvirAmostra } from '../sons';
import type { Config } from '../tipos';
import { escolhaDeIdioma, mudarIdioma, tx , type Idioma } from '../i18n';

export function Configuracoes() {
  const { config, tentar, recarregarConfig, atualizar, marcarSujo } = useApp();
  const [rascunho, setRascunho] = useState<Config>(config);
  const [pastas, setPastas] = useState(config.pastas.join('\n'));
  const [backup, setBackup] = useState('');

  const mudar = (parte: Partial<Config>) => { setRascunho((r) => ({ ...r, ...parte })); marcarSujo(true); };

  async function salvar(nova: Config) {
    const ok = await tentar(async () => {
      await api.salvarConfig(nova);
      await recarregarConfig();
      await atualizar();
    }, tx('Configurações salvas'));
    if (ok) marcarSujo(false);
  }

  const comSom = rascunho.sons ?? true;
  const volume = rascunho.volume ?? 50;
  const comButu = (rascunho.sonsMascote ?? true) && rascunho.mascote !== 'desligado';
  // Uma nota quando o controle para, já no volume novo.
  const provar = useRef(0);
  const mudarVolume = (v: number) => {
    mudar({ volume: v });
    window.clearTimeout(provar.current);
    provar.current = window.setTimeout(() => experimentar(v), 180);
  };

  const programa = (chave: keyof Config['programas'], nome: string) => (
    <Field label={nome}>
      <Input value={rascunho.programas[chave]} onChange={(_, d) => mudar({ programas: { ...rascunho.programas, [chave]: d.value } })} />
    </Field>
  );

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>{tx('Configurações')}</h1>
        <Button appearance="primary" onClick={() => void salvar({
          ...rascunho,
          favoritos: config.favoritos,
          ocultos: config.ocultos,
          pastas: pastas.split('\n').map((p) => p.trim()).filter(Boolean),
        })}>{tx('Salvar')}</Button>
      </div>

      <section className="painel formulario">
        <h2>{tx('Aparência')}</h2>
        <RadioGroup layout="horizontal" value={rascunho.tema} onChange={(_, d) => mudar({ tema: d.value as Config['tema'] })}>
          <Radio value="sistema" label={tx('Do sistema')} />
          <Radio value="claro" label={tx('Claro')} />
          <Radio value="escuro" label={tx('Escuro')} />
        </RadioGroup>
        <Field label={tx('Idioma')} hint={tx('Muda na hora. Suas tarefas e notas não são traduzidas.')}>
          <RadioGroup layout="horizontal" value={escolhaDeIdioma()} onChange={(_, d) => mudarIdioma(d.value as Idioma)}>
            <Radio value="sistema" label={tx('Do sistema')} />
            <Radio value="pt" label="Português" />
            <Radio value="en" label="English" />
          </RadioGroup>
        </Field>
        <Field label={tx('Mascote')} hint={tx('Calmo: só reage a tarefa feita, push, erro e sessões de IA. Desligado: fica parado, inclusive no Escritório da Visão geral.')}>
          <RadioGroup layout="horizontal" value={rascunho.mascote ?? 'animado'} onChange={(_, d) => mudar({ mascote: d.value as Config['mascote'] })}>
            <Radio value="animado" label={tx('Animado')} />
            <Radio value="calmo" label={tx('Calmo')} />
            <Radio value="desligado" label={tx('Desligado')} />
          </RadioGroup>
        </Field>
        <Field label={tx('Contagem de uso')} hint={tx('Para o mascote dizer quais repositórios você mais usa. Fica só neste computador e guarda 90 dias.')}>
          <div><Button onClick={() => void tentar(() => api.apagarUso(), tx('Contagem apagada'))}>{tx('Apagar contagem')}</Button></div>
        </Field>
      </section>

      <section className="painel formulario">
        <h2>{tx('Sons')}</h2>
        <Switch label={tx('Sons do app')} checked={comSom} onChange={(_, d) => mudar({ sons: d.checked })} />
        <Field label={`Volume: ${volume}%`}>
          <Slider className="volume" aria-label={tx('Volume dos sons')} min={0} max={100} value={volume} disabled={!comSom} onChange={(_, d) => mudarVolume(d.value)} />
        </Field>
        <Field hint={tx('A voz, os passos e a música quando ele dança. Com o mascote desligado, ele fica mudo.')}>
          <Switch label={tx('Sons do Buture')} checked={rascunho.sonsMascote ?? true} disabled={!comSom || rascunho.mascote === 'desligado'} onChange={(_, d) => mudar({ sonsMascote: d.checked })} />
        </Field>
        <div><Button disabled={!comSom || !volume} onClick={() => ouvirAmostra(volume, comButu)}>{tx('Ouvir')}</Button></div>
      </section>

      <section className="painel formulario">
        <h2>{tx('Repositórios')}</h2>
        <Field label={tx('Pastas pesquisadas')} hint={tx('Um caminho completo por linha.')}>
          <Textarea rows={3} value={pastas} onChange={(_, d) => { setPastas(d.value); marcarSujo(true); }} />
        </Field>
        <Switch label={tx('Procurar também em pastas ocultas')} checked={rascunho.incluirOcultas} onChange={(_, d) => mudar({ incluirOcultas: d.checked })} />
        <div className="campos">
          <Field label={tx('Níveis de subpastas')}>
            <SpinButton min={1} max={12} value={rascunho.profundidade} onChange={(_, d) => d.value && mudar({ profundidade: d.value })} />
          </Field>
          <Field label={tx('Parado depois de (dias)')}>
            <SpinButton min={1} max={3650} value={rascunho.diasParado} onChange={(_, d) => d.value && mudar({ diasParado: d.value })} />
          </Field>
        </div>
        {config.ocultos.length > 0 && (
          <Field label={tx('Repositórios ocultos')}>
            <div>
              {config.ocultos.map((c) => (
                <div key={c} className="linha-flex">
                  <span className="corta">{c}</span>
                  <Button size="small" appearance="subtle" onClick={() => void salvar({ ...config, ocultos: config.ocultos.filter((o) => o !== c) })}>{tx('Mostrar')}</Button>
                </div>
              ))}
            </div>
          </Field>
        )}
      </section>

      <section className="painel formulario">
        <h2>{tx('Programas')}</h2>
        <span className="fraco">{tx('{0} é trocado pela pasta ou arquivo.', '{caminho}')}</span>
        {programa('editor', tx('Editor'))}
        {programa('terminal', tx('Terminal do sistema'))}
        {programa('arquivos', tx('Gerenciador de arquivos'))}
        {programa('lazygit', 'lazygit')}
      </section>

      <section className="painel formulario">
        <h2>{tx('Seus dados')}</h2>
        <Switch checked={rascunho.avisarSessoes} label={tx('Avisar quando uma sessão de IA esperar por mim')} onChange={(_, d) => mudar({ avisarSessoes: d.checked })} />
        <Field hint={tx('O app pergunta ao GitHub ao abrir e a cada 6 horas. Nada seu é enviado.')}>
          <Switch checked={rascunho.avisarAtualizacao ?? true} label={tx('Avisar quando sair uma versão nova')} onChange={(_, d) => mudar({ avisarAtualizacao: d.checked })} />
        </Field>
        {programa('shell', tx('Shell do terminal no app (vazio usa o do sistema)'))}
        {programa('claude', tx('Claude Code (comando)'))}
        {programa('agy', tx('Antigravity CLI (comando)'))}
        <Field label={tx('Nome para os commits das notas')} hint={tx('Só é usado quando o repositório não tem nome e e-mail do git.')}>
          <Input value={rascunho.gitNome} onChange={(_, d) => mudar({ gitNome: d.value })} />
        </Field>
        <Field label={tx('E-mail para os commits das notas')}>
          <Input type="email" value={rascunho.gitEmail} onChange={(_, d) => mudar({ gitEmail: d.value })} />
        </Field>
        <Field label={tx('Pasta de dados')} hint={tx('Mudar a pasta não move o que já existe.')}>
          <Input value={rascunho.pastaDados} onChange={(_, d) => mudar({ pastaDados: d.value })} />
        </Field>
        <span className="fraco">{tx('Tarefas, notas e documentos existem só neste computador. Faça um backup de vez em quando: ele inclui os documentos e pode ficar grande.')}</span>
        <div className="linha-flex">
          <Button onClick={() => void tentar(() => api.abrirPastaDados())}>{tx('Abrir pasta')}</Button>
          <Button onClick={() => void tentar(async () => {
            const onde = await api.exportar();
            // Mostrado na própria tela, para dar tempo de ler o caminho.
            setBackup(onde);
          })}>{tx('Exportar .zip')}</Button>
        </div>
        {backup && <span style={{ userSelect: 'text' }}>{tx('Backup salvo em {0}', backup)}</span>}
      </section>
    </div>
  );
}
