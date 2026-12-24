//! Central de IA com ferramentas falsas: nenhum teste chama uma IA de verdade.
#![cfg(unix)]
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;

use buturegit_nucleo::config::Config;
use buturegit_nucleo::lateral::Acao;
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
  agents) [ -f '{registro}.json' ] && cat '{registro}.json' && exit; cat <<FIM
[{{"id":"abc12345","cwd":"{repo}","kind":"background","sessionId":"s-fundo","name":"minha tarefa","state":"blocked","waitingFor":"uma permissão"}},
 {{"pid":1,"cwd":"{repo}","kind":"interactive","sessionId":"s-tela","status":"busy"}}]
FIM
  ;;
  '') echo "conversa comum"; read x ;;
  Leia*) echo "conversa com pedido"; read x ;;
  --resume) echo "retomada $2"; read x ;;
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
    config.programas.shell = "/bin/sh".into();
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
        .nova_sessao(&c.id, Ferramenta::Claude, Some(&tarefa), true, true, 80, 24, move |e| drop(tx.send(e)))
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

#[test]
fn nova_sessao_comum_nao_usa_segundo_plano() {
    let c = cena();
    let edicao = Edicao { titulo: "Ajustar".into(), prioridade: "alta".into(), status: "a-fazer".into(), ..Default::default() };
    let tarefa = c.servico.criar(&c.id, Tipo::Tarefa, &edicao).unwrap().arquivo;
    for (tarefa, esperado) in [(None, "conversa comum"), (Some(tarefa.as_str()), "conversa com pedido")] {
        let (tx, rx) = channel();
        let t = c.servico.nova_sessao(&c.id, Ferramenta::Claude, tarefa, false, false, 80, 24, move |e| drop(tx.send(e))).unwrap();
        ate_ver(&rx, esperado);
        assert!(t.encerra_ao_fechar && c.servico.terminais_ocupados().contains(&t.id));
        c.servico.fechar_terminal(t.id);
        ate_o_fim(&rx);
    }
    assert!(!chamadas(&c).contains("--bg"));
}

