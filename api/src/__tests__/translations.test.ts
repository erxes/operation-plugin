import { PluginManifest } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { manifest } from '#/core.ts';

describe('manifest translations', () => {
  it('give Mongolian for every word of the manifest core shows', () => {
    const shown = [
      manifest.title,
      ...manifest.timelines.map((timeline) => timeline.label),
      ...manifest.activityTypes.map((activity) => activity.label),
    ];

    const { translations } = PluginManifest.parse(manifest);

    expect(shown.filter((word) => !translations?.mn?.[word])).toEqual([]);
  });
});
