use std::path::Path;
use std::process::Command;

use buturegit_nucleo::ramos::{self, Acao, AcaoPasso, Lado, Passo};
use tempfile::TempDir;

fn rodar(dir: &Path, args: &[&str]) -> String {
    let s = Command::new("git")
        .args(["-c", "user.name=Teste", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-C"])
        .arg(dir)
        .args(args)
        .output()
        .unwrap();
    assert!(s.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&s.stderr));
    String::from_utf8_lossy(&s.stdout).trim_end().to_string()
}

fn gravar(dir: &Path, nome: &str, texto: &str) {
    std::fs::write(dir.join(nome), texto).unwrap();
}

fn ler(dir: &Path, nome: &str) -> String {
    std::fs::read_to_string(dir.join(nome)).unwrap()
}

fn commit(dir: &Path, arquivo: &str, texto: &str, titulo: &str) -> String {
    gravar(dir, arquivo, texto);
    rodar(dir, &["add", arquivo]);
    rodar(dir, &["commit", "-qm", titulo]);
    rodar(dir, &["rev-parse", "HEAD"])
}

fn repo() -> TempDir {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    rodar(d, &["init", "-q", "-b", "main"]);
    for (chave, valor) in [("user.name", "Teste"), ("user.email", "t@t"), ("commit.gpgsign", "false"), ("core.autocrlf", "false")] {
        rodar(d, &["config", chave, valor]);
    }
    commit(d, "a.txt", "um\n", "início");
    t
}

fn com_remoto(t: &TempDir) -> TempDir {
    let r = tempfile::tempdir().unwrap();
    rodar(r.path(), &["init", "-q", "--bare", "-b", "main"]);
    rodar(t.path(), &["remote", "add", "origin", &r.path().to_string_lossy()]);
    rodar(t.path(), &["push", "-q", "-u", "origin", "main"]);
    r
}

fn operar(dir: &Path, acao: Acao) -> String {
    ramos::operar(dir, &acao).unwrap()
}

fn falha(dir: &Path, acao: Acao) -> String {
    ramos::operar(dir, &acao).unwrap_err().to_string()
}

fn titulos(dir: &Path) -> Vec<String> {
    rodar(dir, &["log", "--format=%s"]).lines().map(str::to_string).collect()
}

fn s(x: &str) -> String {
    x.to_string()
}

/// main e outra mudam a mesma linha.
fn conflitantes() -> TempDir {
    let t = repo();
    let d = t.path();
    rodar(d, &["switch", "-qc", "outra"]);
    commit(d, "a.txt", "da outra\n", "muda na outra");
    rodar(d, &["switch", "-q", "main"]);
    commit(d, "a.txt", "da main\n", "muda na main");
    t
}

#[test]
fn criar_trocar_renomear_e_excluir() {
    let t = repo();
    let d = t.path();
    operar(d, Acao::Criar { nome: s("nova"), de: None, trocar: true });
    commit(d, "b.txt", "b\n", "na nova");
    operar(d, Acao::Trocar { branch: s("main"), guardar: false });
    // Tem commit que não está em outro lugar.
    assert!(falha(d, Acao::Excluir { branch: s("nova") }).contains("Junte antes"));
    operar(d, Acao::Renomear { branch: s("nova"), nome: s("renomeada") });
    let lista = ramos::listar(d).unwrap();
    let r = lista.locais.iter().find(|r| r.nome == "renomeada").unwrap();
    assert_eq!((r.a_frente, r.atras, r.juntada), (1, 0, false));
    operar(d, Acao::Juntar { branch: s("renomeada"), unico: false });
    operar(d, Acao::Excluir { branch: s("renomeada") });
    assert!(falha(d, Acao::Criar { nome: s("com espaço"), de: None, trocar: false }).contains("não serve"));
    assert!(falha(d, Acao::Criar { nome: s("main"), de: None, trocar: false }).contains("Já existe"));
}

#[test]
fn trocar_com_alteracoes_recusa_ou_guarda_e_restaurar_devolve() {
    let t = conflitantes();
    let d = t.path();
    gravar(d, "a.txt", "mexi sem commit\n");
    gravar(d, "solto.txt", "novo\n");
    let antes = rodar(d, &["rev-parse", "HEAD"]);
    assert!(falha(d, Acao::Trocar { branch: s("outra"), guardar: false }).contains("sobrescritas"));
    assert_eq!((rodar(d, &["rev-parse", "HEAD"]), ler(d, "a.txt")), (antes, s("mexi sem commit\n")));
    operar(d, Acao::Trocar { branch: s("outra"), guardar: true });
    assert_eq!(ler(d, "a.txt"), "da outra\n");
    assert!(!d.join("solto.txt").exists());
    let guardado = ramos::listar(d).unwrap().guardados[0].hash.clone();
    operar(d, Acao::Trocar { branch: s("main"), guardar: false });
    operar(d, Acao::Restaurar { hash: guardado });
    assert_eq!((ler(d, "a.txt"), ler(d, "solto.txt")), (s("mexi sem commit\n"), s("novo\n")));
    assert!(ramos::listar(d).unwrap().guardados.is_empty());
}

#[test]
fn merge_com_conflito_resolve_continua_cancela_e_desfaz() {
    let t = conflitantes();
    let d = t.path();
    let previa = ramos::previa_merge(d, "outra").unwrap();
    assert_eq!(previa.commits.len(), 1);
    if let Some(c) = &previa.conflitos {
        assert_eq!(c, &["a.txt"]);
    }
    let antes = rodar(d, &["rev-parse", "HEAD"]);
    assert!(operar(d, Acao::Juntar { branch: s("outra"), unico: false }).contains("conflito"));
    let op = ramos::listar(d).unwrap().operacao.unwrap();
    assert_eq!((op.tipo.as_str(), op.nossa.as_str(), op.deles.as_str()), ("merge", "main", "outra"));
    assert!(falha(d, Acao::Continuar).contains("conflito"));
    assert!(falha(d, Acao::Resolver { caminho: s("a.txt"), lado: Lado::Marcar }).contains("marcas"));
    assert!(falha(d, Acao::Trocar { branch: s("outra"), guardar: true }).contains("em andamento"));
    operar(d, Acao::Cancelar);
    assert_eq!((rodar(d, &["rev-parse", "HEAD"]), ler(d, "a.txt")), (antes.clone(), s("da main\n")));

    operar(d, Acao::Juntar { branch: s("outra"), unico: false });
    operar(d, Acao::Resolver { caminho: s("a.txt"), lado: Lado::Deles });
    operar(d, Acao::Continuar);
    assert_eq!(ler(d, "a.txt"), "da outra\n");
    assert!(ramos::listar(d).unwrap().desfazer.is_some());
    operar(d, Acao::Desfazer);
    assert_eq!((rodar(d, &["rev-parse", "HEAD"]), ler(d, "a.txt")), (antes, s("da main\n")));
}

#[test]
fn desfazer_recusa_se_a_branch_andou_e_nao_apaga_o_que_nao_tem_commit() {
    let t = repo();
    let d = t.path();
    rodar(d, &["switch", "-qc", "outra"]);
    commit(d, "b.txt", "b\n", "b");
    rodar(d, &["switch", "-q", "main"]);
    operar(d, Acao::Juntar { branch: s("outra"), unico: false });
    gravar(d, "b.txt", "editei depois\n");
    assert!(ramos::operar(d, &Acao::Desfazer).is_err());
    assert_eq!(ler(d, "b.txt"), "editei depois\n");
    rodar(d, &["commit", "-qam", "andou"]);
    assert!(falha(d, Acao::Desfazer).contains("mudou"));
}

#[test]
fn rebase_com_conflito_continua_mesmo_ficando_so_com_o_destino() {
    for lado in [Lado::Nossa, Lado::Deles] {
        let t = conflitantes();
        let d = t.path();
        rodar(d, &["switch", "-q", "outra"]);
        commit(d, "b.txt", "b\n", "depois do conflito");
        assert!(operar(d, Acao::Rebase { base: s("main"), a_partir: None }).contains("conflito"));
        let op = ramos::listar(d).unwrap().operacao.unwrap();
        assert_eq!((op.tipo.as_str(), op.nossa.as_str(), op.deles.as_str()), ("rebase", "main", "outra"));
        operar(d, Acao::Resolver { caminho: s("a.txt"), lado });
        operar(d, Acao::Continuar);
        assert!(ramos::listar(d).unwrap().operacao.is_none(), "{:?}", titulos(d));
        assert_eq!(ler(d, "a.txt"), if lado == Lado::Nossa { "da main\n" } else { "da outra\n" });
        operar(d, Acao::Desfazer);
        assert_eq!(titulos(d), ["depois do conflito", "muda na outra", "início"]);
    }
}

#[test]
fn merge_em_um_commit_so() {
    let t = repo();
    let d = t.path();
    rodar(d, &["switch", "-qc", "outra"]);
    commit(d, "b.txt", "b\n", "b1");
    commit(d, "b.txt", "b2\n", "b2");
    rodar(d, &["switch", "-q", "main"]);
    operar(d, Acao::Juntar { branch: s("outra"), unico: true });
    assert_eq!(titulos(d), ["Junta outra", "início"]);
}

#[test]
fn rebase_total_parcial_e_bloqueio_do_que_ja_foi_enviado() {
    let t = repo();
    let d = t.path();
    rodar(d, &["switch", "-qc", "tema"]);
    commit(d, "b.txt", "b\n", "um do tema");
    let segundo = commit(d, "c.txt", "c\n", "dois do tema");
    rodar(d, &["switch", "-q", "main"]);
    commit(d, "d.txt", "d\n", "andou a main");
    rodar(d, &["switch", "-q", "tema"]);
    operar(d, Acao::Rebase { base: s("main"), a_partir: Some(segundo) });
    assert_eq!(titulos(d), ["dois do tema", "andou a main", "início"]);
    operar(d, Acao::Desfazer);
    operar(d, Acao::Rebase { base: s("main"), a_partir: None });
    assert_eq!(titulos(d), ["dois do tema", "um do tema", "andou a main", "início"]);

    let _r = com_remoto(&t);
    rodar(d, &["push", "-q", "origin", "tema"]);
    rodar(d, &["switch", "-qc", "velha", "main~1"]);
    commit(d, "e.txt", "e\n", "e");
    rodar(d, &["switch", "-q", "tema"]);
    assert!(falha(d, Acao::Rebase { base: s("velha"), a_partir: None }).contains("já enviados"));
}

#[test]
fn organizar_reordena_junta_renomeia_e_tira() {
    let t = repo();
    let d = t.path();
    let _r = com_remoto(&t);
    let um = commit(d, "1.txt", "1\n", "um");
    let dois = commit(d, "2.txt", "2\n", "dois");
    let tres = commit(d, "3.txt", "3\n", "três");
    let quatro = commit(d, "4.txt", "4\n", "quatro");
    let passo = |hash: &String, acao, mensagem: Option<&str>| Passo { hash: hash.clone(), acao, mensagem: mensagem.map(str::to_string) };
    operar(d, Acao::Organizar { passos: vec![
        passo(&dois, AcaoPasso::Manter, Some("dois 'com aspas' $(echo nao)")),
        passo(&um, AcaoPasso::Juntar, None),
        passo(&tres, AcaoPasso::Tirar, None),
        passo(&quatro, AcaoPasso::Manter, None),
    ] });
    assert_eq!(titulos(d), ["quatro", "dois 'com aspas' $(echo nao)", "início"]);
    assert!(d.join("1.txt").exists() && d.join("2.txt").exists() && !d.join("3.txt").exists());
    operar(d, Acao::Desfazer);
    assert_eq!(titulos(d), ["quatro", "três", "dois", "um", "início"]);
    // Lista velha (falta o topo) e commit já enviado são recusados.
    assert!(falha(d, Acao::Organizar { passos: vec![passo(&um, AcaoPasso::Manter, None)] }).contains("mudaram"));
    let inicio = rodar(d, &["rev-parse", "HEAD~4"]);
    let todos = [&inicio, &um, &dois, &tres, &quatro].map(|h| passo(h, AcaoPasso::Manter, None)).to_vec();
    assert!(falha(d, Acao::Organizar { passos: todos }).contains("mudaram"));
}

#[test]
fn copiar_reverter_e_tags() {
    let t = repo();
    let d = t.path();
    rodar(d, &["switch", "-qc", "outra"]);
    let b = commit(d, "b.txt", "b\n", "feito na outra");
    let c = commit(d, "c.txt", "c\n", "outro na outra");
    rodar(d, &["switch", "-q", "main"]);
    operar(d, Acao::Copiar { hashes: vec![c, b] });
    assert_eq!(titulos(d), ["outro na outra", "feito na outra", "início"]);
    let topo = rodar(d, &["rev-parse", "HEAD"]);
    operar(d, Acao::Reverter { hash: topo.clone() });
    assert!(!d.join("c.txt").exists());
    let r = com_remoto(&t);
    operar(d, Acao::Etiquetar { hash: topo, nome: s("v1") });
    operar(d, Acao::EnviarEtiqueta { nome: s("v1") });
    assert_eq!(rodar(r.path(), &["tag"]), "v1");
    operar(d, Acao::ExcluirEtiqueta { nome: s("v1") });
    assert!(ramos::listar(d).unwrap().etiquetas.is_empty());
}

#[test]
fn a_branch_das_notas_nao_aparece_nem_entra_em_nada() {
    let t = repo();
    let d = t.path();
    rodar(d, &["branch", "buturegit-notes"]);
    let r = com_remoto(&t);
    rodar(d, &["push", "-q", "origin", "buturegit-notes"]);
    let _ = r;
    let lista = ramos::listar(d).unwrap();
    assert!(lista.locais.iter().all(|b| b.nome != "buturegit-notes"));
    assert!(lista.remotas.iter().all(|b| !b.nome.ends_with("buturegit-notes")));
    for acao in [
        Acao::Trocar { branch: s("buturegit-notes"), guardar: false },
        Acao::Excluir { branch: s("buturegit-notes") },
        Acao::Renomear { branch: s("buturegit-notes"), nome: s("x") },
        Acao::Juntar { branch: s("origin/buturegit-notes"), unico: false },
        Acao::Rebase { base: s("buturegit-notes"), a_partir: None },
    ] {
        assert!(falha(d, acao).contains("notas"));
    }
}

/// O formato exato que a interface manda (`AcaoGit` em `src/tipos.ts`).
#[test]
fn a_interface_e_o_rust_falam_o_mesmo_formato() {
    for json in [
        r#"{"tipo":"trocar","branch":"x","guardar":true}"#,
        r#"{"tipo":"criar","nome":"x","de":null,"trocar":false}"#,
        r#"{"tipo":"trazer","remota":"origin/x"}"#,
        r#"{"tipo":"renomear","branch":"x","nome":"y"}"#,
        r#"{"tipo":"excluir","branch":"x"}"#,
        r#"{"tipo":"juntar","branch":"x","unico":true}"#,
        r#"{"tipo":"rebase","base":"main","aPartir":"abc"}"#,
        r#"{"tipo":"organizar","passos":[{"hash":"abc","acao":"juntar","mensagem":null}]}"#,
        r#"{"tipo":"copiar","hashes":["abc"]}"#,
        r#"{"tipo":"reverter","hash":"abc"}"#,
        r#"{"tipo":"continuar"}"#,
        r#"{"tipo":"cancelar"}"#,
        r#"{"tipo":"resolver","caminho":"a","lado":"deles"}"#,
        r#"{"tipo":"desfazer"}"#,
        r#"{"tipo":"guardar","mensagem":""}"#,
        r#"{"tipo":"restaurar","hash":"abc"}"#,
        r#"{"tipo":"etiquetar","hash":"abc","nome":"v1"}"#,
        r#"{"tipo":"excluirEtiqueta","nome":"v1"}"#,
        r#"{"tipo":"enviarEtiqueta","nome":"v1"}"#,
    ] {
        let acao = serde_json::from_str::<Acao>(json).unwrap_or_else(|e| panic!("{json}: {e}"));
        if json.contains("aPartir") {
            assert!(matches!(acao, Acao::Rebase { a_partir: Some(_), .. }));
        }
    }
}
