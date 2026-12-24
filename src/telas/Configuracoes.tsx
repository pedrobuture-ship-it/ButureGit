import { useRef, useState } from 'react';
import { Button, Field, Input, Radio, RadioGroup, Slider, SpinButton, Switch, Textarea } from '@fluentui/react-components';
import { api } from '../api';
import { useApp } from '../contexto';
import { experimentar, ouvirAmostra } from '../sons';
import type { Config } from '../tipos';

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
    }, 'Configurações salvas');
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
        <h1>Configurações</h1>
        <Button appearance="primary" onClick={() => void salvar({
          ...rascunho,
          favoritos: config.favoritos,
          ocultos: config.ocultos,
          pastas: pastas.split('\n').map((p) => p.trim()).filter(Boolean),
        })}>Salvar</Button>
      </div>

      <section className="painel formulario">
        <h2>Aparência</h2>
        <RadioGroup layout="horizontal" value={rascunho.tema} onChange={(_, d) => mudar({ tema: d.value as Config['tema'] })}>
          <Radio value="sistema" label="Do sistema" />
          <Radio value="claro" label="Claro" />
          <Radio value="escuro" label="Escuro" />
        </RadioGroup>
        <Field label="Mascote" hint="Calmo: só reage a tarefa feita, push, erro e sessões de IA. Desligado: fica parado, inclusive no Escritório da Visão geral.">
          <RadioGroup layout="horizontal" value={rascunho.mascote ?? 'animado'} onChange={(_, d) => mudar({ mascote: d.value as Config['mascote'] })}>
            <Radio value="animado" label="Animado" />
            <Radio value="calmo" label="Calmo" />
            <Radio value="desligado" label="Desligado" />
          </RadioGroup>
        </Field>
        <Field label="Contagem de uso" hint="Para o mascote dizer quais repositórios você mais usa. Fica só neste computador e guarda 90 dias.">
          <div><Button onClick={() => void tentar(() => api.apagarUso(), 'Contagem apagada')}>Apagar contagem</Button></div>
        </Field>
      </section>

      <section className="painel formulario">
        <h2>Sons</h2>
        <Switch label="Sons do app" checked={comSom} onChange={(_, d) => mudar({ sons: d.checked })} />
        <Field label={`Volume: ${volume}%`}>
          <Slider className="volume" aria-label="Volume dos sons" min={0} max={100} value={volume} disabled={!comSom} onChange={(_, d) => mudarVolume(d.value)} />
        </Field>
        <Field hint="A voz, os passos e a música quando ele dança. Com o mascote desligado, ele fica mudo.">
          <Switch label="Sons do Buture" checked={rascunho.sonsMascote ?? true} disabled={!comSom || rascunho.mascote === 'desligado'} onChange={(_, d) => mudar({ sonsMascote: d.checked })} />
        </Field>
        <div><Button disabled={!comSom || !volume} onClick={() => ouvirAmostra(volume, comButu)}>Ouvir</Button></div>
      </section>

      <section className="painel formulario">
        <h2>Repositórios</h2>
        <Field label="Pastas pesquisadas" hint="Um caminho completo por linha.">
          <Textarea rows={3} value={pastas} onChange={(_, d) => { setPastas(d.value); marcarSujo(true); }} />
        </Field>
        <Switch label="Procurar também em pastas ocultas" checked={rascunho.incluirOcultas} onChange={(_, d) => mudar({ incluirOcultas: d.checked })} />
        <div className="campos">
          <Field label="Níveis de subpastas">
            <SpinButton min={1} max={12} value={rascunho.profundidade} onChange={(_, d) => d.value && mudar({ profundidade: d.value })} />
          </Field>
          <Field label="Parado depois de (dias)">
            <SpinButton min={1} max={3650} value={rascunho.diasParado} onChange={(_, d) => d.value && mudar({ diasParado: d.value })} />
          </Field>
        </div>
        {config.ocultos.length > 0 && (
          <Field label="Repositórios ocultos">
            <div>
              {config.ocultos.map((c) => (
                <div key={c} className="linha-flex">
                  <span className="corta">{c}</span>
                  <Button size="small" appearance="subtle" onClick={() => void salvar({ ...config, ocultos: config.ocultos.filter((o) => o !== c) })}>Mostrar</Button>
                </div>
              ))}
            </div>
          </Field>
        )}
      </section>

      <section className="painel formulario">
        <h2>Programas</h2>
        <span className="fraco">{'{caminho}'} é trocado pela pasta ou arquivo.</span>
        {programa('editor', 'Editor')}
        {programa('terminal', 'Terminal do sistema')}
        {programa('arquivos', 'Gerenciador de arquivos')}
        {programa('lazygit', 'lazygit')}
      </section>

      <section className="painel formulario">
        <h2>Seus dados</h2>
        <Switch checked={rascunho.avisarSessoes} label="Avisar quando uma sessão de IA esperar por mim" onChange={(_, d) => mudar({ avisarSessoes: d.checked })} />
        {programa('shell', 'Shell do terminal no app (vazio usa o do sistema)')}
        {programa('claude', 'Claude Code (comando)')}
        {programa('agy', 'Antigravity CLI (comando)')}
        <Field label="Nome para os commits das notas" hint="Só é usado quando o repositório não tem nome e e-mail do git.">
          <Input value={rascunho.gitNome} onChange={(_, d) => mudar({ gitNome: d.value })} />
        </Field>
        <Field label="E-mail para os commits das notas">
          <Input type="email" value={rascunho.gitEmail} onChange={(_, d) => mudar({ gitEmail: d.value })} />
        </Field>
        <Field label="Pasta de dados" hint="Mudar a pasta não move o que já existe.">
          <Input value={rascunho.pastaDados} onChange={(_, d) => mudar({ pastaDados: d.value })} />
        </Field>
        <span className="fraco">Tarefas, notas e documentos existem só neste computador. Faça um backup de vez em quando: ele inclui os documentos e pode ficar grande.</span>
        <div className="linha-flex">
          <Button onClick={() => void tentar(() => api.abrirPastaDados())}>Abrir pasta</Button>
          <Button onClick={() => void tentar(async () => {
            const onde = await api.exportar();
            // Mostrado na própria tela, para dar tempo de ler o caminho.
            setBackup(onde);
          })}>Exportar .zip</Button>
        </div>
        {backup && <span style={{ userSelect: 'text' }}>Backup salvo em {backup}</span>}
      </section>
    </div>
  );
}
