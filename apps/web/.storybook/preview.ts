import type { Preview } from '@storybook/nextjs-vite'
import { mswLoader } from 'msw-storybook-addon/csf3'
import { setupWorker } from 'msw/browser'

import { viewport } from '@acme/storybook-config'

import { ibmPlexMono, inter } from '~/lib/fonts'
import '../src/app/globals.css'

const preview: Preview = {
  decorators: [
    (Story) => {
      // Apply the same font classes as the main app
      document.documentElement.classList.add(
        ibmPlexMono.variable,
        inter.variable,
        'text-base-content-default',
        'font-sans',
        'antialiased'
      )

      return Story()
    },
  ],
  loaders: [
    mswLoader(async () => {
      const worker = setupWorker()
      await worker.start({ onUnhandledRequest: 'bypass' })

      return worker
    }),
  ],
  parameters: {
    chromatic: {
      prefersReducedMotion: 'reduce',
    },
    controls: {
      matchers: {
        color: /(?<prop>background|color)$/iu,
        date: /Date$/iu,
      },
    },
    layout: 'fullscreen',
    nextjs: {
      appDirectory: true,
    },
    viewport,
  },
  tags: ['autodocs'],
}

export default preview
