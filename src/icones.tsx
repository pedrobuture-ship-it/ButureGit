/** Ícones que a pessoa pode dar a um projeto. O nome é o que fica gravado: não mude os que já existem. */
import {
  Airplane20Regular, Apps20Regular, Beaker20Regular, Book20Regular, Bot20Regular, Briefcase20Regular, Bug20Regular, Building20Regular, Camera20Regular,
  Cart20Regular, Cloud20Regular, Code20Regular, Database20Regular, Desktop20Regular, DocumentText20Regular, Folder20Regular, Games20Regular,
  Globe20Regular, Heart20Regular, Home20Regular, Image20Regular, Key20Regular, Lightbulb20Regular, Money20Regular, MusicNote220Regular,
  PaintBrush20Regular, People20Regular, Phone20Regular, Rocket20Regular, Server20Regular, Shield20Regular, Star20Regular, Trophy20Regular,
  Video20Regular, WeatherMoon20Regular, Wrench20Regular, type FluentIcon,
} from '@fluentui/react-icons';
import { tx } from './i18n';

export const ICONES: Record<string, { nome: string; Icone: FluentIcon }> = {
  codigo: { get nome() { return tx('Código'); }, Icone: Code20Regular },
  globo: { get nome() { return tx('Site'); }, Icone: Globe20Regular },
  celular: { get nome() { return tx('Celular'); }, Icone: Phone20Regular },
  computador: { get nome() { return tx('Computador'); }, Icone: Desktop20Regular },
  apps: { get nome() { return tx('Aplicativos'); }, Icone: Apps20Regular },
  jogo: { get nome() { return tx('Jogo'); }, Icone: Games20Regular },
  servidor: { get nome() { return tx('Servidor'); }, Icone: Server20Regular },
  banco: { get nome() { return tx('Banco de dados'); }, Icone: Database20Regular },
  nuvem: { get nome() { return tx('Nuvem'); }, Icone: Cloud20Regular },
  robo: { nome: 'IA', Icone: Bot20Regular },
  foguete: { get nome() { return tx('Foguete'); }, Icone: Rocket20Regular },
  laboratorio: { get nome() { return tx('Teste'); }, Icone: Beaker20Regular },
  ferramenta: { get nome() { return tx('Ferramenta'); }, Icone: Wrench20Regular },
  inseto: { get nome() { return tx('Bug'); }, Icone: Bug20Regular },
  escudo: { get nome() { return tx('Segurança'); }, Icone: Shield20Regular },
  chave: { get nome() { return tx('Chave'); }, Icone: Key20Regular },
  carrinho: { get nome() { return tx('Loja'); }, Icone: Cart20Regular },
  dinheiro: { get nome() { return tx('Dinheiro'); }, Icone: Money20Regular },
  maleta: { get nome() { return tx('Trabalho'); }, Icone: Briefcase20Regular },
  predio: { get nome() { return tx('Empresa'); }, Icone: Building20Regular },
  pessoas: { get nome() { return tx('Pessoas'); }, Icone: People20Regular },
  casa: { get nome() { return tx('Casa'); }, Icone: Home20Regular },
  livro: { get nome() { return tx('Estudo'); }, Icone: Book20Regular },
  documento: { get nome() { return tx('Documento'); }, Icone: DocumentText20Regular },
  ideia: { get nome() { return tx('Ideia'); }, Icone: Lightbulb20Regular },
  pincel: { get nome() { return tx('Design'); }, Icone: PaintBrush20Regular },
  imagem: { get nome() { return tx('Imagem'); }, Icone: Image20Regular },
  camera: { get nome() { return tx('Câmera'); }, Icone: Camera20Regular },
  video: { get nome() { return tx('Vídeo'); }, Icone: Video20Regular },
  musica: { get nome() { return tx('Música'); }, Icone: MusicNote220Regular },
  aviao: { get nome() { return tx('Viagem'); }, Icone: Airplane20Regular },
  trofeu: { get nome() { return tx('Troféu'); }, Icone: Trophy20Regular },
  coracao: { get nome() { return tx('Coração'); }, Icone: Heart20Regular },
  lua: { get nome() { return tx('Noite'); }, Icone: WeatherMoon20Regular },
  estrela: { get nome() { return tx('Estrela'); }, Icone: Star20Regular },
};

/** Sem ícone escolhido (ou com um que esta versão não conhece), a pasta. */
export function IconeProjeto({ nome }: { nome?: string }) {
  const Icone = (nome && Object.hasOwn(ICONES, nome) ? ICONES[nome].Icone : null) ?? Folder20Regular;
  return <Icone />;
}
