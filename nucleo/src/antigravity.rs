//! Situação de uma conversa do Antigravity CLI, lida dos arquivos dele sem gravar nada.
//! Só os números de situação e o título: o conteúdo da conversa não é lido.
//! O formato não é documentado; se mudar, a sessão volta a aparecer só como "aberta".
use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, OpenFlags};

use crate::sessoes::{Situacao, id_valido};

/// Situação de um passo que aguarda a pessoa (pedido de permissão na tela).
const PASSO_ESPERANDO: i64 = 9;

fn abrir(caminho: &Path) -> Option<Connection> {
    let c = Connection::open_with_flags(caminho, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).ok()?;
    c.busy_timeout(Duration::from_millis(100)).ok()?;
    Some(c)
}

/// Identificadores das conversas entre os arquivos que um processo mantém abertos.
pub fn abertas(origem: &Path, arquivos: &[std::path::PathBuf]) -> Vec<String> {
    let pasta = origem.join("conversations");
    let mut ids: Vec<String> = arquivos
        .iter()
        .filter(|a| a.parent() == Some(pasta.as_path()) && a.extension().is_some_and(|e| e == "db"))
        .filter_map(|a| Some(a.file_stem()?.to_str()?.to_string()))
        .filter(|id| id_valido(id))
        .collect();
    ids.sort();
    ids.dedup();
    ids
}

/// Situação e título de uma conversa. `None` quando não dá para saber.
pub fn ler(origem: &Path, id: &str) -> Option<(Situacao, Option<String>)> {
    let resumos = abrir(&origem.join("conversation_summaries.db"))?;
    let (situacao, ocupada, titulo): (String, i64, String) = resumos
        .query_row(
            "select status, not_fully_idle, title from conversation_summaries where conversation_id = ?1",
            [id],
            |l| Ok((l.get(0)?, l.get(1)?, l.get(2)?)),
        )
        .ok()?;
    let titulo = Some(titulo.trim().chars().take(80).collect::<String>()).filter(|t| !t.is_empty());
    if ocupada == 0 && situacao != "CASCADE_RUN_STATUS_RUNNING" {
        return Some((Situacao::Ociosa, titulo));
    }
    // Um passo antigo que ficou esperando não conta: só os mais recentes.
    let esperando = abrir(&origem.join("conversations").join(format!("{id}.db"))).and_then(|c| {
        c.query_row(
            "select count(*) from (select status from steps order by idx desc limit 8) where status = ?1",
            [PASSO_ESPERANDO],
            |l| l.get::<_, i64>(0),
        )
        .ok()
    });
    let situacao = if esperando.is_some_and(|n| n > 0) { Situacao::Esperando } else { Situacao::Trabalhando };
    Some((situacao, titulo))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn montar(situacao: &str, ocupada: i64, passos: &[i64]) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("conversations")).unwrap();
        let r = Connection::open(dir.path().join("conversation_summaries.db")).unwrap();
        r.execute_batch("create table conversation_summaries (conversation_id text, title text, status text, not_fully_idle integer)").unwrap();
        r.execute("insert into conversation_summaries values ('abc', 'Corrige o login', ?1, ?2)", (situacao, ocupada)).unwrap();
        let c = Connection::open(dir.path().join("conversations/abc.db")).unwrap();
        c.execute_batch("create table steps (idx integer, status integer)").unwrap();
        for (i, s) in passos.iter().enumerate() {
            c.execute("insert into steps values (?1, ?2)", (i as i64, s)).unwrap();
        }
        dir
    }

    fn situacao_de(d: &tempfile::TempDir) -> Situacao {
        ler(d.path(), "abc").unwrap().0
    }

    #[test]
    fn esperando_trabalhando_e_parada() {
        let d = montar("CASCADE_RUN_STATUS_RUNNING", 1, &[3, 3, 9]);
        assert_eq!(ler(d.path(), "abc"), Some((Situacao::Esperando, Some("Corrige o login".into()))));
        assert_eq!(situacao_de(&montar("CASCADE_RUN_STATUS_RUNNING", 1, &[3, 2])), Situacao::Trabalhando);
        // Cancelada: o passo ficou para trás e a conversa não está rodando.
        assert_eq!(situacao_de(&montar("CASCADE_RUN_STATUS_IDLE", 0, &[3, 9])), Situacao::Ociosa);
        // Um pedido muito antigo não prende a conversa em "esperando".
        assert_eq!(situacao_de(&montar("CASCADE_RUN_STATUS_RUNNING", 1, &[9, 3, 3, 3, 3, 3, 3, 3, 3])), Situacao::Trabalhando);
    }

    #[test]
    fn sem_dados_nao_inventa() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(ler(d.path(), "abc"), None);
        assert_eq!(ler(montar("x", 0, &[]).path(), "outra"), None);
    }

    #[test]
    fn so_as_conversas_entre_os_arquivos_abertos() {
        let raiz = Path::new("/casa/agy");
        let arquivos = ["conversations/a1.db", "conversations/a1.db-wal", "presence/a1.lock", "conversation_summaries.db"]
            .map(|a| raiz.join(a));
        assert_eq!(abertas(raiz, &arquivos), ["a1"]);
    }
}
