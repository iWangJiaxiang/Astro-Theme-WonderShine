import { vditorRoot } from '../server/vendor';
import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  staticDirs: [{ from: vditorRoot + '/dist', to: '/vendor/vditor/dist' }],
  stories: ['../stories/**/*.stories.tsx'],
  core: { disableTelemetry: true },
  typescript: { reactDocgen: false },
};

export default config;
