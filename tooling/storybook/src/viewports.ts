/**
 * This file holds the viewports for Storybook rendering, and also for
 * Choromatic to take snapshots based on the given mode.
 * @see https://www.chromatic.com/docs/modes/ and the `modes.ts` file.
 *
 * Width breakpoints are set as OGPDS defaults (as of writing this ) of
 *
 * sm: '30em',
 * md: '48em',
 * lg: '64em',
 * xl: '90em',
 *
 * @see https://tailwindcss.com/docs/screens
 *
 * If you override default tailwindcss breakpoints, you should update this file
 * so snapshot widths are consistent with the breakpoints in your app.
 */

/** Shape of `parameters.viewport` for Storybook 11 essentials viewport. */
interface StorybookViewportParameter {
  options: Record<
    string,
    {
      name: string
      styles: {
        height: string
        width: string
      }
    }
  >
}

/**
 * The names of the viewports should correspond to the `viewport` parameter you
 * set in `modes.ts`.
 *
 * An additional `xs` viewport is added (outside of tailwindcss breakpoints)
 * specifically for Chromatic to have a snapshot for the smallest screen size.
 */
export const viewport = {
  options: {
    '2xl': { name: '2xl', styles: { height: '100%', width: '1536px' } },
    lg: { name: 'lg', styles: { height: '100%', width: '1280px' } },
    md: { name: 'md', styles: { height: '100%', width: '768px' } },
    sm: { name: 'sm', styles: { height: '100%', width: '480px' } },
    xl: { name: 'xl', styles: { height: '100%', width: '1440px' } },
    xs: { name: 'xs', styles: { height: '100%', width: '320px' } },
  },
} as const satisfies StorybookViewportParameter

export type ViewportKey = keyof typeof viewport.options
