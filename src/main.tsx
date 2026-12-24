import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { api } from './api';
import { aoMudarIdioma, lingua } from './i18n';
import './estilos.css';

// Ao trocar o idioma, a interface é montada de novo; os terminais vivem fora dela e continuam.
function Raiz() {
  const [atual, setAtual] = useState(lingua);
  useEffect(() => aoMudarIdioma(() => setAtual(lingua())), []);
  useEffect(() => {
    document.documentElement.lang = atual === 'pt' ? 'pt-BR' : 'en';
    void api.definirIdioma(atual).catch(() => {});
  }, [atual]);
  return <App key={atual} />;
}

createRoot(document.getElementById('raiz')!).render(<Raiz />);
