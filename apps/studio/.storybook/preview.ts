import { createElement } from 'react';
import { StudioTheme } from '../src/app/StudioTheme';
import type { Preview } from '@storybook/react-vite';
import '../src/studio.css';
import { setLocale } from '../src/i18n';

setLocale('zh-CN');
document.documentElement.dataset.theme = 'light';

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Studio 外观',
      toolbar: {
        icon: 'paintbrush',
        items: [
          { value: 'light', title: '浅色' },
          { value: 'dark', title: '深色' },
        ],
      },
    },
  },
  initialGlobals: { theme: 'light', viewport: { value: '390', isRotated: false } },
  decorators: [
    (Story, context) => createElement(StudioTheme, {
      // Changing appearance should repaint the current page without resetting its route or form.
      key: context.tags.includes('studio-page') ? context.id : context.globals.theme,
      preview: context.globals.theme,
      children: createElement(Story),
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    options: { storySort: { order: ['Components', 'Lists', 'Editors', 'Patterns', 'Design'] } },
    viewport: {
      options: Object.fromEntries(
        [320, 360, 390, 430, 760, 761, 768, 1024, 1440].map((width) => [
          String(width),
          { name: width + ' px', styles: { width: width + 'px', height: width < 760 ? '844px' : '900px' } },
        ]),
      ),
    },
  },
};

export default preview;
