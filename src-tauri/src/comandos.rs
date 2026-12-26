//! Cada comando só repassa para o núcleo. Rodam fora da thread da interface.
use std::sync::Arc;

use buturegit_nucleo::alteracoes::Alteracoes;
use buturegit_nucleo::config::Config;
use buturegit_nucleo::conversas::Antiga;
use buturegit_nucleo::dados::documentos::Documento;
use buturegit_nucleo::github::GitHub;
use buturegit_nucleo::historico::{Detalhe, DiffArquivo, Historico};
use buturegit_nucleo::modelos::{Edicao, Excluido, Item, Panorama, Tipo};
use buturegit_nucleo::ramos::{Acao as AcaoRamos, Previa, Ramos};
use buturegit_nucleo::remoto::PlanoPush;
use buturegit_nucleo::servico::{Ligacao, Perdido, Revisoes, Servico, Tudo};
use buturegit_nucleo::{Erro, Resultado};
use serde::Serialize;
use buturegit_nucleo::envio::{Destino, Escolha, PlanoEnvio, Recebimento};
use buturegit_nucleo::lateral::Acao;
use buturegit_nucleo::servico::{Lateral, NotaRecente, Progresso, Uso};
use buturegit_nucleo::sessoes::{Ferramenta, Painel};
use buturegit_nucleo::terminal::{Evento, Info, Mensagem};
use tauri::ipc::Channel;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::som::{Pedido, Som};
use crate::Estado;

#[derive(Serialize)]
pub struct Falha {
    mensagem: String,
    /// Versão que está no disco, quando houve conflito.
    atual: Option<Box<Item>>,
}

impl From<Erro> for Falha {
    fn from(e: Erro) -> Self {
        let mensagem = e.to_string();
        let atual = match e {
            Erro::Conflito(item) => Some(item),
            _ => None,
        };
        Falha { mensagem, atual }
    }
}

type Resposta<T> = Result<T, Falha>;

async fn em_segundo_plano<T: Send + 'static>(
    estado: State<'_, Estado>,
    f: impl FnOnce(Arc<Servico>) -> Resultado<T> + Send + 'static,
) -> Resposta<T> {
    let servico = estado.servico.clone();
    tauri::async_runtime::spawn_blocking(move || f(servico))
        .await
        .map_err(|e| Falha { mensagem: format!("Falha interna: {e}"), atual: None })?
        .map_err(Falha::from)
}

#[tauri::command]
pub async fn panorama(app: AppHandle, estado: State<'_, Estado>) -> Resposta<Panorama> {
    let panorama = em_segundo_plano(estado, |s| s.panorama()).await?;
    // Um projeto recém-ativado tem uma pasta nova para vigiar.
    crate::ligar_vigia(&app);
    Ok(panorama)
}

#[tauri::command]
pub async fn config_ler(estado: State<'_, Estado>) -> Resposta<Config> {
    Ok(estado.servico.config())
}

#[tauri::command]
pub async fn definir_idioma(estado: State<'_, Estado>, lingua: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.definir_idioma(&lingua)).await
}

#[tauri::command]
pub async fn config_salvar(app: AppHandle, estado: State<'_, Estado>, config: Config) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.salvar_config(config)).await?;
    crate::ligar_vigia(&app);
    Ok(())
}

#[tauri::command]
pub async fn itens(estado: State<'_, Estado>, projeto: String, tipo: Tipo) -> Resposta<Vec<Item>> {
    em_segundo_plano(estado, move |s| s.itens(&projeto, tipo)).await
}

#[tauri::command]
pub async fn todas_tarefas(estado: State<'_, Estado>) -> Resposta<Tudo> {
    em_segundo_plano(estado, |s| Ok(s.todas_tarefas())).await
}

#[tauri::command]
pub async fn criar_item(estado: State<'_, Estado>, projeto: String, tipo: Tipo, edicao: Edicao) -> Resposta<Item> {
    em_segundo_plano(estado, move |s| s.criar(&projeto, tipo, &edicao)).await
}

#[tauri::command]
pub async fn salvar_item(
    estado: State<'_, Estado>,
    projeto: String,
    tipo: Tipo,
    arquivo: String,
    edicao: Edicao,
    versao: String,
) -> Resposta<Item> {
    em_segundo_plano(estado, move |s| s.salvar(&projeto, tipo, &arquivo, &edicao, &versao)).await
}

