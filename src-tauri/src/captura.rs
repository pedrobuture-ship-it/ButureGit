//! Só existe com `--features captura`. Lê um roteiro em JavaScript, executa na
//! janela e salva uma imagem dela. Não vai no app instalado.
use std::time::Duration;

use tauri::{AppHandle, Manager};
use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};

fn fotografar(app: &AppHandle, destino: String) {
    let Some(janela) = app.get_webview_window("main") else { return };
    let _ = janela.with_webview(move |w| {
        w.inner().snapshot(
            SnapshotRegion::Visible,
            SnapshotOptions::NONE,
            None::<&webkit2gtk::gio::Cancellable>,
            move |resultado| match resultado {
                Ok(superficie) => match std::fs::File::create(&destino) {
                    Ok(mut arquivo) => {
                        if let Err(e) = superficie.write_to_png(&mut arquivo) {
                            eprintln!("captura: {e}");
                        }
                    }
                    Err(e) => eprintln!("captura: {e}"),
                },
                Err(e) => eprintln!("captura: {e}"),
            },
        );
    });
}

/// `BUTUREGIT_ROTEIRO` é um arquivo em que cada linha é `espera_ms|js` ou
/// `espera_ms|>arquivo.png`.
pub fn iniciar(app: AppHandle) {
    let Ok(roteiro) = std::env::var("BUTUREGIT_ROTEIRO") else { return };
    std::thread::spawn(move || {
        let texto = std::fs::read_to_string(roteiro).unwrap_or_default();
        for linha in texto.lines() {
            let Some((espera, acao)) = linha.split_once('|') else { continue };
            std::thread::sleep(Duration::from_millis(espera.parse().unwrap_or(500)));
            let app2 = app.clone();
            let acao = acao.to_string();
            let _ = app.run_on_main_thread(move || match acao.strip_prefix('>') {
                Some(destino) => fotografar(&app2, destino.to_string()),
                None => {
                    if let Some(j) = app2.get_webview_window("main") {
                        let _ = j.eval(&acao);
                    }
                }
            });
        }
        std::thread::sleep(Duration::from_millis(1500));
        app.exit(0);
    });
}
