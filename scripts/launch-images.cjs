// 선택 도구: Playwright WebKit이 설치된 환경에서 node scripts/launch-images.cjs
// 앱의 시작 마크업만 렌더링한다. React, 서비스 워커, DB는 실행하지 않는다.
const { webkit } = require('playwright-core')
const { readFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const sizes = require('./launch-sizes.json')
const root = join(__dirname, '..')
const out = join(root, 'public', 'launch')
const html = readFileSync(join(root, 'index.html'), 'utf8')
  .split('<script>')[0]
  .replace(/<link[^>]*>/g, '')
  .replace('./voku/start.png', 'data:image/png;base64,' + readFileSync(join(root, 'public/voku/start.png')).toString('base64'))

async function generate() {
  mkdirSync(out, { recursive: true })
  const browser = await webkit.launch()
  try {
    for (const [w, h, scale] of sizes) {
      const page = await browser.newPage({ isMobile: true, deviceScaleFactor: scale })
      for (const [width, height] of [[w, h], [h, w]]) {
        await page.setViewportSize({ width, height })
        await page.setContent(html)
        await page.locator('#launch img').evaluate(img => img.decode())
        await page.screenshot({ path: join(out, `${width * scale}x${height * scale}.png`) })
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
generate().catch(error => { console.error(error); process.exitCode = 1 })
