//! Aba Documentos. Só pastas e repositórios temporários.
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::process::Command;

use buturegit_nucleo::config::Config;
use buturegit_nucleo::dados::documentos::Especie;
use buturegit_nucleo::servico::Servico;
use tempfile::TempDir;

fn g(dir: &Path, args: &[&str]) -> String {
    let saida = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "commit.gpgsign=false"])
        .args(args)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .output()
        .unwrap();
    assert!(saida.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&saida.stderr));
    String::from_utf8_lossy(&saida.stdout).trim().to_string()
}

struct Cena {
    tmp: TempDir,
    servico: Servico,
    repo: PathBuf,
    id: String,
}

fn cena() -> Cena {
    let tmp = TempDir::new().unwrap();
    let repo = tmp.path().join("projetos/app");
    std::fs::create_dir_all(&repo).unwrap();
    g(&repo, &["init", "-q", "-b", "main"]);
    g(&repo, &["config", "user.name", "Teste"]);
    g(&repo, &["config", "user.email", "teste@exemplo.com"]);
    g(&repo, &["commit", "-q", "--allow-empty", "-m", "inicio"]);
    let servico = Servico::novo(tmp.path().join("config"));
    let config = Config {
        pastas: vec![tmp.path().join("projetos").to_string_lossy().into_owned()],
        pasta_dados: tmp.path().join("dados").to_string_lossy().into_owned(),
        ..Default::default()
    };
    servico.salvar_config(config).unwrap();
    let id = servico.panorama().unwrap().repos[0].id.clone();
    Cena { tmp, servico, repo, id }
}

impl Cena {
    fn origem(&self, nome: &str, conteudo: &[u8]) -> PathBuf {
        let p = self.tmp.path().join(nome);
        std::fs::write(&p, conteudo).unwrap();
        p
    }
    fn pasta(&self) -> PathBuf {
        self.tmp.path().join("dados").join(&self.id).join("documentos")
    }
    fn nomes(&self) -> Vec<String> {
        let mut n: Vec<String> = self.servico.documentos(&self.id).unwrap().into_iter().map(|d| d.nome).collect();
        n.sort();
        n
    }
    fn no_disco(&self) -> usize {
        std::fs::read_dir(self.pasta()).map_or(0, |d| d.count())
    }
}

#[test]
fn copia_sem_tocar_no_original_e_sem_sobrescrever() {
    let c = cena();
    let origem = c.origem("manual.pdf", b"conteudo");
    let avisos = RefCell::new(Vec::new());
    let pasta_qualquer = c.tmp.path().join("projetos");
    let lista = vec![origem.clone(), origem.clone(), pasta_qualquer, c.tmp.path().join("sumiu.txt")];
    c.servico.adicionar_documentos(&c.id, lista, |p| avisos.borrow_mut().push(p)).unwrap();
    assert_eq!(c.nomes(), ["manual (2).pdf", "manual.pdf"]);
    assert_eq!(std::fs::read(&origem).unwrap(), b"conteudo");
    assert_eq!(std::fs::read(c.pasta().join("manual.pdf")).unwrap(), b"conteudo");
    assert_eq!(c.no_disco(), 2, "nada de sobra");
    let fins: Vec<_> = avisos.borrow().iter().filter(|p| p.fim).map(|p| p.erro.is_some()).collect();
    assert_eq!(fins, [false, false, true, true]);
    let d = c.servico.documentos(&c.id).unwrap();
    assert!(d.iter().all(|d| d.especie == Especie::Pdf && d.tamanho == 8 && d.quando > 0));
    assert_eq!(c.servico.panorama().unwrap().repos[0].documentos, 2);
    assert!(c.servico.adicionar_documentos("inventado", vec![origem], |_| {}).is_err());
}

