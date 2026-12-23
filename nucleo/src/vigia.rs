//! Avisa quando tarefas, notas ou anexos mudam por fora do app.
use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use notify::{EventKind, RecursiveMode, Watcher};

use crate::erro::msg;
use crate::Resultado;

pub struct Vigia {
    _observador: notify::RecommendedWatcher,
}

fn interessa(caminho: &Path) -> bool {
    let nome = caminho.file_name().and_then(|n| n.to_str()).unwrap_or("");
    // projeto.md é escrito pelo próprio app a cada varredura.
    !nome.starts_with(".tmp-") && nome != "projeto.md" && nome != "LEIA-ME-IA.md"
}

pub fn vigiar(dados: &Path, avisar: impl Fn() + Send + 'static) -> Resultado<Vigia> {
    std::fs::create_dir_all(dados)?;
    let (envio, recepcao) = mpsc::channel();
    let mut observador = notify::recommended_watcher(move |evento: notify::Result<notify::Event>| {
        let Ok(evento) = evento else { return };
        if !matches!(evento.kind, EventKind::Access(_)) && evento.paths.iter().any(|p| interessa(p)) {
            let _ = envio.send(());
        }
    })
    .map_err(|e| msg(format!("Não consegui vigiar a pasta de dados: {e}")))?;
    observador
        .watch(dados, RecursiveMode::Recursive)
        .map_err(|e| msg(format!("Não consegui vigiar a pasta de dados: {e}")))?;
    std::thread::spawn(move || {
        while recepcao.recv().is_ok() {
            // Junta a rajada de eventos de uma gravação em um aviso só.
            while recepcao.recv_timeout(Duration::from_millis(250)).is_ok() {}
            avisar();
        }
    });
    Ok(Vigia { _observador: observador })
}
