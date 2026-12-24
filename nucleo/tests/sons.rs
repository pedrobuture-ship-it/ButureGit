use buturegit_nucleo::config::Config;
use buturegit_nucleo::sons::{fala, gerar, NOMES, TAXA};

fn conferir(nome: &str, s: &[f32]) {
    assert!(s.iter().all(|x| x.is_finite()), "{nome}: amostra inválida");
    let pico = s.iter().fold(0f32, |m, x| m.max(x.abs()));
    assert!((0.05..=0.45).contains(&pico), "{nome}: pico {pico}");
    let media = s.iter().sum::<f32>() / s.len() as f32;
    assert!(media.abs() < 0.005, "{nome}: nível constante {media}");
}

#[test]
fn todo_som_e_curto_baixo_e_sem_estalo() {
    for nome in NOMES.into_iter().filter(|n| *n != "danca") {
        let s = gerar(nome).unwrap();
        conferir(nome, &s);
        assert!(s.len() < 2 * TAXA as usize, "{nome}: longo demais");
        assert!(s[0].abs() < 0.001 && s[s.len() - 1].abs() < 0.001, "{nome}: estala na ponta");
    }
    // O clique toca o tempo todo: é o mais baixo de todos.
    let pico = |n: &str| gerar(n).unwrap().iter().fold(0f32, |m, x| m.max(x.abs()));
    assert!(NOMES.into_iter().all(|n| pico("clique") <= pico(n)));
    assert!(gerar("nao-existe").is_none());
}

#[test]
fn a_danca_emenda_no_comeco() {
    let s = gerar("danca").unwrap();
    conferir("danca", &s);
    assert_eq!(s.len(), (12.8 * TAXA as f32) as usize);
    let salto = |a: f32, b: f32| (a - b).abs();
    let maior = s.windows(2).map(|w| salto(w[0], w[1])).fold(0f32, f32::max);
    assert!(salto(s[s.len() - 1], s[0]) <= maior, "a emenda salta mais que a própria música");
}

#[test]
fn a_fala_acompanha_o_texto_sem_se_alongar() {
    let curta = fala("Oi!");
    let longa = fala(&"Aqui ficam todos os seus projetos, com o que mudou em cada um. ".repeat(20));
    conferir("curta", &curta);
    conferir("longa", &longa);
    assert!(curta.len() < longa.len() && longa.len() < 3 * TAXA as usize);
    assert_eq!(fala("Oi!"), curta);
    // Sem vogal nenhuma ele ainda resmunga.
    conferir("vazia", &fala(""));
}

#[test]
fn config_antiga_ganha_os_sons_e_a_escolha_fica_gravada() {
    let pasta = tempfile::tempdir().unwrap();
    std::fs::write(pasta.path().join("config.json"), r#"{"tema":"escuro"}"#).unwrap();
    let mut c = Config::carregar(pasta.path());
    assert!(c.sons && c.sons_mascote);
    assert_eq!((c.volume, c.tema.as_str()), (50, "escuro"));
    c.sons = false;
    c.volume = 15;
    c.salvar(pasta.path()).unwrap();
    let c = Config::carregar(pasta.path());
    assert!(!c.sons && c.volume == 15);
}
