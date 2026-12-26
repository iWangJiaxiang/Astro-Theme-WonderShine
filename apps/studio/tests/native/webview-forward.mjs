// WebView can restart between probes. Only rebind or remove our own forward.
export function webViewForward(adb) {
  const port = 9222;
  const socket = `tcp:${port}`;
  let owned = false;
  return {
    url: `http://127.0.0.1:${port}`,
    bind(pid) {
      const options = owned ? [] : ['--no-rebind'];
      adb('forward', ...options, socket, 'localabstract:webview_devtools_remote_' + pid);
      owned = true;
    },
    remove() {
      if (!owned) return;
      adb('forward', '--remove', socket);
      owned = false;
    },
  };
}
