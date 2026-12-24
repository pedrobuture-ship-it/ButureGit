import { useEffect, useState } from 'react';
import { Dismiss16Regular, Maximize16Regular, SquareMultiple16Regular, Subtract16Regular } from '@fluentui/react-icons';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Mascote } from './Mascote';
import { tx } from '../i18n';

export function BarraTitulo() {
  const [maximizada, setMaximizada] = useState(false);
  useEffect(() => {
    const janela = getCurrentWindow();
    const conferir = () => void janela.isMaximized().then(setMaximizada);
    conferir();
    window.addEventListener('resize', conferir);
    return () => window.removeEventListener('resize', conferir);
  }, []);
  const janela = () => getCurrentWindow();
  return (
    <header className="titulo">
      <div className="marca" data-tauri-drag-region>
        <Mascote humor="deBoas" modo="desligado" rosto tamanho={18} />
        <span>ButureGit</span>
      </div>
      <button aria-label={tx('Minimizar')} onClick={() => void janela().minimize()}><Subtract16Regular /></button>
      <button aria-label={maximizada ? tx('Restaurar') : tx('Maximizar')} onClick={() => void janela().toggleMaximize()}>
        {maximizada ? <SquareMultiple16Regular /> : <Maximize16Regular />}
      </button>
      <button className="fechar" aria-label={tx('Fechar')} onClick={() => void janela().close()}><Dismiss16Regular /></button>
    </header>
  );
}
