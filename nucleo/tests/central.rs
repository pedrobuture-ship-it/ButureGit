//! Central de IA com ferramentas falsas: nenhum teste chama uma IA de verdade.
#![cfg(unix)]
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;

use buturegit_nucleo::config::Config;
use buturegit_nucleo::modelos::{Edicao, Tipo};
use buturegit_nucleo::servico::Servico;
use buturegit_nucleo::sessoes::{Ferramenta, Situacao};
use buturegit_nucleo::terminal::{Comando, Evento, Info, Terminais};
use tempfile::TempDir;

fn executavel(caminho: &Path, texto: &str) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::write(caminho, format!("#!/bin/sh\n{texto}")).unwrap();
    std::fs::set_permissions(caminho, std::fs::Permissions::from_mode(0o755)).unwrap();
}

/// Junta a saída até o programa terminar.
fn ate_o_fim(rx: &Receiver<Evento>) -> (String, u32) {
    let mut texto = Vec::new();
    loop {
        match rx.recv_timeout(Duration::from_secs(20)).expect("o terminal respondeu") {
            Evento::Dados(d) => texto.extend(d),
            Evento::Saiu { codigo, .. } => return (String::from_utf8_lossy(&texto).into_owned(), codigo),
        }
    }
}

fn ate_ver(rx: &Receiver<Evento>, trecho: &str) -> String {
    let mut texto = String::new();
    while !texto.contains(trecho) {
        match rx.recv_timeout(Duration::from_secs(20)).unwrap_or_else(|_| panic!("não apareceu {trecho}: {texto}")) {
            Evento::Dados(d) => texto += &String::from_utf8_lossy(&d),
            Evento::Saiu { .. } => panic!("saiu antes de {trecho}: {texto}"),
        }
    }
    texto
}

#[test]
fn terminal_entrega_acentos_recebe_teclas_muda_de_tamanho_e_fecha() {
    let t = Terminais::default();
    let (tx, rx) = channel();
    let comando = Comando {
        programa: "/bin/sh".into(),
        args: vec!["-c".into(), "printf 'ação ✓ %s\\n' \"$TERM\"; read x; stty size; echo \"li:$x\"; read y; exit 3".into()],
        pasta: "/".into(),
    };
    let info = t.abrir(&comando, Info::default(), 80, 24, move |e| drop(tx.send(e))).unwrap();
    assert!(info.id > 0 && info.pid.is_some());
    ate_ver(&rx, "ação ✓ xterm-256color");
    t.redimensionar(info.id, 120, 40).unwrap();
    t.escrever(info.id, "olá\n".as_bytes()).unwrap();
    let saida = ate_ver(&rx, "li:olá");
    assert!(saida.contains("40 120"), "{saida}");
    t.escrever(info.id, b"\n").unwrap();
    assert_eq!(ate_o_fim(&rx).1, 3);
    assert!(t.lista().is_empty() && t.escrever(info.id, b"x").is_err());

    let (tx, rx) = channel();
    let preso = Comando { programa: "/bin/sh".into(), args: vec!["-c".into(), "sleep 60".into()], pasta: "/".into() };
    let info = t.abrir(&preso, Info::default(), 80, 24, move |e| drop(tx.send(e))).unwrap();
    t.fechar(info.id);
    ate_o_fim(&rx);
}

struct Cena {
    tmp: TempDir,
    servico: Servico,
    repo: PathBuf,
    id: String,
}

/// Um `claude` falso que lista sessões, "cria" em segundo plano e "conecta".
fn cena() -> Cena {
    let tmp = TempDir::new().unwrap();
    let repo = tmp.path().join("projetos/loja");
    std::fs::create_dir_all(&repo).unwrap();
    assert!(Command::new("git").args(["init", "-q", "-b", "main"]).current_dir(&repo).status().unwrap().success());
    let claude = tmp.path().join("claude");
    let registro = tmp.path().join("chamadas.txt");
    executavel(
        &claude,
        &format!(
            r#"printf '%s\n' "$*" >> '{registro}'
case "$1" in
  agents) cat <<FIM
[{{"id":"abc12345","cwd":"{repo}","kind":"background","sessionId":"s-fundo","name":"minha tarefa","state":"blocked","waitingFor":"uma permissão"}},
 {{"pid":1,"cwd":"{repo}","kind":"interactive","sessionId":"s-tela","status":"busy"}}]
FIM
  ;;
  --bg) echo 'backgrounded · feed0001' ;;
  attach) echo "conectado em $2 na pasta $(pwd)"; read x; echo "recebi:$x" ;;
