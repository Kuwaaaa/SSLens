import { bootContentRuntime } from "./content/bootstrap";
import { Overlay } from "./content/Overlay";
import { LocaleProvider } from "./shared/i18n";

function startContentRuntime() {
  return bootContentRuntime(({ url, roomId, canonical }) => (
    <LocaleProvider><Overlay key={roomId} url={url} roomId={roomId} canonical={canonical} /></LocaleProvider>
  ));
}

export function onExecute() {
  void startContentRuntime();
}

void startContentRuntime();
