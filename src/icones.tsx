/** Ícones que a pessoa pode dar a um projeto. O nome é o que fica gravado: não mude os que já existem. */
import {
  Airplane20Regular, Apps20Regular, Beaker20Regular, Book20Regular, Bot20Regular, Briefcase20Regular, Bug20Regular, Building20Regular, Camera20Regular,
  Cart20Regular, Cloud20Regular, Code20Regular, Database20Regular, Desktop20Regular, DocumentText20Regular, Folder20Regular, Games20Regular,
  Globe20Regular, Heart20Regular, Home20Regular, Image20Regular, Key20Regular, Lightbulb20Regular, Money20Regular, MusicNote220Regular,
  PaintBrush20Regular, People20Regular, Phone20Regular, Rocket20Regular, Server20Regular, Shield20Regular, Star20Regular, Trophy20Regular,
  Video20Regular, WeatherMoon20Regular, Wrench20Regular, type FluentIcon,
} from '@fluentui/react-icons';

export const ICONES: Record<string, { nome: string; Icone: FluentIcon }> = {
  codigo: { nome: 'Código', Icone: Code20Regular },
  globo: { nome: 'Site', Icone: Globe20Regular },
  celular: { nome: 'Celular', Icone: Phone20Regular },
  computador: { nome: 'Computador', Icone: Desktop20Regular },
  apps: { nome: 'Aplicativos', Icone: Apps20Regular },
  jogo: { nome: 'Jogo', Icone: Games20Regular },
  servidor: { nome: 'Servidor', Icone: Server20Regular },
  banco: { nome: 'Banco de dados', Icone: Database20Regular },
  nuvem: { nome: 'Nuvem', Icone: Cloud20Regular },
  robo: { nome: 'IA', Icone: Bot20Regular },
  foguete: { nome: 'Foguete', Icone: Rocket20Regular },
  laboratorio: { nome: 'Teste', Icone: Beaker20Regular },
  ferramenta: { nome: 'Ferramenta', Icone: Wrench20Regular },
  inseto: { nome: 'Bug', Icone: Bug20Regular },
  escudo: { nome: 'Segurança', Icone: Shield20Regular },
  chave: { nome: 'Chave', Icone: Key20Regular },
  carrinho: { nome: 'Loja', Icone: Cart20Regular },
  dinheiro: { nome: 'Dinheiro', Icone: Money20Regular },
  maleta: { nome: 'Trabalho', Icone: Briefcase20Regular },
  predio: { nome: 'Empresa', Icone: Building20Regular },
  pessoas: { nome: 'Pessoas', Icone: People20Regular },
  casa: { nome: 'Casa', Icone: Home20Regular },
  livro: { nome: 'Estudo', Icone: Book20Regular },
  documento: { nome: 'Documento', Icone: DocumentText20Regular },
  ideia: { nome: 'Ideia', Icone: Lightbulb20Regular },
  pincel: { nome: 'Design', Icone: PaintBrush20Regular },
  imagem: { nome: 'Imagem', Icone: Image20Regular },
  camera: { nome: 'Câmera', Icone: Camera20Regular },
  video: { nome: 'Vídeo', Icone: Video20Regular },
  musica: { nome: 'Música', Icone: MusicNote220Regular },
  aviao: { nome: 'Viagem', Icone: Airplane20Regular },
  trofeu: { nome: 'Troféu', Icone: Trophy20Regular },
  coracao: { nome: 'Coração', Icone: Heart20Regular },
  lua: { nome: 'Noite', Icone: WeatherMoon20Regular },
  estrela: { nome: 'Estrela', Icone: Star20Regular },
};

/** Sem ícone escolhido (ou com um que esta versão não conhece), a pasta. */
export function IconeProjeto({ nome }: { nome?: string }) {
  const Icone = (nome && Object.hasOwn(ICONES, nome) ? ICONES[nome].Icone : null) ?? Folder20Regular;
  return <Icone />;
}
