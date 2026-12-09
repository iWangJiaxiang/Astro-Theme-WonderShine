import { copyEditorAssets } from '../server/vendor.js';

await copyEditorAssets('dist/client/vendor/vditor');
console.log('Bundled Vditor assets for offline app editing.');