#[tauri::command]
pub async fn excluir_item(estado: State<'_, Estado>, projeto: String, tipo: Tipo, arquivo: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.excluir(&projeto, tipo, &arquivo)).await
}

#[tauri::command]
pub async fn lixeira(estado: State<'_, Estado>, projeto: String, tipo: Tipo) -> Resposta<Vec<Excluido>> {
    em_segundo_plano(estado, move |s| s.lixeira(&projeto, tipo)).await
}

#[tauri::command]
pub async fn recuperar_item(estado: State<'_, Estado>, projeto: String, tipo: Tipo, chave: String) -> Resposta<Item> {
    em_segundo_plano(estado, move |s| s.recuperar(&projeto, tipo, &chave)).await
}

#[tauri::command]
pub async fn anexar(estado: State<'_, Estado>, projeto: String, nome: String, base64: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| {
        let bytes = buturegit_nucleo::dados::anexos::decodificar(&base64)?;
        s.anexar(&projeto, &nome, &bytes)
    })
    .await
}

/// Reserva para quando o evento de colar da webview não traz a imagem.
#[tauri::command]
pub async fn colar_imagem(estado: State<'_, Estado>, projeto: String) -> Resposta<String> {
    let png = estado.area.imagem_png()?;
    em_segundo_plano(estado, move |s| s.anexar(&projeto, "colada.png", &png)).await
}

#[tauri::command]
pub async fn ler_anexo(estado: State<'_, Estado>, projeto: String, link: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.ler_anexo(&projeto, &link)).await
}

#[tauri::command]
pub async fn copiar_para_ia(
    estado: State<'_, Estado>,
    projeto: String,
    tipo: Option<Tipo>,
    arquivo: Option<String>,
) -> Resposta<()> {
    let item = tipo.zip(arquivo.as_deref());
    let texto = estado.servico.pedido_para_ia(&projeto, item)?;
    Ok(estado.area.copiar(texto)?)
}

#[tauri::command]
pub async fn abrir(estado: State<'_, Estado>, projeto: String, destino: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.abrir(&projeto, &destino)).await
}

#[tauri::command]
pub async fn abrir_item(estado: State<'_, Estado>, projeto: String, tipo: Tipo, arquivo: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.abrir_item(&projeto, tipo, &arquivo)).await
}

#[tauri::command]
pub async fn abrir_arquivo(estado: State<'_, Estado>, projeto: String, caminho: String, onde: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.abrir_arquivo(&projeto, &caminho, &onde)).await
}

#[tauri::command]
pub async fn historico_arquivo(estado: State<'_, Estado>, projeto: String, caminho: String) -> Resposta<Vec<buturegit_nucleo::historico::Passagem>> {
    em_segundo_plano(estado, move |s| s.historico_arquivo(&projeto, &caminho)).await
}

#[tauri::command]
pub async fn abrir_url(estado: State<'_, Estado>, url: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.abrir_url(&url)).await
}

#[tauri::command]
pub async fn abrir_pasta_dados(estado: State<'_, Estado>) -> Resposta<()> {
    em_segundo_plano(estado, |s| s.abrir_pasta_dados()).await
}

#[tauri::command]
pub async fn marcar(estado: State<'_, Estado>, projeto: String, marca: String, valor: bool) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.marcar(&projeto, &marca, valor)).await
}

#[tauri::command]
pub async fn religar(estado: State<'_, Estado>, orfao: String, projeto: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.religar(&orfao, &projeto)).await
}

#[tauri::command]
pub async fn buscar(estado: State<'_, Estado>, consulta: String) -> Resposta<Vec<Item>> {
    em_segundo_plano(estado, move |s| Ok(s.buscar_itens(&consulta))).await
}

#[tauri::command]
pub async fn exportar(estado: State<'_, Estado>) -> Resposta<String> {
    em_segundo_plano(estado, |s| s.exportar(None)).await
}

#[tauri::command]
pub async fn fetch(estado: State<'_, Estado>, projeto: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.fetch(&projeto)).await
}

#[tauri::command]
pub async fn fetch_todos(estado: State<'_, Estado>) -> Resposta<Vec<String>> {
    em_segundo_plano(estado, |s| Ok(s.fetch_todos())).await
}

#[tauri::command]
pub async fn pull(estado: State<'_, Estado>, projeto: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.pull(&projeto)).await
}

#[tauri::command]
pub async fn planejar_push(estado: State<'_, Estado>, projeto: String) -> Resposta<PlanoPush> {
    em_segundo_plano(estado, move |s| s.planejar_push(&projeto)).await
}

