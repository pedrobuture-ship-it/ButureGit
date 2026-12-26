// Sem janela de console extra no Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "captura")]
mod captura;
mod comandos;
mod som;

use std::sync::{Arc, Mutex};

use buturegit_nucleo::area::Area;
use buturegit_nucleo::servico::Servico;
use buturegit_nucleo::vigia::{self, Vigia};
use tauri::{AppHandle, Emitter, Manager};

pub struct Estado {
    pub servico: Arc<Servico>,
    pub area: Area,
    pub vigia: Mutex<Option<(Vec<std::path::PathBuf>, Vigia)>>,
}

/// (Re)cria o vigia da pasta de dados, por exemplo quando ela muda nas configurações.
pub fn ligar_vigia(app: &AppHandle) {
    let estado = app.state::<Estado>();
    let destino = app.clone();
    let pastas = estado.servico.pastas_vigiadas();
    let mut atual = estado.vigia.lock().unwrap_or_else(|e| e.into_inner());
    if atual.as_ref().is_some_and(|(p, _)| *p == pastas) {
        return;
    }
    let novo = vigia::vigiar(&pastas, move || {
        let _ = destino.emit("dados-mudaram", ());
    });
    match novo {
        Ok(v) => *atual = Some((pastas, v)),
        Err(e) => eprintln!("{e}"),
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _dir| {
            if let Some(janela) = app.get_webview_window("main") {
                let _ = janela.unminimize();
                let _ = janela.set_focus();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        // Só o lado Rust usa: a interface não ganha permissão nenhuma.
        .plugin(tauri_plugin_dialog::init())
        .manage(Estado { servico: Arc::new(Servico::default()), area: Area::default(), vigia: Mutex::new(None) })
        .manage(som::Som::novo())
        .setup(|app| {
            ligar_vigia(app.handle());
            #[cfg(feature = "captura")]
            captura::iniciar(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            comandos::panorama,
            comandos::config_ler,
            comandos::config_salvar,
            comandos::definir_idioma,
            comandos::itens,
            comandos::todas_tarefas,
            comandos::criar_item,
            comandos::salvar_item,
            comandos::excluir_item,
            comandos::lixeira,
            comandos::recuperar_item,
            comandos::anexar,
            comandos::colar_imagem,
            comandos::ler_anexo,
            comandos::copiar_para_ia,
            comandos::abrir,
            comandos::abrir_item,
            comandos::abrir_arquivo,
            comandos::historico_arquivo,
            comandos::abrir_url,
            comandos::abrir_pasta_dados,
            comandos::marcar,
            comandos::religar,
            comandos::buscar,
            comandos::exportar,
            comandos::fetch,
            comandos::fetch_todos,
            comandos::pull,
            comandos::planejar_push,
            comandos::push,
            comandos::github,
            comandos::ramos,
            comandos::previa_merge,
            comandos::previa_rebase,
            comandos::operar_ramos,
            comandos::pedido_conflitos,
            comandos::alteracoes,
            comandos::diff_alteracao,
            comandos::commitar,
            comandos::conversas,
            comandos::retomar_antiga,
            comandos::historico,
            comandos::commit,
            comandos::diff,
            comandos::ligar_commits,
            comandos::desligar_commit,
            comandos::desfazer,
            comandos::revisoes,
            comandos::revisar,
            comandos::vinculos_perdidos,
            comandos::religar_commit,
            comandos::ativar_notas,
            comandos::desativar_notas,
            comandos::descartar_copia,
            comandos::destino_das_notas,
            comandos::liberar_envio,
            comandos::planejar_envio,
            comandos::enviar_notas,
            comandos::receber_notas,
            comandos::painel_sessoes,
            comandos::abrir_sessao,
            comandos::nova_sessao,
            comandos::abrir_shell,
            comandos::lateral,
            comandos::mudar_lateral,
            comandos::uso,
            comandos::apagar_uso,
            comandos::notas_recentes,
            comandos::retomar_conversa,
            comandos::terminais_ocupados,
            comandos::retomar_sessao,
            comandos::escrever_terminal,
            comandos::redimensionar_terminal,
            comandos::fechar_terminal,
            comandos::pedido_para_ia,
            comandos::entregar_tarefa,
            comandos::ler_area,
            comandos::escrever_area,
            comandos::avisar_sistema,
            comandos::documentos,
            comandos::escolher_documentos,
            comandos::iniciar_documento,
            comandos::pedaco_documento,
            comandos::concluir_documento,
            comandos::cancelar_documento,
            comandos::renomear_documento,
            comandos::fixar_documento,
            comandos::excluir_documento,
            comandos::miniatura_documento,
            comandos::ver_documento,
            comandos::abrir_documento,
            comandos::mostrar_documentos,
            comandos::copiar_caminhos,
            comandos::pedido_documentos,
            comandos::quadros_documento,
            comandos::tocar_som,
            comandos::falar_som,
            comandos::dancar_som,
        ])
        .run(tauri::generate_context!())
        .expect("não foi possível abrir o ButureGit");
}
