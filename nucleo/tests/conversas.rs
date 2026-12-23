use std::path::{Path, PathBuf};

use buturegit_nucleo::conversas::{listar, pasta_do_claude, Origens};
use buturegit_nucleo::sessoes::Ferramenta;
use serde_json::{json, Value};

fn gravar(caminho: PathBuf, linhas: &[Value]) {
    std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
    std::fs::write(caminho, linhas.iter().map(|l| format!("{l}\n")).collect::<String>()).unwrap();
}

fn claude(raiz: &Path, pasta: &Path, id: &str, linhas: &[Value]) {
    let pasta = pasta.to_string_lossy();
    let mut todas = vec![json!({"type": "user", "cwd": pasta, "isMeta": true, "message": {"content": "de sistema"}})];
    todas.extend_from_slice(linhas);
    gravar(raiz.join("projects").join(pasta_do_claude(&pasta)).join(format!("{id}.jsonl")), &todas);
}

fn pedido(texto: &str) -> Value {
    json!({"type": "user", "message": {"content": [{"type": "text", "text": texto}]}})
}

#[test]
fn junta_as_conversas_do_projeto() {
    let t = tempfile::tempdir().unwrap();
    let origens = Origens { claude: t.path().join("claude"), antigravity: t.path().join("agy"), codex: t.path().join("codex") };
    let projeto = t.path().join("repos").join("app");
    let interno = projeto.join("interno");
    // Outro projeto cujo nome de pasta do Claude começa igual.
    let parecido = t.path().join("repos").join("app-velho");

    claude(&origens.claude, &projeto, "com-titulo", &[
        pedido("primeira frase"),
        json!({"type": "ai-title", "aiTitle": "Título antigo"}),
        json!({"type": "ai-title", "aiTitle": "Corrigir o login"}),
    ]);
    claude(&origens.claude, &projeto.join("src"), "sem-titulo", &[pedido("<command-name>/x</command-name>"), pedido("arrume o rodapé\ncom calma")]);
    claude(&origens.claude, &projeto, "renomeada", &[json!({"type": "custom-title", "customTitle": "Meu nome"}), json!({"type": "ai-title", "aiTitle": "outro"})]);
    claude(&origens.claude, &projeto, "vazia", &[]);
    claude(&origens.claude, &projeto, "--perigosa", &[pedido("x")]);
    claude(&origens.claude, &parecido, "do-vizinho", &[pedido("x")]);
    claude(&origens.claude, &interno, "do-interno", &[pedido("x")]);

    std::fs::create_dir_all(origens.antigravity.join("conversations")).unwrap();
    std::fs::write(origens.antigravity.join("conversations/agy1.db"), "").unwrap();
    let linha = |id: &str, texto: &str, quando: i64| json!({"conversationId": id, "workspace": projeto, "display": texto, "timestamp": quando});
    gravar(origens.antigravity.join("history.jsonl"), &[linha("agy1", "/model", 1), linha("agy1", "desenhe o ícone", 2), linha("apagada", "x", 3)]);

    let codex = |id: &str, pasta: &Path| {
        gravar(origens.codex.join(format!("sessions/2026/01/02/rollout-{id}.jsonl")), &[
            json!({"type": "session_meta", "payload": {"id": id, "cwd": pasta}}),
            json!({"type": "event_msg", "payload": {"type": "user_message", "message": "rode os testes"}}),
        ]);
    };
    codex("cdx1", &projeto);
    codex("cdx-fora", &parecido);

    let lista = listar(&origens, std::slice::from_ref(&projeto), std::slice::from_ref(&interno));
    let mut achadas: Vec<(&str, &str)> = lista.iter().map(|c| (c.id.as_str(), c.titulo.as_str())).collect();
    achadas.sort();
    assert_eq!(achadas, [
        ("agy1", "desenhe o ícone"),
        ("cdx1", "rode os testes"),
        ("com-titulo", "Corrigir o login"),
        ("renomeada", "Meu nome"),
        ("sem-titulo", "arrume o rodapé"),
    ]);
    assert_eq!(lista.iter().find(|c| c.id == "agy1").unwrap().ferramenta, Ferramenta::Antigravity);
    // O projeto de dentro enxerga as dele.
    let dele = listar(&origens, std::slice::from_ref(&interno), &[]);
    assert_eq!(dele.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["do-interno"]);
}

#[test]
fn conversa_grande_acha_o_titulo_no_fim() {
    let t = tempfile::tempdir().unwrap();
    let origens = Origens { claude: t.path().join("claude"), antigravity: t.path().join("agy"), codex: t.path().join("codex") };
    let projeto = t.path().join("p");
    let mut linhas = vec![pedido("começo")];
    linhas.extend((0..300).map(|_| json!({"type": "assistant", "texto": "x".repeat(4000)})));
    linhas.push(json!({"type": "ai-title", "aiTitle": "Título do fim"}));
    claude(&origens.claude, &projeto, "grande", &linhas);
    assert_eq!(listar(&origens, &[projeto], &[])[0].titulo, "Título do fim");
}