#[test]
fn shell_reconhece_a_sessao_que_roda_nele_e_encerra_junto() {
    let c = cena();
    let (tx, rx) = channel();
    let t = c.servico.abrir_shell(&c.id, 80, 24, move |e| drop(tx.send(e))).unwrap();
    c.servico.escrever_terminal(t.id, b"pwd\n").unwrap();
    ate_ver(&rx, &c.repo.display().to_string());
    std::thread::sleep(Duration::from_millis(300));
    assert!(t.shell && c.servico.terminais_ocupados().is_empty(), "parado no prompt, fecha sem perguntar");

    // Uma sessão comum, filha do shell.
    let pid_txt = c.tmp.path().join("pid");
    c.servico.escrever_terminal(t.id, format!("sh -c 'echo $$ > {}; sleep 60; true'\n", pid_txt.display()).as_bytes()).unwrap();
    let mut pid = String::new();
    for _ in 0..100 {
        pid = std::fs::read_to_string(&pid_txt).unwrap_or_default().trim().to_string();
        if !pid.is_empty() {
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let lista = format!(r#"[{{"pid":{pid},"cwd":"{}","kind":"interactive","sessionId":"s-shell","status":"idle"}}]"#, c.repo.display());
    std::fs::write(c.tmp.path().join("chamadas.txt.json"), lista).unwrap();
    let painel = c.servico.painel_sessoes();
    let s = painel.sessoes.iter().find(|s| s.chave == "claude:s-shell").unwrap();
    assert_eq!((s.terminal, s.instrucao.as_deref()), (Some(t.id), None));
    assert_eq!(c.servico.terminais_ocupados(), vec![t.id]);

    c.servico.fechar_terminal(t.id);
    let vivo = || Command::new("kill").args(["-0", &pid]).stderr(std::process::Stdio::null()).status().unwrap().success();
    for _ in 0..100 {
        if !vivo() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    panic!("a sessão continuou viva depois de fechar o terminal");
}

#[test]
fn lateral_guarda_grupos_recentes_e_nao_sobrescreve_arquivo_ilegivel() {
    let c = cena();
    let id = c.id.clone();
    let caminho = c.repo.to_string_lossy().into_owned();
    let l = c.servico.mudar_lateral(Acao::CriarGrupo { nome: " Clientes ".into() }).unwrap();
    assert_eq!(l.grupos[0].nome, "Clientes");
    assert!(c.servico.mudar_lateral(Acao::CriarGrupo { nome: "clientes".into() }).is_err());
    let l = c.servico.mudar_lateral(Acao::Mover { projeto: id.clone(), grupo: Some("Clientes".into()) }).unwrap();
    assert_eq!(l.grupos[0].projetos, vec![id.clone()]);
    assert!(c.servico.mudar_lateral(Acao::Mover { projeto: "inventado".into(), grupo: None }).is_err());
    let l = c.servico.mudar_lateral(Acao::Visitar { projeto: id.clone() }).unwrap();
    assert_eq!(l.recentes, vec![id.clone()]);
    let l = c.servico.mudar_lateral(Acao::RenomearGrupo { grupo: "Clientes".into(), nome: "Lojas".into() }).unwrap();
    assert_eq!((l.grupos[0].nome.as_str(), l.grupos[0].projetos.len()), ("Lojas", 1));

    let arquivo = c.tmp.path().join("config/lateral.json");
    let texto = std::fs::read_to_string(&arquivo).unwrap();
    assert!(texto.contains(&caminho));
    // Campo que esta versão não conhece continua lá.
    std::fs::write(&arquivo, texto.replacen('{', "{\"futuro\": 7,", 1)).unwrap();
    c.servico.mudar_lateral(Acao::ExcluirGrupo { grupo: "Lojas".into() }).unwrap();
    assert!(std::fs::read_to_string(&arquivo).unwrap().contains("futuro"));

    std::fs::write(&arquivo, "quebrado").unwrap();
    assert!(c.servico.mudar_lateral(Acao::Visitar { projeto: id }).is_err());
    c.servico.painel_sessoes();
    assert!(c.servico.lateral().aviso.is_some());
    assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), "quebrado");
}

#[test]
fn conversa_vista_so_e_retomada_depois_de_fechada() {
    let c = cena();
    let repo = c.repo.display().to_string();
    let lista = c.tmp.path().join("chamadas.txt.json");
    let item = |pid: u32| {
        format!(r#"{{"pid":{pid},"cwd":"{repo}","kind":"interactive","sessionId":"abc-1","name":"Loja nova","status":"idle"}}"#)
    };
    // A mesma conversa em dois processos vira um item só.
    std::fs::write(&lista, format!("[{},{}]", item(1), item(2))).unwrap();
    let painel = c.servico.painel_sessoes();
    let claude: Vec<_> = painel.sessoes.iter().filter(|s| s.ferramenta == Ferramenta::Claude).collect();
    assert_eq!((claude.len(), claude[0].copias), (1, 2));
    assert_eq!(c.servico.lateral().conversas[0].nome, "Loja nova");

    let erro = c.servico.retomar_conversa("abc-1", 80, 24, |_| {}).unwrap_err();
    assert!(erro.to_string().contains("ainda está aberta"), "{erro}");
    assert!(c.servico.retomar_conversa("--dangerously-skip-permissions", 80, 24, |_| {}).is_err());

    std::fs::write(&lista, "[]").unwrap();
    let (tx, rx) = channel();
    let t = c.servico.retomar_conversa("abc-1", 80, 24, move |e| drop(tx.send(e))).unwrap();
    ate_ver(&rx, "retomada abc-1");
    assert_eq!((t.titulo.as_str(), t.projeto.as_deref()), ("Loja nova", Some(c.id.as_str())));
    assert!(c.servico.retomar_conversa("abc-1", 80, 24, |_| {}).is_err(), "não abre duas vezes");
    c.servico.fechar_terminal(t.id);
}

#[test]
fn lateral_guarda_icone_e_ordem() {
    let c = cena();
    let id = c.id.clone();
    let l = c.servico.lateral();
    assert_eq!(l.secoes, ["abertos", "favoritos", "recentes", "grupos", "todos"]);
    let l = c.servico.mudar_lateral(Acao::Icone { projeto: id.clone(), icone: Some("foguete".into()) }).unwrap();
    assert_eq!(l.icones[&id], "foguete");
    assert!(c.servico.mudar_lateral(Acao::Icone { projeto: id.clone(), icone: Some("../x".into()) }).is_err());

    // Só os visíveis trocam entre si; "recentes", que não estava na tela, fica no lugar.
    let nova = ["favoritos", "abertos", "grupos", "todos"].map(String::from).to_vec();
    let l = c.servico.mudar_lateral(Acao::OrdenarSecoes { secoes: nova }).unwrap();
    assert_eq!(l.secoes, ["favoritos", "abertos", "recentes", "grupos", "todos"]);
    assert!(c.servico.mudar_lateral(Acao::OrdenarMenu { menu: vec!["busca".into(), "busca".into()] }).is_err());

    for nome in ["A", "B", "C"] {
        c.servico.mudar_lateral(Acao::CriarGrupo { nome: nome.into() }).unwrap();
    }
    let l = c.servico.mudar_lateral(Acao::OrdenarGrupos { grupos: vec!["B".into(), "A".into(), "C".into()] }).unwrap();
    assert_eq!(l.grupos.iter().map(|g| g.nome.as_str()).collect::<Vec<_>>(), ["B", "A", "C"]);

    // Ordenar um grupo não põe ninguém nele, e só vale para projetos conhecidos.
    let ordenar = |grupo: Option<String>, p: &str| Acao::OrdenarProjetos { secao: "todos".into(), grupo, projetos: vec![p.into()] };
    let l = c.servico.mudar_lateral(ordenar(Some("A".into()), &id)).unwrap();
    assert!(l.grupos.iter().all(|g| g.projetos.is_empty()));
    let l = c.servico.mudar_lateral(ordenar(None, &id)).unwrap();
    assert_eq!(l.ordens["todos"], std::slice::from_ref(&id));
    assert!(c.servico.mudar_lateral(ordenar(None, "inventado")).is_err());
    let l = c.servico.mudar_lateral(Acao::Icone { projeto: id, icone: None }).unwrap();
    assert!(l.icones.is_empty());
}

#[test]
fn lateral_fixa_projeto_e_conversa_e_lembra_a_ferramenta() {
    let c = cena();
    let id = c.id.clone();
    let fixar = |fixar| Acao::Fixar { projeto: id.clone(), fixar };
    c.servico.mudar_lateral(fixar(true)).unwrap();
    let l = c.servico.mudar_lateral(fixar(true)).unwrap();
    assert_eq!(l.fixados, std::slice::from_ref(&id), "não repete");
    assert!(c.servico.mudar_lateral(Acao::Fixar { projeto: "inventado".into(), fixar: true }).is_err());
    assert!(c.servico.mudar_lateral(Acao::OrdenarFixados { projetos: vec![id.clone(), id.clone()] }).is_err());
    assert!(c.servico.mudar_lateral(fixar(false)).unwrap().fixados.is_empty());

    // Só conversas que o app viu podem ser fixadas.
    let marcar = |s: &str| Acao::FixarConversa { sessao: s.into(), fixar: true };
    assert!(c.servico.mudar_lateral(marcar("s-fundo")).is_err());
    c.servico.painel_sessoes();
    let l = c.servico.mudar_lateral(marcar("s-fundo")).unwrap();
    assert!(l.conversas.iter().any(|x| x.sessao == "s-fundo" && x.fixada));

    assert!(l.ferramentas.is_empty());
    let (tx, rx) = channel();
    let t = c.servico.nova_sessao(&id, Ferramenta::Claude, None, false, false, 80, 24, move |e| drop(tx.send(e))).unwrap();
    ate_ver(&rx, "conversa comum");
    assert_eq!(c.servico.lateral().ferramentas[&id], Ferramenta::Claude);
    c.servico.fechar_terminal(t.id);

    // Um nome que este app não conhece é ignorado, e continua no arquivo.
    let arquivo = c.tmp.path().join("config/lateral.json");
    let mut json: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&arquivo).unwrap()).unwrap();
    json["ferramentas"][c.repo.display().to_string()] = "outra-ia".into();
    json["de_uma_versao_nova"] = true.into();
    std::fs::write(&arquivo, json.to_string()).unwrap();
    assert!(c.servico.lateral().ferramentas.is_empty());
    c.servico.mudar_lateral(fixar(true)).unwrap();
    let salvo = std::fs::read_to_string(&arquivo).unwrap();
    assert!(salvo.contains("outra-ia") && salvo.contains("de_uma_versao_nova"), "{salvo}");
}
