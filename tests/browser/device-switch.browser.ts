import { test, expect } from '@playwright/test';
import { mockLibrary } from './fixtures/mockLibrary.ts';
import { htmlPlayPage } from '../../server/play.ts';

for (const id of ['leetcode-heatmap', 'weather-forecast-detail']) {
  test(`${id} switches device without intermediate resizing or stacked fades`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cea:framework', 'vue'));
    await page.goto(`/a/${id}`);
    await expect(page.locator('.stage-host')).toHaveAttribute('aria-busy', 'false');
    const frame = page.frameLocator('iframe');
    const componentWidth = await frame.locator('html').evaluate(() => innerWidth);
    expect(componentWidth).toBe(id === 'leetcode-heatmap' ? 900 : 840);
    await page.locator('iframe').evaluate(element => element.setAttribute('data-session', 'preserved'));
    for (const device of ['电脑', '手机', '电脑', '组件', '电脑']) {
      await frame.locator('html').evaluate(() => {
        const samples: { width: number; client: number; content: number; device: string | undefined }[] = [];
        (window as unknown as { switchSamples: typeof samples }).switchSamples = samples;
        const end = performance.now() + 550;
        function sample() {
          const component = document.querySelector('.hm, .wx')!.getBoundingClientRect();
          samples.push({ width: innerWidth, client: document.documentElement.clientWidth, content: component.width, device: document.documentElement.dataset.device });
          if (performance.now() < end) requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
      await page.getByRole('radio', { name: device, exact: true }).check();
      const samples = await page.locator('.device-shell').evaluate(async element => {
        const values: { opacity: number; width: number; height: number; animations: number; background: string }[] = [];
        const end = performance.now() + 600;
        while (performance.now() < end) {
          const rect = element.getBoundingClientRect();
          const fades = element.getAnimations().filter(animation => (animation.effect as KeyframeEffect).getKeyframes().some(keyframe => 'opacity' in keyframe || 'transform' in keyframe));
          values.push({ opacity: Number(getComputedStyle(element).opacity) * Number(getComputedStyle(element.closest('.device-stage')!).opacity), width: rect.width, height: rect.height,
            animations: fades.length, background: getComputedStyle(element).backgroundColor });
          await new Promise(requestAnimationFrame);
        }
        return values;
      });
      expect(samples.every(sample => sample.animations === 0 && (sample.opacity === 0 || sample.opacity === 1))).toBe(true);
      const background = device === '手机' ? 'rgb(28, 28, 30)' : device === '电脑' ? 'rgb(228, 228, 231)' : 'rgba(0, 0, 0, 0)';
      expect([...new Set(samples.map(sample => sample.background))]).toEqual([background]);
      const visible = samples.filter(sample => sample.opacity > 0.1);
      expect(new Set(visible.map(sample => `${sample.width.toFixed(2)}x${sample.height.toFixed(2)}`)).size).toBe(1);
      const content = await frame.locator('html').evaluate(() => (window as unknown as { switchSamples: { width: number; client: number; content: number; device: string }[] }).switchSamples);
      const width = device === '组件' ? componentWidth : device === '手机' ? 390 : 1440;
      const next = content.filter(sample => sample.width === width);
      expect(next.length).toBeGreaterThan(0);
      expect(new Set(next.map(sample => sample.content.toFixed(2))).size).toBe(1);
      await expect(page.locator('iframe')).toHaveAttribute('data-session', 'preserved');
    }
  });
}

for (const editor of [false, true]) {
  test(`rounded iframe dimensions keep the ${editor ? 'editor' : 'detail'} canvas visible and interactive`, async ({ page }) => {
    const { assets } = await mockLibrary(page);
    assets.get('demo-a')!.previewViewport = { width: 993, height: 565 };
    await page.goto(`/a/demo-a${editor ? '/edit' : ''}`);
    // Reproduce opposite rounding on the two axes even at integer display scales.
    await page.addStyleTag({ content: '.device-stage iframe { width: calc(100% + 1px); height: calc(100% - 1px) }' });
    const stage = page.locator('.device-stage');
    await expect.poll(() => stage.frameLocator('iframe').locator('html').evaluate(() => [innerWidth, innerHeight])).toEqual([994, 564]);
    await expect(stage).toHaveCSS('opacity', '1');
    await expect(stage).toHaveCSS('width', '180px');
    const button = stage.frameLocator('iframe').getByRole('button');
    await button.click();
    await expect(button).toHaveText('1');
    await page.getByRole('radio', { name: '手机', exact: true }).check();
    await expect(page.locator('.device-screen')).toHaveCSS('width', '390px');
    await page.getByRole('radio', { name: '组件', exact: true }).check();
    await expect(stage).toHaveCSS('opacity', '1');
    await expect(stage).toHaveCSS('width', '180px');
    await expect(button).toHaveText('1');
  });
}

test('switching between differently sized implementations fits the displayed frame, including on return', async ({ page }) => {
  await mockLibrary(page);
  const wide = htmlPlayPage('Wide', [
    { path: 'markup.html', content: '<section style="width:1250px;height:740px;background:#1277cc">Wide panel</section>' },
  ]);
  await page.route('**/play/demo-a/vue/**', route => route.fulfill({ contentType: 'text/html', body: wide }));
  await page.goto('/a/demo-a');
  const stage = page.locator('.device-stage');
  const checkFit = async (width: number) => {
    await expect(stage).toHaveCSS('width', `${width}px`);
    await expect.poll(() => stage.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const area = element.closest('.device-preview')!.getBoundingClientRect();
      const centered = Math.abs(rect.x + rect.width / 2 - area.x - area.width / 2) < 1 &&
        Math.abs(rect.y + rect.height / 2 - area.y - area.height / 2) < 1;
      return centered && rect.width <= area.width && rect.height <= area.height && getComputedStyle(element).opacity === '1';
    })).toBe(true);
  };
  await checkFit(180);
  for (const [name, width] of [['Vue', 1250], ['HTML', 180], ['Vue', 1250]] as const) {
    await page.getByRole('combobox', { name: '实现框架' }).click();
    await page.getByRole('option', { name, exact: true }).click();
    await checkFit(width);
  }
  await expect(page.locator('iframe')).toHaveCount(2);
});