#[tauri::command]
pub async fn push(estado: State<'_, Estado>, projeto: String, plano: PlanoPush) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.push(&projeto, &plano)).await
}

#[tauri::command]
pub async fn ramos(estado: State<'_, Estado>, projeto: String) -> Resposta<Ramos> {
    em_segundo_plano(estado, move |s| s.ramos(&projeto)).await
}

#[tauri::command]
pub async fn previa_merge(estado: State<'_, Estado>, projeto: String, branch: String) -> Resposta<Previa> {
    em_segundo_plano(estado, move |s| s.previa_merge(&projeto, &branch)).await
}

#[tauri::command]
pub async fn previa_rebase(estado: State<'_, Estado>, projeto: String, base: Option<String>) -> Resposta<Previa> {
    em_segundo_plano(estado, move |s| s.previa_rebase(&projeto, base.as_deref())).await
}

#[tauri::command]
pub async fn operar_ramos(estado: State<'_, Estado>, projeto: String, acao: AcaoRamos) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.operar_ramos(&projeto, &acao)).await
}

#[tauri::command]
pub async fn pedido_conflitos(estado: State<'_, Estado>, projeto: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.pedido_conflitos(&projeto)).await
}

#[tauri::command]
pub async fn github(estado: State<'_, Estado>, projeto: String) -> Resposta<GitHub> {
    em_segundo_plano(estado, move |s| s.github(&projeto)).await
}

#[tauri::command]
pub async fn historico(estado: State<'_, Estado>, projeto: String, branch: Option<String>, limite: u32) -> Resposta<Historico> {
    em_segundo_plano(estado, move |s| s.historico(&projeto, branch.as_deref(), limite)).await
}

#[tauri::command]
pub async fn commit(estado: State<'_, Estado>, projeto: String, hash: String) -> Resposta<Detalhe> {
    em_segundo_plano(estado, move |s| s.commit(&projeto, &hash)).await
}

#[tauri::command]
pub async fn diff(
    estado: State<'_, Estado>,
    projeto: String,
    hash: String,
    caminho: String,
    antigo: Option<String>,
    completo: bool,
) -> Resposta<DiffArquivo> {
    em_segundo_plano(estado, move |s| s.diff(&projeto, &hash, &caminho, antigo.as_deref(), completo)).await
}

#[tauri::command]
pub async fn ligar_commits(
    estado: State<'_, Estado>,
    projeto: String,
    arquivo: String,
    versao: String,
    hashes: Vec<String>,
    concluir: bool,
) -> Resposta<Ligacao> {
    em_segundo_plano(estado, move |s| s.ligar_commits(&projeto, &arquivo, &versao, &hashes, concluir)).await
}

#[tauri::command]
pub async fn desligar_commit(
    estado: State<'_, Estado>,
    projeto: String,
    arquivo: String,
    versao: String,
    hash: String,
) -> Resposta<Ligacao> {
    em_segundo_plano(estado, move |s| s.desligar_commit(&projeto, &arquivo, &versao, &hash)).await
}

#[tauri::command]
pub async fn desfazer(estado: State<'_, Estado>, numero: u64) -> Resposta<Item> {
    em_segundo_plano(estado, move |s| s.desfazer(numero)).await
}

#[tauri::command]
pub async fn revisoes(estado: State<'_, Estado>, projeto: String) -> Resposta<Revisoes> {
    em_segundo_plano(estado, move |s| s.revisoes(&projeto)).await
}

#[tauri::command]
pub async fn revisar(
    estado: State<'_, Estado>,
    projeto: String,
    hashes: Vec<String>,
    revisado: bool,
    comentario: Option<String>,
) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.revisar(&projeto, &hashes, revisado, comentario.as_deref())).await
}

#[tauri::command]
pub async fn vinculos_perdidos(estado: State<'_, Estado>, projeto: String) -> Resposta<Vec<Perdido>> {
    em_segundo_plano(estado, move |s| s.vinculos_perdidos(&projeto)).await
}

#[tauri::command]
pub async fn religar_commit(
    estado: State<'_, Estado>,
    projeto: String,
    arquivo: String,
    versao: String,
    antigo: String,
    novo: String,
) -> Resposta<Ligacao> {
    em_segundo_plano(estado, move |s| s.religar_commit(&projeto, &arquivo, &versao, &antigo, &novo)).await
}

