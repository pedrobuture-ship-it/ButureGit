import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import type { Pergunta } from '../contexto';
import { tx } from '../i18n';

export function Confirmacao({ pergunta, responder }: { pergunta: Pergunta | null; responder: (ok: boolean) => void }) {
  return (
    <Dialog open={!!pergunta} onOpenChange={(_, d) => !d.open && responder(false)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{pergunta?.titulo}</DialogTitle>
          <DialogContent>{pergunta?.texto}</DialogContent>
          <DialogActions>
            <Button onClick={() => responder(false)}>{tx('Cancelar')}</Button>
            <Button appearance="primary" onClick={() => responder(true)}>{pergunta?.confirmar}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