esac
"#,
            registro = registro.display(),
            repo = repo.display()
        ),
    );
    let servico = Servico::novo(tmp.path().join("config"));
    let mut config = Config {
        pastas: vec![tmp.path().join("projetos").to_string_lossy().into_owned()],
        pasta_dados: tmp.path().join("dados").to_string_lossy().into_owned(),
        ..Default::default()
    };
    config.programas.claude = claude.to_string_lossy().into_owned();
    servico.salvar_config(config).unwrap();
    let id = servico.panorama().unwrap().repos[0].id.clone();
    Cena { tmp, servico, repo, id }
}

fn chamadas(c: &Cena) -> String {
    std::fs::read_to_string(c.tmp.path().join("chamadas.txt")).unwrap_or_default()
}

#[test]
fn lista_conecta_e_nao_abre_duas_vezes() {
    let c = cena();
    let painel = c.servico.painel_sessoes();
    let claude: Vec<_> = painel.sessoes.iter().filter(|s| s.ferramenta == Ferramenta::Claude).collect();
    assert_eq!(claude.len(), 2);
    assert_eq!(claude[0].chave, "claude:s-fundo", "quem espera vem primeiro");
    assert_eq!(claude[0].situacao, Situacao::Esperando);
    assert!(claude.iter().all(|s| s.projeto.as_deref() == Some(c.id.as_str())));

    // A sessão de outro terminal não é tomada; o app explica como.
    let erro = c.servico.abrir_sessao("claude:s-tela", 80, 24, |_| {}).unwrap_err();
    assert!(erro.to_string().contains("/bg"), "{erro}");
    assert!(c.servico.abrir_sessao("claude:inventada", 80, 24, |_| {}).is_err());

    let (tx, rx) = channel();
    let t = c.servico.abrir_sessao("claude:s-fundo", 80, 24, move |e| drop(tx.send(e))).unwrap();
    let saida = ate_ver(&rx, "na pasta");
    assert!(saida.contains("conectado em abc12345") && !t.encerra_ao_fechar, "{saida}");
    assert!(c.servico.abrir_sessao("claude:s-fundo", 80, 24, |_| {}).is_err());
    let painel = c.servico.painel_sessoes();
    assert_eq!(painel.sessoes.iter().find(|s| s.chave == "claude:s-fundo").unwrap().terminal, Some(t.id));
    c.servico.fechar_terminal(t.id);

    // Aberta pela chave de sessão recém-criada, a mesma conversa não abre de novo pela outra.
    let chave = c.servico.registrar_criada(&c.id, "backgrounded · abc12345").unwrap();
    let t = c.servico.abrir_sessao(&chave, 80, 24, |_| {}).unwrap();
    let erro = c.servico.abrir_sessao("claude:s-fundo", 80, 24, |_| {}).unwrap_err();
    assert!(erro.to_string().contains("já está aberta"), "{erro}");
    c.servico.fechar_terminal(t.id);
}

#[test]
fn nova_sessao_com_tarefa_cria_em_segundo_plano_e_conecta() {
    let c = cena();
    let edicao = Edicao { titulo: "Ajustar".into(), prioridade: "alta".into(), status: "a-fazer".into(), ..Default::default() };
    let tarefa = c.servico.criar(&c.id, Tipo::Tarefa, &edicao).unwrap().arquivo;

    let (tx, rx) = channel();
    c.servico
        .nova_sessao(&c.id, Ferramenta::Claude, Some(&tarefa), true, 80, 24, move |e| drop(tx.send(e)))
        .unwrap();
    let (saida, codigo) = ate_o_fim(&rx);
    assert_eq!(codigo, 0);
    let chave = c.servico.registrar_criada(&c.id, &saida).unwrap();
    assert_eq!(chave, "claude-id:feed0001");
    let registro = chamadas(&c);
    assert!(registro.contains("--bg Leia primeiro") && registro.contains("--worktree"), "{registro}");
    assert!(!registro.contains("skip-permissions") && !registro.contains("bypass"));

    let (tx, rx) = channel();
    let t = c.servico.abrir_sessao(&chave, 80, 24, move |e| drop(tx.send(e))).unwrap();
    ate_ver(&rx, &format!("na pasta {}", c.repo.display()));
    c.servico.escrever_terminal(t.id, b"ok\n").unwrap();
    ate_ver(&rx, "recebi:ok");

    let item = c.servico.entregar_tarefa(&c.id, &tarefa, &chave).unwrap();
    assert_eq!((item.status.as_str(), item.sessao.as_deref()), ("fazendo", Some(chave.as_str())));
}

#[test]
fn retomar_recusa_quando_ja_ha_sessao_viva() {
    let c = cena();
    let erro = c.servico.retomar_sessao(&c.id, Ferramenta::Claude, 80, 24, |_| {}).unwrap_err();
    assert!(erro.to_string().contains("aberta neste projeto"), "{erro}");
}