#[tauri::command]
pub async fn ativar_notas(estado: State<'_, Estado>, projeto: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.ativar_notas(&projeto)).await
}

#[tauri::command]
pub async fn desativar_notas(estado: State<'_, Estado>, projeto: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.desativar_notas(&projeto)).await
}

#[tauri::command]
pub async fn descartar_copia(estado: State<'_, Estado>, projeto: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.descartar_copia(&projeto)).await
}

#[tauri::command]
pub async fn destino_das_notas(estado: State<'_, Estado>, projeto: String) -> Resposta<Destino> {
    em_segundo_plano(estado, move |s| s.destino_das_notas(&projeto)).await
}

#[tauri::command]
pub async fn liberar_envio(estado: State<'_, Estado>, projeto: String, liberar: bool) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.liberar_envio(&projeto, liberar)).await
}

#[tauri::command]
pub async fn planejar_envio(estado: State<'_, Estado>, projeto: String) -> Resposta<PlanoEnvio> {
    em_segundo_plano(estado, move |s| s.planejar_envio(&projeto)).await
}

#[tauri::command]
pub async fn enviar_notas(estado: State<'_, Estado>, projeto: String, plano: PlanoEnvio) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.enviar_notas(&projeto, &plano)).await
}

#[tauri::command]
pub async fn receber_notas(
    estado: State<'_, Estado>,
    projeto: String,
    escolhas: std::collections::HashMap<String, Escolha>,
) -> Resposta<Recebimento> {
    em_segundo_plano(estado, move |s| s.receber_notas(&projeto, &escolhas)).await
}

// ---- central de IA ----

/// Leva o que o terminal produz até a interface.
fn repassar(servico: Arc<Servico>, projeto: Option<String>, canal: Channel<Mensagem>) -> impl Fn(Evento) + Send + 'static {
    move |evento| {
        let mensagem = match evento {
            Evento::Dados(bytes) => Mensagem::dados(&bytes),
            Evento::Saiu { codigo, fim } => {
                let continuar = projeto.as_deref().filter(|_| codigo == 0).and_then(|p| servico.registrar_criada(p, &fim));
                Mensagem::Saiu { codigo, continuar }
            }
        };
        // Se a janela já fechou, não há a quem avisar.
        let _ = canal.send(mensagem);
    }
}

#[tauri::command]
pub async fn painel_sessoes(estado: State<'_, Estado>) -> Resposta<Painel> {
    em_segundo_plano(estado, |s| Ok(s.painel_sessoes())).await
}

#[tauri::command]
pub async fn abrir_sessao(
    estado: State<'_, Estado>,
    chave: String,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        let receber = repassar(s.clone(), None, canal);
        s.abrir_sessao(&chave, colunas, linhas, receber)
    })
    .await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn nova_sessao(
    estado: State<'_, Estado>,
    projeto: String,
    ferramenta: Ferramenta,
    tarefa: Option<String>,
    worktree: bool,
    fundo: bool,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        // Em segundo plano o Claude só cria a sessão; o app se conecta em seguida.
        let continuar = (fundo && ferramenta == Ferramenta::Claude).then(|| projeto.clone());
        let receber = repassar(s.clone(), continuar, canal);
        s.nova_sessao(&projeto, ferramenta, tarefa.as_deref(), worktree, fundo, colunas, linhas, receber)
    })
    .await
}

#[tauri::command]
pub async fn retomar_sessao(
    estado: State<'_, Estado>,
    projeto: String,
    ferramenta: Ferramenta,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        let receber = repassar(s.clone(), None, canal);
        s.retomar_sessao(&projeto, ferramenta, colunas, linhas, receber)
    })
    .await
}

#[tauri::command]
pub async fn abrir_shell(
    estado: State<'_, Estado>,
    projeto: String,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        let receber = repassar(s.clone(), None, canal);
        s.abrir_shell(&projeto, colunas, linhas, receber)
    })
    .await
}

#[tauri::command]
pub async fn terminais_ocupados(estado: State<'_, Estado>) -> Resposta<Vec<u32>> {
    em_segundo_plano(estado, |s| Ok(s.terminais_ocupados())).await
}

#[tauri::command]
pub async fn lateral(estado: State<'_, Estado>) -> Resposta<Lateral> {
    em_segundo_plano(estado, |s| Ok(s.lateral())).await
}

#[tauri::command]
pub async fn mudar_lateral(estado: State<'_, Estado>, acao: Acao) -> Resposta<Lateral> {
    em_segundo_plano(estado, move |s| s.mudar_lateral(acao)).await
}