#[test]
fn recebe_em_pedacos_e_nao_deixa_arquivo_pela_metade() {
    let c = cena();
    let s = &c.servico;
    let id = s.iniciar_documento(&c.id, "../../x\u{1b}[201~.txt", 6).unwrap();
    assert!(c.nomes().is_empty(), "a cópia em andamento não aparece");
    s.pedaco_documento(id, b"abc").unwrap();
    s.pedaco_documento(id, b"def").unwrap();
    assert_eq!(s.concluir_documento(id).unwrap(), "x[201~.txt");
    assert_eq!(std::fs::read(c.pasta().join("x[201~.txt")).unwrap(), b"abcdef");

    let id = s.iniciar_documento(&c.id, "curto.txt", 6).unwrap();
    s.pedaco_documento(id, b"abc").unwrap();
    assert!(s.concluir_documento(id).is_err());
    let id = s.iniciar_documento(&c.id, "longo.txt", 2).unwrap();
    assert!(s.pedaco_documento(id, b"abc").is_err());
    let id = s.iniciar_documento(&c.id, "desisti.txt", 9).unwrap();
    s.pedaco_documento(id, b"abc").unwrap();
    s.cancelar_documento(id);
    assert!(s.pedaco_documento(id, b"abc").is_err());
    assert_eq!(c.no_disco(), 1);
}

