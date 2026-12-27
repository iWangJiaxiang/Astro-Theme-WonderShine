// Bundled only into the disposable CI clients. No debugging port or release capability is needed.
import { appDataDir, join } from '@tauri-apps/api/path';
import { mkdir, readDir, readFile, writeFile } from '@tauri-apps/plugin-fs';
import { observe, runFlow } from './performance-flow.mjs';

async function benchmark() {
  const directory = await join(await appDataDir(), 'workspaces');
  await mkdir(directory, { recursive: true });
  const config = 'request-' + STUDIO_RUN + '.json';
  let output = 'ready-' + STUDIO_RUN + '.json';
  let result;
  try {
    if ((await readDir(directory)).some(item => item.name === config)) {
      const request = JSON.parse(new TextDecoder().decode(await readFile(await join(directory, config))));
      output = request.tag + '.json';
      if (request.kind === 'cold') {
        localStorage.setItem('wondershine.native.workspaces.v1', JSON.stringify([request.profile]));
        localStorage.setItem('studio-language', 'zh-CN');
      }
      observe();
      const entry = STUDIO_ENTRY;
      await import(entry);
      result = await runFlow(request.kind);
    } else {
      result = { directory };
    }
  } catch (error) {
    result = { error: String(error) };
  }
  await writeFile(await join(directory, output), new TextEncoder().encode(JSON.stringify(result)));
}

void benchmark();