#[tauri::command]
pub async fn uso(estado: State<'_, Estado>) -> Resposta<Uso> {
    em_segundo_plano(estado, |s| s.uso()).await
}

#[tauri::command]
pub async fn apagar_uso(estado: State<'_, Estado>) -> Resposta<()> {
    em_segundo_plano(estado, |s| s.apagar_uso()).await
}

#[tauri::command]
pub async fn notas_recentes(estado: State<'_, Estado>) -> Resposta<Vec<NotaRecente>> {
    em_segundo_plano(estado, |s| Ok(s.notas_recentes())).await
}

#[tauri::command]
pub async fn retomar_conversa(
    estado: State<'_, Estado>,
    sessao: String,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        let receber = repassar(s.clone(), None, canal);
        s.retomar_conversa(&sessao, colunas, linhas, receber)
    })
    .await
}

// ---- alterações e conversas antigas ----

#[tauri::command]
pub async fn alteracoes(estado: State<'_, Estado>, projeto: String) -> Resposta<Alteracoes> {
    em_segundo_plano(estado, move |s| s.alteracoes(&projeto)).await
}

#[tauri::command]
pub async fn diff_alteracao(estado: State<'_, Estado>, projeto: String, caminho: String, completo: bool) -> Resposta<DiffArquivo> {
    em_segundo_plano(estado, move |s| s.diff_alteracao(&projeto, &caminho, completo)).await
}

#[tauri::command]
pub async fn commitar(estado: State<'_, Estado>, projeto: String, caminhos: Vec<String>, mensagem: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.commitar(&projeto, &caminhos, &mensagem)).await
}

#[tauri::command]
pub async fn conversas(estado: State<'_, Estado>, projeto: String) -> Resposta<Vec<Antiga>> {
    em_segundo_plano(estado, move |s| s.conversas(&projeto)).await
}

#[tauri::command]
pub async fn retomar_antiga(
    estado: State<'_, Estado>,
    projeto: String,
    ferramenta: Ferramenta,
    id: String,
    colunas: u16,
    linhas: u16,
    canal: Channel<Mensagem>,
) -> Resposta<Info> {
    em_segundo_plano(estado, move |s| {
        let receber = repassar(s.clone(), None, canal);
        s.retomar_antiga(&projeto, ferramenta, &id, colunas, linhas, receber)
    })
    .await
}

// Estes três não bloqueiam e rodam em ordem, para as teclas não se embaralharem.
#[tauri::command]
pub fn escrever_terminal(estado: State<'_, Estado>, id: u32, dados: String) -> Resposta<()> {
    Ok(estado.servico.escrever_terminal(id, dados.as_bytes())?)
}

#[tauri::command]
pub fn redimensionar_terminal(estado: State<'_, Estado>, id: u32, colunas: u16, linhas: u16) -> Resposta<()> {
    Ok(estado.servico.redimensionar_terminal(id, colunas, linhas)?)
}

#[tauri::command]
pub fn fechar_terminal(estado: State<'_, Estado>, id: u32) {
    estado.servico.fechar_terminal(id);
}

#[tauri::command]
pub async fn pedido_para_ia(estado: State<'_, Estado>, projeto: String, arquivo: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.pedido_para_ia(&projeto, Some((Tipo::Tarefa, &arquivo)))).await
}

#[tauri::command]
pub async fn entregar_tarefa(estado: State<'_, Estado>, projeto: String, arquivo: String, sessao: String) -> Resposta<Item> {
    em_segundo_plano(estado, move |s| s.entregar_tarefa(&projeto, &arquivo, &sessao)).await
}

#[tauri::command]
pub fn ler_area(estado: State<'_, Estado>) -> Resposta<String> {
    Ok(estado.area.texto()?)
}

#[tauri::command]
pub fn escrever_area(estado: State<'_, Estado>, texto: String) -> Resposta<()> {
    Ok(estado.area.copiar(texto)?)
}

#[tauri::command]
pub fn avisar_sistema(app: AppHandle, titulo: String, texto: String) -> Resposta<()> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(titulo)
        .body(texto)
        .show()
        .map_err(|e| Falha { mensagem: format!("Não consegui mostrar o aviso: {e}"), atual: None })
}

// ---- documentos ----