#[test]
fn renomeia_fixa_e_monta_o_pedido_so_com_o_que_e_dele() {
    let c = cena();
    let s = &c.servico;
    s.adicionar_documentos(&c.id, vec![c.origem("a.txt", b"a"), c.origem("b.txt", b"b")], |_| {}).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink("/etc/passwd", c.pasta().join("atalho")).unwrap();
    assert_eq!(c.nomes(), ["a.txt", "b.txt"], "atalhos ficam de fora");

    let marcas = c.tmp.path().join("dados").join(&c.id).join("documentos.json");
    std::fs::write(&marcas, r#"{"de_uma_versao_nova": 1}"#).unwrap();
    s.fixar_documento(&c.id, "b.txt", true).unwrap();
    assert!(s.documentos(&c.id).unwrap()[0].fixado);
    assert!(std::fs::read_to_string(&marcas).unwrap().contains("de_uma_versao_nova"));

    assert!(s.renomear_documento(&c.id, "b.txt", "a.txt").is_err(), "não passa por cima");
    for ruim in ["", ".oculto", "../fora", "a\nb"] {
        assert!(s.renomear_documento(&c.id, "b.txt", ruim).is_err(), "{ruim}");
    }
    assert_eq!(s.renomear_documento(&c.id, "b.txt", "nota final.txt").unwrap(), "nota final.txt");
    assert!(s.documentos(&c.id).unwrap().iter().any(|d| d.nome == "nota final.txt" && d.fixado));

    let pedido = s.pedido_documentos(&c.id, &["a.txt".into(), "nota final.txt".into()]).unwrap();
    assert!(pedido.starts_with("Veja estes arquivos:\n- \""), "{pedido}");
    assert!(pedido.ends_with("nota final.txt\""), "{pedido}");
    for fora in ["../documentos.json", "atalho", "nao-existe", ".oculto"] {
        assert!(s.pedido_documentos(&c.id, &[fora.to_string()]).is_err(), "{fora}");
        assert!(s.abrir_documento(&c.id, fora).is_err(), "{fora}");
    }

    std::fs::write(&marcas, "isto não é json").unwrap();
    assert!(s.fixar_documento(&c.id, "a.txt", true).is_err());
    assert_eq!(std::fs::read_to_string(&marcas).unwrap(), "isto não é json");
    assert_eq!(c.nomes().len(), 2, "a lista continua aparecendo");
}

#[test]
fn fica_fora_do_git_mesmo_com_as_notas_no_repositorio() {
    let c = cena();
    c.servico.adicionar_documentos(&c.id, vec![c.origem("foto.png", b"x")], |_| {}).unwrap();
    let estado = || (g(&c.repo, &["rev-parse", "HEAD"]), g(&c.repo, &["status", "--porcelain"]));
    let antes = estado();
    c.servico.ativar_notas(&c.id).unwrap();
    assert_eq!(c.nomes(), ["foto.png"]);
    assert!(c.pasta().join("foto.png").is_file());
    assert!(!c.repo.join("ButureGitNotes/documentos").exists());
    assert_eq!(estado(), antes);
    c.servico.adicionar_documentos(&c.id, vec![c.origem("outra.png", b"y")], |_| {}).unwrap();
    assert!(c.pasta().join("outra.png").is_file());
}

#[test]
fn backup_leva_os_documentos_e_deixa_as_sobras() {
    let c = cena();
    c.servico.adicionar_documentos(&c.id, vec![c.origem("foto.png", b"conteudo")], |_| {}).unwrap();
    let em_andamento = c.servico.iniciar_documento(&c.id, "video.mp4", 9).unwrap();
    std::fs::create_dir_all(c.pasta().with_file_name(".miniaturas")).unwrap();
    std::fs::write(c.pasta().with_file_name(".miniaturas").join("foto.jpg"), b"m").unwrap();
    let saida = c.tmp.path().join("saida/b.zip");
    c.servico.exportar(Some(saida.clone())).unwrap();
    let mut zip = zip::ZipArchive::new(std::fs::File::open(&saida).unwrap()).unwrap();
    let nomes: Vec<String> = zip.file_names().map(Into::into).collect();
    assert!(!nomes.iter().any(|n| n.contains(".parcial-") || n.contains(".miniaturas")), "{nomes:?}");
    let mut texto = String::new();
    std::io::Read::read_to_string(&mut zip.by_name(&format!("dados/{}/documentos/foto.png", c.id)).unwrap(), &mut texto).unwrap();
    assert_eq!(texto, "conteudo");
    c.servico.cancelar_documento(em_andamento);
}

#[test]
fn miniatura_e_quadros_de_video() {
    if !buturegit_nucleo::midia::disponivel() {
        return;
    }
    let c = cena();
    let video = c.tmp.path().join("tela.mp4");
    let feito = Command::new("ffmpeg")
        .args(["-v", "error", "-f", "lavfi", "-i", "testsrc=duration=3:size=640x360:rate=10", "-pix_fmt", "yuv420p"])
        .arg(&video)
        .status()
        .unwrap();
    assert!(feito.success());
    c.servico.adicionar_documentos(&c.id, vec![video, c.origem("falsa.png", b"nada")], |_| {}).unwrap();
    let mini = c.servico.miniatura_documento(&c.id, "tela.mp4").unwrap().unwrap();
    assert!(mini.starts_with("data:image/jpeg;base64,"));
    assert_eq!(c.servico.miniatura_documento(&c.id, "tela.mp4").unwrap().unwrap(), mini, "vem da guardada");
    assert!(c.servico.miniatura_documento(&c.id, "falsa.png").unwrap().is_none());

    let pedido = c.servico.quadros_documento(&c.id, "tela.mp4", 1).unwrap();
    let quadros: Vec<&str> = pedido.lines().skip(1).collect();
    assert_eq!(quadros.len(), 4, "no mínimo quatro: {pedido}");
    for linha in &quadros {
        assert!(Path::new(linha.split('"').nth(1).unwrap()).is_file(), "{linha}");
    }
    assert!(c.servico.quadros_documento(&c.id, "falsa.png", 4).is_err());
    assert_eq!(c.nomes(), ["falsa.png", "tela.mp4"], "quadros e miniaturas não viram documentos");
}

#[test]
fn excluir_manda_o_documento_para_a_lixeira() {
    if std::env::var_os("BUTUREGIT_TESTAR_LIXEIRA").is_none() {
        return;
    }
    let c = cena();
    let origem = c.origem("velho.txt", b"v");
    c.servico.adicionar_documentos(&c.id, vec![origem.clone()], |_| {}).unwrap();
    c.servico.fixar_documento(&c.id, "velho.txt", true).unwrap();
    c.servico.excluir_documento(&c.id, "velho.txt").unwrap();
    assert!(c.nomes().is_empty());
    assert!(origem.is_file(), "o original fica");
    let marcas = std::fs::read_to_string(c.tmp.path().join("dados").join(&c.id).join("documentos.json")).unwrap();
    assert!(!marcas.contains("velho"), "{marcas}");
}
