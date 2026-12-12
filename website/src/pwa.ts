// @ts-ignore
import { registerSW } from 'virtual:pwa-register';

function h(html: string): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.firstElementChild as HTMLElement;
}

function showUpdateModal() {
  const hint = h(`
<div style="position:fixed;bottom:8px;right:8px;z-index:99999;padding:10px;background:var(--background);color:var(--foreground);border:2px solid var(--gutterForeground)">
<p style="margin-bottom:10px">A new strudel version is available. Update now?</p>
<button style="border:1px solid var(--gutterForeground);padding:4px" id="updateButton">update</button>
<button style="border:1px solid var(--gutterForeground);padding:4px" id="cancelButton">cancel</button>
</div>`);
  document.body.appendChild(hint);
  hint.querySelector<HTMLButtonElement>('#updateButton')!.onclick = () => {
    updateSW();
    hint.remove();
  };
  hint.querySelector<HTMLButtonElement>('#cancelButton')!.onclick = () => {
    hint.remove();
  };
}
// https://vite-pwa-org.netlify.app/frameworks/#prompt-for-update
const updateSW = registerSW({
  onRegisteredSW(swScriptUrl) {
    // console.log('SW registered: ', swScriptUrl)
  },
  onOfflineReady() {
    // console.log('PWA application ready to work offline')
  },
  onNeedRefresh() {
    showUpdateModal();
  },
});