#[tauri::command]
pub async fn documentos(estado: State<'_, Estado>, projeto: String) -> Resposta<Vec<Documento>> {
    em_segundo_plano(estado, move |s| s.documentos(&projeto)).await
}

/// A janela de escolher é aberta daqui: os caminhos nunca passam pela interface.
#[tauri::command]
pub async fn escolher_documentos(
    app: AppHandle,
    janela: WebviewWindow,
    estado: State<'_, Estado>,
    projeto: String,
    canal: Channel<Progresso>,
) -> Resposta<()> {
    em_segundo_plano(estado, move |s| {
        let escolhidos = app.dialog().file().set_parent(&janela).set_title("Adicionar aos documentos").blocking_pick_files();
        let caminhos = escolhidos.unwrap_or_default().into_iter().filter_map(|f| f.into_path().ok()).collect();
        s.adicionar_documentos(&projeto, caminhos, |p| drop(canal.send(p)))
    })
    .await
}

#[tauri::command]
pub async fn iniciar_documento(estado: State<'_, Estado>, projeto: String, nome: String, tamanho: u64) -> Resposta<u32> {
    em_segundo_plano(estado, move |s| s.iniciar_documento(&projeto, &nome, tamanho)).await
}

#[tauri::command]
pub async fn pedaco_documento(estado: State<'_, Estado>, id: u32, base64: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| {
        let bytes = buturegit_nucleo::dados::anexos::decodificar(&base64)?;
        s.pedaco_documento(id, &bytes)
    })
    .await
}

#[tauri::command]
pub async fn concluir_documento(estado: State<'_, Estado>, id: u32) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.concluir_documento(id)).await
}

#[tauri::command]
pub async fn cancelar_documento(estado: State<'_, Estado>, id: u32) -> Resposta<()> {
    em_segundo_plano(estado, move |s| {
        s.cancelar_documento(id);
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn renomear_documento(estado: State<'_, Estado>, projeto: String, nome: String, novo: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.renomear_documento(&projeto, &nome, &novo)).await
}

#[tauri::command]
pub async fn fixar_documento(estado: State<'_, Estado>, projeto: String, nome: String, fixar: bool) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.fixar_documento(&projeto, &nome, fixar)).await
}

#[tauri::command]
pub async fn excluir_documento(estado: State<'_, Estado>, projeto: String, nome: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.excluir_documento(&projeto, &nome)).await
}

#[tauri::command]
pub async fn miniatura_documento(estado: State<'_, Estado>, projeto: String, nome: String) -> Resposta<Option<String>> {
    em_segundo_plano(estado, move |s| s.miniatura_documento(&projeto, &nome)).await
}

#[tauri::command]
pub async fn ver_documento(estado: State<'_, Estado>, projeto: String, nome: String) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.ver_documento(&projeto, &nome)).await
}

#[tauri::command]
pub async fn abrir_documento(estado: State<'_, Estado>, projeto: String, nome: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.abrir_documento(&projeto, &nome)).await
}

#[tauri::command]
pub async fn mostrar_documentos(estado: State<'_, Estado>, projeto: String) -> Resposta<()> {
    em_segundo_plano(estado, move |s| s.mostrar_documentos(&projeto)).await
}

#[tauri::command]
pub async fn copiar_caminhos(estado: State<'_, Estado>, projeto: String, nomes: Vec<String>) -> Resposta<()> {
    let caminhos = estado.servico.caminhos_documentos(&projeto, &nomes)?;
    Ok(estado.area.copiar(caminhos.join("\n"))?)
}

#[tauri::command]
pub async fn pedido_documentos(estado: State<'_, Estado>, projeto: String, nomes: Vec<String>) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.pedido_documentos(&projeto, &nomes)).await
}

#[tauri::command]
pub async fn quadros_documento(estado: State<'_, Estado>, projeto: String, nome: String, quantos: u32) -> Resposta<String> {
    em_segundo_plano(estado, move |s| s.quadros_documento(&projeto, &nome, quantos)).await
}

#[tauri::command]
pub fn tocar_som(estado: State<'_, Som>, som: String, volume: u32) {
    estado.pedir(Pedido::Tocar { som, volume });
}

#[tauri::command]
pub fn falar_som(estado: State<'_, Som>, texto: String, volume: u32) {
    estado.pedir(Pedido::Falar { texto, volume });
}

/// Sem volume, a música para.
#[tauri::command]
pub fn dancar_som(estado: State<'_, Som>, volume: Option<u32>) {
    estado.pedir(Pedido::Dancar(volume));
}
